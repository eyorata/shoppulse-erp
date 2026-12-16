import hashlib
import secrets
from datetime import datetime, timedelta
from typing import List, Optional, Tuple
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db, set_tenant_rls_context
from app.db.models import User, Tenant, ShopMember, LoginAttempt

# Argon2id primary, bcrypt supported for seamless automatic upgrade on login
pwd_context = CryptContext(schemes=["argon2", "bcrypt"], deprecated=["bcrypt"])
bearer_scheme = HTTPBearer(auto_error=False)

COMMON_PASSWORDS = {
    "password", "password123", "12345678", "123456789", "qwerty123",
    "letmein1", "admin123", "welcome1", "abc12345", "11111111", "00000000",
}


def validate_password_policy(password: str):
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters long.")
    if password.lower().strip() in COMMON_PASSWORDS:
        raise HTTPException(status_code=400, detail="This password is too common. Please choose a stronger password.")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def verify_and_upgrade_password(plain_password: str, hashed_password: str) -> Tuple[bool, Optional[str]]:
    """Verify password and return a new Argon2id hash if the stored hash used deprecated bcrypt."""
    return pwd_context.verify_and_update(plain_password, hashed_password)


def hash_pin(pin: str) -> str:
    return pwd_context.hash(pin)


def verify_pin(plain_pin: str, stored_pin: Optional[str]) -> bool:
    if not plain_pin or not stored_pin:
        return False
    if stored_pin.startswith("$"):
        return pwd_context.verify(plain_pin, stored_pin)
    return plain_pin == stored_pin


def generate_opaque_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def _lockout_seconds_for_failures(count: int) -> int:
    if count >= 9:
        return 15 * 60
    if count >= 7:
        return 5 * 60
    if count >= 5:
        return 60
    return 0


def check_progressive_lockout(db: Session, identifier: str, ip_address: str):
    now = datetime.utcnow()
    for key in (f"acct:{identifier.lower()}", f"ip:{ip_address}"):
        rec = db.query(LoginAttempt).filter(LoginAttempt.key == key).first()
        if rec and rec.locked_until and rec.locked_until > now:
            wait_sec = max(1, int((rec.locked_until - now).total_seconds()))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed login attempts. Please wait {wait_sec} seconds and try again.",
                headers={"Retry-After": str(wait_sec)},
            )


def record_failed_login(db: Session, identifier: str, ip_address: str) -> int:
    now = datetime.utcnow()
    max_failures = 0
    for key in (f"acct:{identifier.lower()}", f"ip:{ip_address}"):
        rec = db.query(LoginAttempt).filter(LoginAttempt.key == key).first()
        if not rec:
            rec = LoginAttempt(key=key, failed_count=1, last_failed_at=now)
            db.add(rec)
        else:
            # Reset counter if last failure was > 30 mins ago
            if rec.last_failed_at and (now - rec.last_failed_at) > timedelta(minutes=30):
                rec.failed_count = 1
            else:
                rec.failed_count = (rec.failed_count or 0) + 1
            rec.last_failed_at = now
        lock_sec = _lockout_seconds_for_failures(rec.failed_count)
        if lock_sec > 0:
            rec.locked_until = now + timedelta(seconds=lock_sec)
        max_failures = max(max_failures, rec.failed_count)
    db.commit()
    return max_failures


def clear_failed_logins(db: Session, identifier: str, ip_address: str):
    for key in (f"acct:{identifier.lower()}", f"ip:{ip_address}"):
        rec = db.query(LoginAttempt).filter(LoginAttempt.key == key).first()
        if rec:
            rec.failed_count = 0
            rec.locked_until = None
    db.commit()


def verify_csrf(request: Request):
    """Double-submit CSRF check for cookie-authenticated endpoints."""
    refresh_cookie = request.cookies.get("sp_refresh")
    if not refresh_cookie:
        return  # Non-cookie API client using explicit JSON body
    csrf_cookie = request.cookies.get("sp_csrf")
    csrf_header = request.headers.get("X-CSRF-Token")
    if not csrf_cookie or not csrf_header or not secrets.compare_digest(csrf_cookie, csrf_header):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token missing or invalid.")


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    token = credentials.credentials
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        user_id: str = payload.get("sub")
        tenant_id: str = payload.get("tenant_id")
        token_ver: int = payload.get("tv", 1)
        if not user_id or not tenant_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    set_tenant_rls_context(db, tenant_id)
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive or not found")
    if (user.token_version or 1) != token_ver:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session revoked. Please sign in again.")

    memberships = db.query(ShopMember).filter(ShopMember.user_id == user.id).all()
    if memberships and not any(m.status == "active" for m in memberships):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Your shop access has been suspended or removed.")

    user.last_active_at = datetime.utcnow()
    db.commit()
    return user


def verify_sensitive_auth(user: User, auth_secret: str) -> bool:
    """Verify either manager PIN or user password for sensitive actions."""
    if not auth_secret:
        return False
    if verify_pin(auth_secret, user.pin_code):
        return True
    return verify_password(auth_secret, user.password_hash)


def get_current_tenant(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Shop tenant not found")
    return tenant


def require_active_subscription(
    tenant: Tenant = Depends(get_current_tenant),
) -> Tenant:
    """Blocks write operations when subscription is in read-only grace_period or suspended."""
    if tenant.subscription_status == "grace_period":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Account is in read-only grace period due to overdue subscription. Please renew to record new transactions.",
        )
    if tenant.subscription_status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Account suspended. Please renew your subscription.",
        )
    return tenant


def require_roles(allowed_roles: List[str]):
    def _role_checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires one of roles: {', '.join(allowed_roles)}",
            )
        return user
    return _role_checker
