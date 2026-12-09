import base64
import hashlib
import hmac
import json
import secrets
import time
import urllib.parse
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Optional

import httpx
import jwt

from app.config import settings

# Safe unambiguous characters for visual CAPTCHA
_CAPTCHA_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def hash_password(password: str) -> str:
    """Hash a password using salted PBKDF2-HMAC-SHA256."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 210_000)
    return f"pbkdf2_sha256$210000${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify either PBKDF2-HMAC-SHA256 or legacy 64-char SHA-256 hex hash."""
    if not stored_hash:
        return False
    stored_hash = stored_hash.strip()
    if stored_hash.startswith("pbkdf2_sha256$"):
        try:
            _, iter_str, salt, expected_hex = stored_hash.split("$", 3)
            dk = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode("utf-8"),
                salt.encode("utf-8"),
                int(iter_str),
            )
            return hmac.compare_digest(dk.hex(), expected_hex)
        except Exception:
            return False
    # Legacy Apps Script SHA-256 hex compatibility
    if len(stored_hash) == 64:
        legacy_hex = hashlib.sha256(password.encode("utf-8")).hexdigest()
        return hmac.compare_digest(legacy_hex.lower(), stored_hash.lower())
    return False


def needs_rehash(stored_hash: str) -> bool:
    return not str(stored_hash or "").startswith("pbkdf2_sha256$")


def create_access_token(payload: dict) -> str:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode = {**payload, "iat": int(now.timestamp()), "exp": int(exp.timestamp())}
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    return jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"])


# ─── Self-Hosted Cryptographic SVG CAPTCHA ───────────────────────────────────

