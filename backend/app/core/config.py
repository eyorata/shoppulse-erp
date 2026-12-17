from typing import Optional
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "ShopPulse ERP"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite:///./shoppulse_dev.db"

    # User JWT (15-min access + 30-day rotating refresh)
    JWT_SECRET: str = "dev-secret-change-in-production-shoppulse-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # Separate Super-Admin JWT
    ADMIN_JWT_SECRET: str = "dev-admin-secret-change-in-production-shoppulse-2026"
    ADMIN_TOKEN_EXPIRE_MINUTES: int = 30
    ADMIN_EMAIL: str = "admin@shoppulse.et"
    ADMIN_PASSWORD: str = "admin123456"
    ADMIN_IP_ALLOWLIST: str = ""

    # Cookies & CORS
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"
    COOKIE_DOMAIN: Optional[str] = None

    # Pluggable SMS / OTP Provider ('console' | 'afromessage')
    SMS_PROVIDER: str = "console"
    AFROMESSAGE_API_KEY: str = ""
    AFROMESSAGE_SENDER_ID: str = ""

    # Google Sign-In
    GOOGLE_CLIENT_ID: str = ""

    class Config:
        env_file = ".env"


settings = Settings()
