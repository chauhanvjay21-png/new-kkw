from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field

from app.config import settings
from app.dependencies import get_client_ip, get_current_user
from app.email_service import send_otp_email, send_username_reminder_email
from app.excel_db import db
from app.security import (
    captcha_manager,
    create_access_token,
    hash_password,
    needs_rehash,
    otp_manager,
    rate_limiter,
    verify_password,
    verify_turnstile,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*"
    else:
        masked_local = local[:2] + "*" * min(6, len(local) - 2)
    return f"{masked_local}@{domain}"


class LoginRequest(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=200)
    captcha_id: str = Field(..., min_length=1)
    captcha_answer: str = Field(..., min_length=1, max_length=20)
    turnstile_token: Optional[str] = None


class ForgotUsernameRequest(BaseModel):
    email: EmailStr
    captcha_id: str = Field(..., min_length=1)
    captcha_answer: str = Field(..., min_length=1, max_length=20)


class VerifyUsernameOTPRequest(BaseModel):
    challenge_id: str = Field(..., min_length=1)
    otp: str = Field(..., min_length=4, max_length=10)


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(..., min_length=1, max_length=120, description="User ID or registered email")
    captcha_id: str = Field(..., min_length=1)
    captcha_answer: str = Field(..., min_length=1, max_length=20)


class ResetPasswordRequest(BaseModel):
    challenge_id: str = Field(..., min_length=1)
    otp: str = Field(..., min_length=4, max_length=10)
    new_password: str = Field(..., min_length=8, max_length=128)


@router.get("/captcha")
async def get_captcha(request: Request):
    ip = get_client_ip(request)
    allowed, retry = rate_limiter.check(f"captcha:{ip}", max_requests=40, window_seconds=300)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many CAPTCHA requests. Try again in {retry}s.",
        )
    return captcha_manager.create()


@router.post("/login")
async def login(body: LoginRequest, request: Request):
    ip = get_client_ip(request)
    allowed, retry = rate_limiter.check(f"login:{ip}", max_requests=12, window_seconds=300)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many login attempts. Please wait {retry}s.",
        )

    if not captcha_manager.verify(body.captcha_id, body.captcha_answer):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired CAPTCHA code. Please try again.",
        )

    if settings.TURNSTILE_SECRET_KEY:
        ok_turnstile = await verify_turnstile(body.turnstile_token or "", ip)
        if not ok_turnstile:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Bot verification failed. Please retry.",
            )

    user = db.find_user_by_id(body.user_id)
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid User ID or Password.",
        )

    if not user.get("active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is currently disabled. Contact Admin.",
        )

    # Upgrade legacy SHA-256 hashes transparently to salted PBKDF2-HMAC-SHA256
    if needs_rehash(user.get("password_hash", "")):
        db.update_user_password_hash(user["user_id"], hash_password(body.password))

    token = create_access_token(
        {
            "sub": user["user_id"],
            "role": user["role"],
            "college_code": user["college_code"],
        }
    )
    user_agent = request.headers.get("user-agent", "")
    db.log_session_login(user, token, user_agent=user_agent)

    return {
        "token": token,
        "user_id": user["user_id"],
        "role": user["role"],
        "college_code": user["college_code"],
        "full_name": user["full_name"],
        "email": user["email"],
    }


@router.post("/logout")
async def logout(user: dict = Depends(get_current_user)):
    db.log_session_logout(user["token"])
    return {"ok": True}


@router.get("/me")
async def get_me(user: dict = Depends(get_current_user)):
    return {
        "user_id": user["user_id"],
        "role": user["role"],
        "college_code": user["college_code"],
        "full_name": user["full_name"],
        "email": user["email"],
    }


