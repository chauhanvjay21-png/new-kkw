import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    APP_ENV: str = os.getenv("APP_ENV", "development").lower()
    APP_NAME: str = os.getenv("APP_NAME", "KKW Staff Portal API")
    PORT: int = int(os.getenv("PORT", "8000"))

    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://localhost:4200,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip()
    ]

    JWT_SECRET: str = os.getenv("JWT_SECRET", "dev-jwt-secret-change-in-prod-32bytes")
    CAPTCHA_SECRET: str = os.getenv("CAPTCHA_SECRET", "dev-captcha-secret-change-in-prod")
    OTP_SECRET: str = os.getenv("OTP_SECRET", "dev-otp-secret-change-in-prod")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))

    TURNSTILE_SECRET_KEY: str = os.getenv("TURNSTILE_SECRET_KEY", "").strip()

    _db_path = os.getenv("EXCEL_DB_PATH", "data/kkw_database.xlsx")
    EXCEL_DB_PATH: Path = (
        Path(_db_path) if Path(_db_path).is_absolute() else (BASE_DIR / _db_path)
    )
    CACHE_TTL_SECONDS: int = int(os.getenv("CACHE_TTL_SECONDS", "30"))

    STORAGE_MODE: str = os.getenv("STORAGE_MODE", "excel").lower()
    APPS_SCRIPT_URL: str = os.getenv("APPS_SCRIPT_URL", "").strip()
    APPS_SCRIPT_SYNC_SECRET: str = os.getenv("APPS_SCRIPT_SYNC_SECRET", "").strip()

    SMTP_HOST: str = os.getenv("SMTP_HOST", "smtp.gmail.com")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "").strip()
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "").strip()
    SMTP_FROM_NAME: str = os.getenv("SMTP_FROM_NAME", "KKW Staff Portal")
    SMTP_FROM_EMAIL: str = os.getenv("SMTP_FROM_EMAIL", "noreply@kkwagh.edu.in")
    SMTP_USE_TLS: bool = os.getenv("SMTP_USE_TLS", "true").lower() == "true"

    OTP_EXPIRE_MINUTES: int = int(os.getenv("OTP_EXPIRE_MINUTES", "10"))
    OTP_MAX_ATTEMPTS: int = int(os.getenv("OTP_MAX_ATTEMPTS", "5"))


settings = Settings()
