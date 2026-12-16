import csv
import io
import secrets
from datetime import datetime, timedelta
from typing import Optional
import pyotp
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.db.models import User, Tenant, UserSession, PosDevice, SecurityEvent, ShopMember
from app.core.security import (
    get_current_user, hash_token, generate_opaque_token, verify_password,
    verify_pin, create_access_token, check_progressive_lockout,
    record_failed_login, clear_failed_logins
)
from app.core.permissions import require_permission, log_security_event
from app.api.auth import _create_user_session, _set_auth_cookies

router = APIRouter(prefix="/security", tags=["Sessions, 2FA, POS Devices & Security Events"])


# --- 1. Sessions & Devices ---

@router.get("/sessions")
def list_my_sessions(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    sessions = (
        db.query(UserSession)
        .filter(
            UserSession.user_id == user.id,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
        )
        .order_by(UserSession.last_used_at.desc())
        .all()
    )
    return [
        {
            "id": s.id,
            "device_name": s.device_name,
            "ip_address": s.ip_address,
            "user_agent": s.user_agent,
            "is_trusted": s.is_trusted,
            "created_at": s.created_at.isoformat(),
            "last_used_at": s.last_used_at.isoformat(),
            "expires_at": s.expires_at.isoformat(),
        }
        for s in sessions
    ]


@router.delete("/sessions/{session_id}")
def revoke_one_session(
    session_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = db.query(UserSession).filter(UserSession.id == session_id, UserSession.user_id == user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    s.revoked_at = datetime.utcnow()
    db.commit()
    log_security_event(
        db, "session.revoked", f"{user.full_name} logged out device {s.device_name}",
        tenant_id=user.tenant_id, user_id=user.id, request=request,
    )
    return {"status": "revoked"}


@router.post("/sessions/revoke-others")
def revoke_other_sessions(
    request: Request,
    keep_session_id: Optional[str] = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(UserSession).filter(
        UserSession.user_id == user.id,
        UserSession.revoked_at.is_(None),
    )
    if keep_session_id:
        q = q.filter(UserSession.id != keep_session_id)
    count = q.update({"revoked_at": datetime.utcnow()})
    db.commit()
    log_security_event(
        db, "session.revoked_all_others", f"{user.full_name} logged out {count} other device(s)",
        tenant_id=user.tenant_id, user_id=user.id, request=request,
    )
    return {"revoked_count": count}


# --- 2. Registered POS Devices & Fast Cashier PIN Login ---

class RegisterDeviceRequest(BaseModel):
    device_name: str = Field(..., min_length=2)
    shop_id: str


@router.get("/pos-devices")
def list_pos_devices(
    user: User = Depends(require_permission("settings.manage")),
    db: Session = Depends(get_db),
):
    devices = db.query(PosDevice).filter(PosDevice.tenant_id == user.tenant_id, PosDevice.is_active == True).all()
    return [
        {
            "id": d.id,
            "device_name": d.device_name,
            "shop_id": d.shop_id,
            "last_used_at": d.last_used_at.isoformat() if d.last_used_at else None,
            "created_at": d.created_at.isoformat(),
        }
        for d in devices
    ]


@router.post("/pos-devices", status_code=status.HTTP_201_CREATED)
def register_pos_device(
    payload: RegisterDeviceRequest,
    request: Request,
    user: User = Depends(require_permission("settings.manage")),
    db: Session = Depends(get_db),
):
    raw_secret = generate_opaque_token()
    dev = PosDevice(
        tenant_id=user.tenant_id,
        shop_id=payload.shop_id,
        device_name=payload.device_name,
        device_secret_hash=hash_token(raw_secret),
        registered_by=user.id,
        is_active=True,
    )
    db.add(dev)
    db.commit()
    db.refresh(dev)
    log_security_event(
        db, "device.registered", f"{user.full_name} registered POS device '{dev.device_name}'",
        tenant_id=user.tenant_id, user_id=user.id, shop_id=dev.shop_id, request=request,
    )
    return {"device_id": dev.id, "device_secret": raw_secret, "device_name": dev.device_name, "shop_id": dev.shop_id}


@router.delete("/pos-devices/{device_id}")
def revoke_pos_device(
    device_id: str,
    user: User = Depends(require_permission("settings.manage")),
    db: Session = Depends(get_db),
):
    dev = db.query(PosDevice).filter(PosDevice.id == device_id, PosDevice.tenant_id == user.tenant_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    dev.is_active = False
    db.commit()
    return {"status": "revoked"}


class PinLoginRequest(BaseModel):
    device_id: str
    device_secret: str
    email_or_phone: str
    pin_code: str = Field(..., min_length=4, max_length=6)


@router.post("/pin-login")
def cashier_pin_login(
    payload: PinLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else "unknown"
    ident = payload.email_or_phone.strip().lower()
    if "@" not in ident:
        ident = f"{ident.replace(' ', '').replace('+', '')}@phone.shoppulse.local"

    check_progressive_lockout(db, f"pin:{ident}", ip)

    dev = db.query(PosDevice).filter(PosDevice.id == payload.device_id, PosDevice.is_active == True).first()
    if not dev or dev.device_secret_hash != hash_token(payload.device_secret):
        raise HTTPException(status_code=403, detail="This device is not registered for fast PIN login.")

    user = db.query(User).filter(User.tenant_id == dev.tenant_id, User.email.ilike(ident), User.is_active == True).first()
    if not user or not verify_pin(payload.pin_code, user.pin_code):
        record_failed_login(db, f"pin:{ident}", ip)
        log_security_event(
            db, "auth.pin_failed", f"Failed POS PIN attempt on {dev.device_name}",
            tenant_id=dev.tenant_id, shop_id=dev.shop_id, severity="warning", request=request,
        )
        raise HTTPException(status_code=401, detail="Invalid PIN or unregistered user.")

    clear_failed_logins(db, f"pin:{ident}", ip)
    dev.last_used_at = datetime.utcnow()
    db.commit()

    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    sess, raw_refresh, csrf_token = _create_user_session(db, user, request, remember=False, device_name=f"POS: {dev.device_name}")
    _set_auth_cookies(response, raw_refresh, csrf_token, remember=False)
    token = create_access_token({"sub": user.id, "tenant_id": user.tenant_id, "role": user.role, "tv": user.token_version or 1, "sid": sess.id, "pos_pin": True})
    return {
        "access_token": token,
        "refresh_token": raw_refresh,
        "csrf_token": csrf_token,
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role, "branch_id": dev.shop_id},
        "tenant": {"id": tenant.id, "name": tenant.name, "business_type": tenant.business_type, "currency": tenant.currency, "plan_tier": tenant.plan_tier, "subscription_status": tenant.subscription_status},
    }


# --- 3. Two-Step Verification (TOTP 2FA) ---

@router.post("/2fa/setup")
def setup_2fa(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    secret = pyotp.random_base32()
    backup_codes = [f"{secrets.randbelow(100000000):08d}" for _ in range(8)]
    user.totp_secret = secret
    user.backup_codes = [hash_token(c) for c in backup_codes]
    db.commit()
    uri = pyotp.totp.TOTP(secret).provisioning_uri(name=user.email, issuer_name="ShopPulse ERP")
    return {"secret": secret, "otpauth_uri": uri, "backup_codes": backup_codes}


class TotpVerifyRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=8)


@router.post("/2fa/enable")
def enable_2fa(
    payload: TotpVerifyRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not user.totp_secret:
        raise HTTPException(status_code=400, detail="Run 2FA setup first.")
    totp = pyotp.TOTP(user.totp_secret)
    if not totp.verify(payload.code.strip(), valid_window=1):
        raise HTTPException(status_code=400, detail="Invalid 6-digit authenticator code.")
    user.totp_enabled = True
    db.commit()
    log_security_event(
        db, "2fa.enabled", f"{user.full_name} enabled two-factor authentication",
        tenant_id=user.tenant_id, user_id=user.id, request=request,
    )
    return {"totp_enabled": True}


class Disable2faRequest(BaseModel):
    password: str


@router.post("/2fa/disable")
def disable_2fa(
    payload: Disable2faRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=403, detail="Invalid password.")
    user.totp_enabled = False
    user.totp_secret = None
    user.backup_codes = []
    db.commit()
    log_security_event(
        db, "2fa.disabled", f"{user.full_name} disabled two-factor authentication",
        tenant_id=user.tenant_id, user_id=user.id, severity="critical", request=request,
    )
    return {"totp_enabled": False}


# --- 4. Immutable Security Activity Log & CSV Export ---

@router.get("/events")
def list_security_events(
    event_type: Optional[str] = Query(None),
    severity: Optional[str] = Query(None),
    limit: int = Query(50, le=200),
    user: User = Depends(require_permission("audit.view")),
    db: Session = Depends(get_db),
):
    q = db.query(SecurityEvent).filter(SecurityEvent.tenant_id == user.tenant_id)
    if event_type:
        q = q.filter(SecurityEvent.event_type == event_type)
    if severity:
        q = q.filter(SecurityEvent.severity == severity)
    events = q.order_by(SecurityEvent.created_at.desc()).limit(limit).all()
    return [
        {
            "id": e.id,
            "event_type": e.event_type,
            "severity": e.severity,
            "description": e.description,
            "ip_address": e.ip_address,
            "shop_id": e.shop_id,
            "details": e.details or {},
            "created_at": e.created_at.isoformat(),
        }
        for e in events
    ]


@router.get("/events/export")
def export_security_events_csv(
    user: User = Depends(require_permission("audit.view")),
    db: Session = Depends(get_db),
):
    events = (
        db.query(SecurityEvent)
        .filter(SecurityEvent.tenant_id == user.tenant_id)
        .order_by(SecurityEvent.created_at.desc())
        .limit(500)
        .all()
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["created_at", "event_type", "severity", "description", "ip_address", "shop_id"])
    for e in events:
        w.writerow([e.created_at.isoformat(), e.event_type, e.severity, e.description, e.ip_address, e.shop_id or ""])
    return PlainTextResponse(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=shoppulse_security_events.csv"},
    )