class CaptchaManager:
    """Stateless HMAC-signed CAPTCHA with single-use nonce tracking."""

    def __init__(self, ttl_seconds: int = 300):
        self.ttl_seconds = ttl_seconds
        self._used_nonces: dict[str, float] = {}
        self._lock = Lock()

    def _cleanup(self) -> None:
        now = time.time()
        expired = [k for k, exp in self._used_nonces.items() if exp < now]
        for k in expired:
            del self._used_nonces[k]

    def _sign(self, data_b64: str) -> str:
        return hmac.new(
            settings.CAPTCHA_SECRET.encode("utf-8"),
            data_b64.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

    def _build_svg(self, code: str) -> str:
        width, height = 180, 56
        bg_colors = ("#f5f3ff", "#ede9fe")
        lines = []
        for _ in range(5):
            x1 = secrets.randbelow(width)
            y1 = secrets.randbelow(height)
            x2 = secrets.randbelow(width)
            y2 = secrets.randbelow(height)
            stroke = secrets.choice(["#a78bfa", "#7c3aed", "#38bdf8", "#c4b5fd"])
            lines.append(
                f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" '
                f'stroke="{stroke}" stroke-width="1.5" opacity="0.55"/>'
            )

        dots = []
        for _ in range(18):
            cx = secrets.randbelow(width)
            cy = secrets.randbelow(height)
            fill = secrets.choice(["#6d28d9", "#0ea5e9", "#7c3aed"])
            dots.append(f'<circle cx="{cx}" cy="{cy}" r="1.4" fill="{fill}" opacity="0.45"/>')

        chars_svg = []
        start_x = 22
        step_x = 28
        for idx, ch in enumerate(code):
            x = start_x + idx * step_x + (secrets.randbelow(5) - 2)
            y = 36 + (secrets.randbelow(8) - 4)
            rot = secrets.randbelow(28) - 14
            color = secrets.choice(["#3b0764", "#5b21b6", "#0369a1", "#4c1d95"])
            chars_svg.append(
                f'<text x="{x}" y="{y}" fill="{color}" font-family="monospace" '
                f'font-size="26" font-weight="800" transform="rotate({rot} {x} {y})">{ch}</text>'
            )

        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 {width} {height}">'
            f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
            f'<stop offset="0%" stop-color="{bg_colors[0]}"/>'
            f'<stop offset="100%" stop-color="{bg_colors[1]}"/>'
            f'</linearGradient></defs>'
            f'<rect width="100%" height="100%" rx="10" fill="url(#g)"/>'
            + "".join(lines)
            + "".join(dots)
            + "".join(chars_svg)
            + "</svg>"
        )
        return "data:image/svg+xml;utf8," + urllib.parse.quote(svg)

    def create(self) -> dict:
        code = "".join(secrets.choice(_CAPTCHA_CHARS) for _ in range(5))
        nonce = secrets.token_hex(12)
        exp = int(time.time()) + self.ttl_seconds
        answer_hash = hmac.new(
            settings.CAPTCHA_SECRET.encode("utf-8"),
            f"{nonce}:{code.upper()}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        payload = {"n": nonce, "h": answer_hash, "e": exp}
        data_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")
        sig = self._sign(data_b64)
        return {
            "captcha_id": f"{data_b64}.{sig}",
            "image": self._build_svg(code),
            "expires_in": self.ttl_seconds,
        }

    def verify(self, captcha_id: str, user_answer: str) -> bool:
        if not captcha_id or not user_answer or "." not in captcha_id:
            return False
        try:
            data_b64, sig = captcha_id.split(".", 1)
            expected_sig = self._sign(data_b64)
            if not hmac.compare_digest(sig, expected_sig):
                return False
            payload = json.loads(base64.urlsafe_b64decode(data_b64.encode("ascii")).decode("utf-8"))
            nonce = payload["n"]
            exp = int(payload["e"])
            if time.time() > exp:
                return False

            with self._lock:
                self._cleanup()
                if nonce in self._used_nonces:
                    return False
                self._used_nonces[nonce] = float(exp)

            candidate = hmac.new(
                settings.CAPTCHA_SECRET.encode("utf-8"),
                f"{nonce}:{user_answer.strip().upper()}".encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()
            return hmac.compare_digest(candidate, payload["h"])
        except Exception:
            return False


async def verify_turnstile(token: str, remote_ip: Optional[str] = None) -> bool:
    if not settings.TURNSTILE_SECRET_KEY:
        return True
    if not token:
        return False
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                "https://challenges.cloudflare.com/turnstile/v0/siteverify",
                data={
                    "secret": settings.TURNSTILE_SECRET_KEY,
                    "response": token,
                    **({"remoteip": remote_ip} if remote_ip else {}),
                },
            )
            data = resp.json()
            return bool(data.get("success"))
    except Exception:
        return False


captcha_manager = CaptchaManager()


# ─── OTP Store for Forgot Username / Password ────────────────────────────────

class OTPManager:
    """In-memory OTP manager with expiry, attempt limits, and cooldown."""

    def __init__(self):
        self._store: dict[str, dict] = {}
        self._cooldowns: dict[str, float] = {}
        self._lock = Lock()

    def _hash_otp(self, challenge_id: str, otp: str) -> str:
        return hmac.new(
            settings.OTP_SECRET.encode("utf-8"),
            f"{challenge_id}:{otp.strip()}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

    def _cleanup(self) -> None:
        now = time.time()
        expired = [k for k, v in self._store.items() if v["expires_at"] < now]
        for k in expired:
            del self._store[k]
        expired_cd = [k for k, t in self._cooldowns.items() if t < now]
        for k in expired_cd:
            del self._cooldowns[k]

    def create_challenge(self, purpose: str, user_id: str, email: str) -> tuple[str, str]:
        """Returns (challenge_id, plain_6_digit_otp)."""
        cooldown_key = f"{purpose}:{email.lower()}"
        now = time.time()
        with self._lock:
            self._cleanup()
            next_allowed = self._cooldowns.get(cooldown_key, 0)
            if next_allowed > now:
                wait_sec = int(next_allowed - now) + 1
                raise ValueError(f"Please wait {wait_sec}s before requesting another OTP.")

            otp = f"{secrets.randbelow(1_000_000):06d}"
            challenge_id = secrets.token_urlsafe(24)
            self._store[challenge_id] = {
                "purpose": purpose,
                "user_id": user_id,
                "email": email.lower(),
                "otp_hash": self._hash_otp(challenge_id, otp),
                "expires_at": now + (settings.OTP_EXPIRE_MINUTES * 60),
                "attempts": 0,
            }
            self._cooldowns[cooldown_key] = now + 45  # 45s resend cooldown
            return challenge_id, otp

    def verify_challenge(self, challenge_id: str, purpose: str, otp: str) -> dict:
        with self._lock:
            self._cleanup()
            entry = self._store.get(challenge_id)
            if not entry or entry["purpose"] != purpose:
                raise ValueError("Invalid or expired OTP session. Please request a new OTP.")
            if time.time() > entry["expires_at"]:
                del self._store[challenge_id]
                raise ValueError("OTP has expired. Please request a new one.")

            entry["attempts"] += 1
            if entry["attempts"] > settings.OTP_MAX_ATTEMPTS:
                del self._store[challenge_id]
                raise ValueError("Too many wrong OTP attempts. Please request a new OTP.")

            candidate = self._hash_otp(challenge_id, otp)
            if not hmac.compare_digest(candidate, entry["otp_hash"]):
                remaining = settings.OTP_MAX_ATTEMPTS - entry["attempts"]
                raise ValueError(f"Incorrect OTP. {remaining} attempt(s) remaining.")

            del self._store[challenge_id]
            return {"user_id": entry["user_id"], "email": entry["email"]}


otp_manager = OTPManager()


# ─── Sliding Window Rate Limiter ─────────────────────────────────────────────

class RateLimiter:
    def __init__(self):
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        now = time.time()
        cutoff = now - window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = int(q[0] + window_seconds - now) + 1
                return False, max(1, retry_after)
            q.append(now)
            return True, 0


rate_limiter = RateLimiter()