@router.post("/forgot-username")
async def forgot_username(body: ForgotUsernameRequest, request: Request):
    ip = get_client_ip(request)
    allowed, retry = rate_limiter.check(f"otp:{ip}", max_requests=6, window_seconds=600)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many recovery attempts. Please wait {retry}s.",
        )

    if not captcha_manager.verify(body.captcha_id, body.captcha_answer):
        raise HTTPException(status_code=400, detail="Invalid or expired CAPTCHA code.")

    matches = [u for u in db.find_users_by_email(body.email) if u.get("active", True)]
    if not matches:
        raise HTTPException(
            status_code=404,
            detail="No active user is registered with this email address in the database.",
        )

    user_ids = ", ".join(u["user_id"] for u in matches)
    full_name = matches[0].get("full_name", "")
    try:
        challenge_id, otp = otp_manager.create_challenge("forgot_username", user_ids, body.email)
        sent = await send_otp_email(body.email, full_name, otp, "forgot_username")
    except ValueError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    resp = {
        "challenge_id": challenge_id,
        "masked_email": _mask_email(body.email),
        "expires_in_minutes": settings.OTP_EXPIRE_MINUTES,
        "message": f"OTP sent to {_mask_email(body.email)}",
    }
    if not sent and settings.APP_ENV == "development":
        resp["dev_otp"] = otp
        resp["message"] += " (SMTP not configured — dev_otp returned for local testing)"
    return resp


@router.post("/verify-username-otp")
async def verify_username_otp(body: VerifyUsernameOTPRequest):
    try:
        verified = otp_manager.verify_challenge(body.challenge_id, "forgot_username", body.otp)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    user_id_str = verified["user_id"]
    first_uid = user_id_str.split(",")[0].strip()
    user = db.find_user_by_id(first_uid)
    await send_username_reminder_email(
        verified["email"],
        user.get("full_name", "") if user else "",
        user_id_str,
    )
    return {
        "ok": True,
        "user_id": user_id_str,
        "message": "Verification successful. Your User ID is shown below and emailed to you.",
    }


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordRequest, request: Request):
    ip = get_client_ip(request)
    allowed, retry = rate_limiter.check(f"otp:{ip}", max_requests=6, window_seconds=600)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many recovery attempts. Please wait {retry}s.",
        )

    if not captcha_manager.verify(body.captcha_id, body.captcha_answer):
        raise HTTPException(status_code=400, detail="Invalid or expired CAPTCHA code.")

    ident = body.identifier.strip()
    user = db.find_user_by_id(ident)
    if not user and "@" in ident:
        matches = [u for u in db.find_users_by_email(ident) if u.get("active", True)]
        user = matches[0] if matches else None

    if not user or not user.get("active", True):
        raise HTTPException(
            status_code=404,
            detail="No active account found for that User ID or Email.",
        )

    reg_email = (user.get("email") or "").strip()
    if "@" not in reg_email:
        raise HTTPException(
            status_code=400,
            detail="No valid email is registered for this user in Excel. Please contact Admin.",
        )

    try:
        challenge_id, otp = otp_manager.create_challenge("forgot_password", user["user_id"], reg_email)
        sent = await send_otp_email(reg_email, user.get("full_name", ""), otp, "forgot_password")
    except ValueError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    resp = {
        "challenge_id": challenge_id,
        "user_id": user["user_id"],
        "masked_email": _mask_email(reg_email),
        "expires_in_minutes": settings.OTP_EXPIRE_MINUTES,
        "message": f"Password reset OTP sent to {_mask_email(reg_email)}",
    }
    if not sent and settings.APP_ENV == "development":
        resp["dev_otp"] = otp
        resp["message"] += " (SMTP not configured — dev_otp returned for local testing)"
    return resp


@router.post("/reset-password")
async def reset_password(body: ResetPasswordRequest):
    try:
        verified = otp_manager.verify_challenge(body.challenge_id, "forgot_password", body.otp)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    updated = db.update_user_password_hash(verified["user_id"], hash_password(body.new_password))
    if not updated:
        raise HTTPException(status_code=404, detail="User record no longer exists.")

    return {
        "ok": True,
        "user_id": verified["user_id"],
        "message": "Password reset successfully. You can now sign in with your new password.",
    }
