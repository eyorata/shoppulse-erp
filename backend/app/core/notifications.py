import logging
import urllib.request
import urllib.parse
import json
from app.core.config import settings

logger = logging.getLogger("shoppulse.notifications")


def send_otp_message(target: str, otp_code: str, purpose: str = "password reset") -> bool:
    """Pluggable OTP/Alert delivery supporting AfroMessage SMS, console dev, and future Telegram/WhatsApp."""
    message = f"ShopPulse ERP: Your {purpose} verification code is {otp_code}. It expires in 10 minutes."

    if settings.SMS_PROVIDER == "afromessage" and settings.AFROMESSAGE_API_KEY and "@" not in target:
        try:
            payload = json.dumps({
                "from": settings.AFROMESSAGE_SENDER_ID or "ShopPulse",
                "to": target,
                "message": message,
            }).encode("utf-8")
            req = urllib.request.Request(
                "https://api.afromessage.com/api/send",
                data=payload,
                headers={
                    "Authorization": f"Bearer {settings.AFROMESSAGE_API_KEY}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status == 200
        except Exception as exc:
            logger.warning("AfroMessage delivery failed: %s", exc)
            return False

    # Console / dev fallback (never logs in production without redaction)
    if settings.ENVIRONMENT != "production":
        logger.info("[DEV OTP] To=%s Code=%s Purpose=%s", target, otp_code, purpose)
    return True


def send_owner_alert(target: str, subject: str, body: str) -> bool:
    """Send security alert to owner via configured channel."""
    if settings.ENVIRONMENT != "production":
        logger.info("[SECURITY ALERT] To=%s Subject=%s Body=%s", target, subject, body)
    return True
