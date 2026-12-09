import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.config import settings

logger = logging.getLogger("kkw.email")


def _send_smtp_sync(to_email: str, subject: str, html_body: str, text_body: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=12) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


async def send_otp_email(to_email: str, full_name: str, otp: str, purpose: str) -> bool:
    """
    Send OTP email asynchronously via SMTP.
    If SMTP credentials are not configured:
      - In development: logs OTP clearly to server console and returns False (dev fallback).
      - In production: raises RuntimeError so missing email config is caught loudly.
    """
    action_label = "Username Recovery" if purpose == "forgot_username" else "Password Reset"
    subject = f"KKW Staff Portal — {action_label} OTP ({otp})"

    text_body = (
        f"Hello {full_name or 'User'},\n\n"
        f"Your one-time verification code (OTP) for {action_label} on KKW Staff Portal is:\n\n"
        f"    {otp}\n\n"
        f"This OTP is valid for {settings.OTP_EXPIRE_MINUTES} minutes. "
        f"If you did not request this, please ignore this email.\n\n"
        f"— KKW Agriculture & Allied Colleges Staff Portal"
    )

    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #ddd6fe;border-radius:16px;background:#faf9ff">
      <h2 style="color:#5b21b6;margin-top:0">KKW Staff Portal — {action_label}</h2>
      <p style="color:#1e1b4b">Hello <strong>{full_name or 'Staff Member'}</strong>,</p>
      <p style="color:#47436e">Use the verification code below to complete your {action_label.lower()}:</p>
      <div style="font-size:30px;font-weight:800;letter-spacing:8px;color:#6d28d9;background:#ede9fe;padding:16px;text-align:center;border-radius:12px;margin:18px 0">
        {otp}
      </div>
      <p style="color:#47436e;font-size:13px">This OTP expires in <strong>{settings.OTP_EXPIRE_MINUTES} minutes</strong>. Never share this code with anyone.</p>
      <hr style="border:none;border-top:1px solid #ddd6fe;margin:20px 0"/>
      <p style="color:#7c76a3;font-size:12px;margin:0">K.K. Wagh Agriculture &amp; Allied Colleges · Nashik</p>
    </div>
    """

    if not settings.SMTP_USER or not settings.SMTP_PASSWORD:
        logger.warning(
            "[DEV EMAIL FALLBACK] SMTP not configured. %s OTP for %s (%s): %s",
            action_label,
            full_name,
            to_email,
            otp,
        )
        if settings.APP_ENV == "production":
            raise RuntimeError("SMTP email service is not configured on the server.")
        return False

    await asyncio.to_thread(_send_smtp_sync, to_email, subject, html_body, text_body)
    return True


async def send_username_reminder_email(to_email: str, full_name: str, user_id: str) -> bool:
    subject = "KKW Staff Portal — Your Registered User ID"
    text_body = (
        f"Hello {full_name or 'User'},\n\n"
        f"Your verified User ID for KKW Staff Portal is: {user_id}\n\n"
        f"— KKW Agriculture & Allied Colleges Staff Portal"
    )
    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #ddd6fe;border-radius:16px;background:#faf9ff">
      <h2 style="color:#5b21b6;margin-top:0">KKW Staff Portal — User ID Recovered</h2>
      <p style="color:#1e1b4b">Hello <strong>{full_name or 'Staff Member'}</strong>,</p>
      <p style="color:#47436e">Your registered User ID is:</p>
      <div style="font-size:20px;font-weight:700;color:#6d28d9;background:#ede9fe;padding:12px 16px;text-align:center;border-radius:10px;margin:16px 0">
        {user_id}
      </div>
      <p style="color:#7c76a3;font-size:12px;margin:0">K.K. Wagh Agriculture &amp; Allied Colleges · Nashik</p>
    </div>
    """
    if not settings.SMTP_USER or not settings.SMTP_PASSWORD:
        logger.warning("[DEV EMAIL FALLBACK] Username reminder for %s: %s", to_email, user_id)
        return False
    await asyncio.to_thread(_send_smtp_sync, to_email, subject, html_body, text_body)
    return True
