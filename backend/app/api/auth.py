import secrets
import uuid
import httpx
from datetime import datetime, timedelta
from typing import Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session
from app.core.config import settings
from app.db.session import get_db
from app.db.models import Tenant, Branch, User, ShopMember, UserSession, OtpCode, InviteToken, AuditLog
from app.core.notifications import send_otp_message
from app.db.migrations import DEFAULT_PERMISSIONS
from app.schemas import RegisterRequest, LoginRequest, StaffCreate
from app.core.security import (
    hash_password, verify_and_upgrade_password, hash_pin, create_access_token,
    validate_password_policy, generate_opaque_token, hash_token,
    check_progressive_lockout, record_failed_login, clear_failed_logins,
    verify_csrf, get_current_user, get_current_tenant, require_roles, require_active_subscription
)
from app.core.templates import BUSINESS_TEMPLATES
from app.core.plans import get_plan
from app.core.seeder import populate_template_and_demo

router = APIRouter(tags=["Auth & Onboarding"])


def _set_auth_cookies(response: Response, refresh_token: str, csrf_token: str, remember: bool = True):
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400 if remember else None
    response.set_cookie(
        key="sp_refresh",
        value=refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        max_age=max_age,
        path="/api/auth",
    )
    response.set_cookie(
        key="sp_csrf",
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        max_age=max_age,
        path="/",
    )


def _clear_auth_cookies(response: Response):
    response.delete_cookie(key="sp_refresh", path="/api/auth", domain=settings.COOKIE_DOMAIN)
    response.delete_cookie(key="sp_csrf", path="/", domain=settings.COOKIE_DOMAIN)


def _create_user_session(
    db: Session,
    user: User,
    request: Request,
    remember: bool = True,
    device_name: Optional[str] = None,
    family_id: Optional[str] = None,
):
    raw_refresh = generate_opaque_token()
    csrf_token = generate_opaque_token()[:32]
    ua = request.headers.get("user-agent", "")[:250]
    ip = request.client.host if request.client else "unknown"
    days = settings.REFRESH_TOKEN_EXPIRE_DAYS if remember else 1

    sess = UserSession(
        tenant_id=user.tenant_id,
        user_id=user.id,
        family_id=family_id or str(uuid.uuid4()),
        token_hash=hash_token(raw_refresh),
        device_name=device_name or ("Web Browser" if "Mozilla" in ua else "POS Client"),
        user_agent=ua,
        ip_address=ip,
        is_remembered=remember,
        expires_at=datetime.utcnow() + timedelta(days=days),
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return sess, raw_refresh, csrf_token


@router.get("/templates")
def list_business_templates():
    return [
        {
            "id": t["id"],
            "name": t["name"],
            "description": t["description"],
            "units": t["units"],
            "sample_items": [p["name"] for p in t["products"][:5]],
            "item_count": len(t["products"]),
        }
        for t in BUSINESS_TEMPLATES.values()
    ]


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register_shop(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    validate_password_policy(payload.password)
    norm_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email.ilike(norm_email)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered")

    tenant = Tenant(
        name=payload.shop_name,
        business_type=payload.business_type if payload.business_type in BUSINESS_TEMPLATES else "general",
        currency=payload.currency or "ETB",
        plan_tier=payload.plan_tier if payload.plan_tier in ("starter", "growth", "business") else "starter",
        subscription_status="active",
        next_billing_date=datetime.utcnow() + timedelta(days=30),
    )
    db.add(tenant)
    db.flush()

    branch = Branch(
        tenant_id=tenant.id,
        name=f"{payload.shop_name} - Main Branch",
        location="Main Shop",
        is_main=True,
    )
    db.add(branch)
    db.flush()

    owner = User(
        tenant_id=tenant.id,
        branch_id=branch.id,
        email=norm_email,
        full_name=payload.owner_name,
        password_hash=hash_password(payload.password),
        pin_code=hash_pin(payload.pin_code or "1234"),
        role="owner",
        is_active=True,
        token_version=1,
    )
    db.add(owner)
    db.flush()

    db.add(ShopMember(
        tenant_id=tenant.id,
        user_id=owner.id,
        shop_id=branch.id,
        role="owner",
        status="active",
        custom_permissions=DEFAULT_PERMISSIONS["owner"],
    ))

    populate_template_and_demo(db, tenant, owner, branch, seed_demo=payload.seed_demo)

    sess, raw_refresh, csrf_token = _create_user_session(db, owner, request, remember=True)
    _set_auth_cookies(response, raw_refresh, csrf_token, remember=True)
    token = create_access_token({"sub": owner.id, "tenant_id": tenant.id, "role": owner.role, "tv": owner.token_version or 1, "sid": sess.id})

    return {
        "access_token": token,
        "refresh_token": raw_refresh,
        "csrf_token": csrf_token,
        "token_type": "bearer",
        "session_id": sess.id,
        "user": {
            "id": owner.id,
            "email": owner.email,
            "full_name": owner.full_name,
            "role": owner.role,
            "must_change_password": False,
        },
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "business_type": tenant.business_type,
            "currency": tenant.currency,
            "plan_tier": tenant.plan_tier,
            "subscription_status": tenant.subscription_status,
        },
    }


class GoogleAuthRequest(BaseModel):
    id_token: str
    remember_device: bool = True


def _verify_google_id_token(id_token: str) -> dict:
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=503, detail="Google Sign-In is not configured on the server.")
    try:
        r = httpx.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": id_token}, timeout=8.0)
    except Exception:
        raise HTTPException(status_code=502, detail="Could not reach Google authentication service.")
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid Google sign-in token.")
    info = r.json()
    if info.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=401, detail="Google token client mismatch.")
    if str(info.get("email_verified")).lower() != "true" or not info.get("email"):
        raise HTTPException(status_code=401, detail="Google email is not verified.")
    return info


@router.post("/auth/google")
def google_login(payload: GoogleAuthRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    info = _verify_google_id_token(payload.id_token)
    norm_email = info["email"].strip().lower()

    user = db.query(User).filter(User.email.ilike(norm_email)).first()
    if not user:
        return {
            "needs_onboarding": True,
            "email": norm_email,
            "full_name": info.get("name") or norm_email.split("@")[0],
        }

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your account has been suspended or removed.")
    memberships = db.query(ShopMember).filter(ShopMember.user_id == user.id).all()
    if memberships and not any(m.status == "active" for m in memberships):
        raise HTTPException(status_code=403, detail="Your account has been suspended or removed.")

    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    sess, raw_refresh, csrf_token = _create_user_session(db, user, request, remember=payload.remember_device)
    _set_auth_cookies(response, raw_refresh, csrf_token, remember=payload.remember_device)
    token = create_access_token({"sub": user.id, "tenant_id": user.tenant_id, "role": user.role, "tv": user.token_version or 1, "sid": sess.id})

    return {
        "needs_onboarding": False,
        "access_token": token,
        "refresh_token": raw_refresh,
        "csrf_token": csrf_token,
        "token_type": "bearer",
        "session_id": sess.id,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "branch_id": user.branch_id,
            "must_change_password": bool(user.must_change_password),
        },
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "business_type": tenant.business_type,
            "currency": tenant.currency,
            "plan_tier": tenant.plan_tier,
            "subscription_status": tenant.subscription_status,
        },
    }


@router.post("/auth/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    ident = payload.email.strip().lower()
    if "@" not in ident:
        ident = f"{ident.replace(' ', '').replace('+', '')}@phone.shoppulse.local"
    ip = request.client.host if request.client else "unknown"

    check_progressive_lockout(db, ident, ip)

    candidates = db.query(User).filter(User.email.ilike(ident)).all()
    if not candidates:
        record_failed_login(db, ident, ip)
        raise HTTPException(status_code=401, detail="Incorrect phone/email or password")

    user = None
    upgraded_hash = None
    for cand in candidates:
        ok, new_hash = verify_and_upgrade_password(payload.password, cand.password_hash)
        if ok:
            user = cand
            upgraded_hash = new_hash
            break

    if not user:
        record_failed_login(db, ident, ip)
        raise HTTPException(status_code=401, detail="Incorrect phone/email or password")

    if not user.is_active:
        raise HTTPException(status_code=401, detail="Incorrect phone/email or password")

    memberships = db.query(ShopMember).filter(ShopMember.user_id == user.id).all()
    if memberships and not any(m.status == "active" for m in memberships):
        raise HTTPException(status_code=401, detail="Incorrect phone/email or password")

    # Transparently upgrade legacy bcrypt hash to Argon2id
    if upgraded_hash:
        user.password_hash = upgraded_hash
        db.commit()

    clear_failed_logins(db, ident, ip)

    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    sess, raw_refresh, csrf_token = _create_user_session(
        db, user, request, remember=payload.remember_device, device_name=payload.device_name
    )
    _set_auth_cookies(response, raw_refresh, csrf_token, remember=payload.remember_device)
    token = create_access_token({"sub": user.id, "tenant_id": user.tenant_id, "role": user.role, "tv": user.token_version or 1, "sid": sess.id})

    return {
        "access_token": token,
        "refresh_token": raw_refresh,
        "csrf_token": csrf_token,
        "token_type": "bearer",
        "session_id": sess.id,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "branch_id": user.branch_id,
            "must_change_password": bool(user.must_change_password),
        },
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "business_type": tenant.business_type,
            "currency": tenant.currency,
            "plan_tier": tenant.plan_tier,
            "subscription_status": tenant.subscription_status,
        },
    }


class GoogleAuthRequest(BaseModel):
    id_token: str
    remember_device: bool = True


def _verify_google_id_token(id_token: str) -> dict:
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=503, detail="Google Sign-In is not configured on the server.")
    try:
        r = httpx.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": id_token}, timeout=8.0)
    except Exception:
        raise HTTPException(status_code=502, detail="Could not reach Google authentication service.")
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid Google sign-in token.")
    info = r.json()
    if info.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=401, detail="Google token client mismatch.")
    if str(info.get("email_verified")).lower() != "true" or not info.get("email"):
        raise HTTPException(status_code=401, detail="Google email is not verified.")
    return info


@router.post("/auth/google")
def google_login(payload: GoogleAuthRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    info = _verify_google_id_token(payload.id_token)
    norm_email = info["email"].strip().lower()

    user = db.query(User).filter(User.email.ilike(norm_email)).first()
    if not user:
        return {
            "needs_onboarding": True,
            "email": norm_email,
            "full_name": info.get("name") or norm_email.split("@")[0],
        }

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your account has been suspended or removed.")
    memberships = db.query(ShopMember).filter(ShopMember.user_id == user.id).all()
    if memberships and not any(m.status == "active" for m in memberships):
        raise HTTPException(status_code=403, detail="Your account has been suspended or removed.")

    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    sess, raw_refresh, csrf_token = _create_user_session(db, user, request, remember=payload.remember_device)
    _set_auth_cookies(response, raw_refresh, csrf_token, remember=payload.remember_device)
    token = create_access_token({"sub": user.id, "tenant_id": user.tenant_id, "role": user.role, "tv": user.token_version or 1, "sid": sess.id})

    return {
        "needs_onboarding": False,
        "access_token": token,
        "refresh_token": raw_refresh,
        "csrf_token": csrf_token,
        "token_type": "bearer",
        "session_id": sess.id,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "branch_id": user.branch_id,
            "must_change_password": bool(user.must_change_password),
        },
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "business_type": tenant.business_type,
            "currency": tenant.currency,
            "plan_tier": tenant.plan_tier,
            "subscription_status": tenant.subscription_status,
        },
    }


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = None


@router.post("/auth/refresh")
def refresh_session(
    request: Request,
    response: Response,
    payload: Optional[RefreshRequest] = None,
    db: Session = Depends(get_db),
):
    verify_csrf(request)
    raw_token = request.cookies.get("sp_refresh") or (payload.refresh_token if payload else None)
    if not raw_token:
        raise HTTPException(status_code=401, detail="Refresh token missing")

    t_hash = hash_token(raw_token)
    sess = db.query(UserSession).filter(UserSession.token_hash == t_hash).first()
    if not sess:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    # Refresh-token reuse detection: if an already-rotated/revoked token is used, revoke the entire session family!
    if sess.revoked_at is not None:
        now = datetime.utcnow()
        db.query(UserSession).filter(
            UserSession.family_id == sess.family_id,
            UserSession.revoked_at.is_(None),
        ).update({"revoked_at": now})
        db.commit()
        _clear_auth_cookies(response)
        raise HTTPException(status_code=401, detail="Refresh token reuse detected. Session family revoked.")

    if sess.expires_at < datetime.utcnow():
        _clear_auth_cookies(response)
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")

    user = db.query(User).filter(User.id == sess.user_id, User.is_active == True).first()
    if not user:
        _clear_auth_cookies(response)
        raise HTTPException(status_code=401, detail="User inactive or not found")

    memberships = db.query(ShopMember).filter(ShopMember.user_id == user.id).all()
    if memberships and not any(m.status == "active" for m in memberships):
        _clear_auth_cookies(response)
        raise HTTPException(status_code=401, detail="Shop access suspended or removed")

    # Rotate refresh token (sliding 30d window)
    sess.revoked_at = datetime.utcnow()
    sess.last_used_at = datetime.utcnow()
    new_sess, new_raw_refresh, new_csrf = _create_user_session(
        db, user, request, remember=sess.is_remembered, device_name=sess.device_name, family_id=sess.family_id
    )
    _set_auth_cookies(response, new_raw_refresh, new_csrf, remember=sess.is_remembered)
    new_access = create_access_token({"sub": user.id, "tenant_id": user.tenant_id, "role": user.role, "tv": user.token_version or 1, "sid": new_sess.id})

    return {
        "access_token": new_access,
        "refresh_token": new_raw_refresh,
        "csrf_token": new_csrf,
        "token_type": "bearer",
        "session_id": new_sess.id,
    }


@router.post("/auth/logout")
def logout_session(
    request: Request,
    response: Response,
    payload: Optional[RefreshRequest] = None,
    db: Session = Depends(get_db),
):
    verify_csrf(request)
    raw_token = request.cookies.get("sp_refresh") or (payload.refresh_token if payload else None)
    if raw_token:
        sess = db.query(UserSession).filter(UserSession.token_hash == hash_token(raw_token)).first()
        if sess and sess.revoked_at is None:
            sess.revoked_at = datetime.utcnow()
            db.commit()
    _clear_auth_cookies(response)
    return {"status": "logged_out"}


@router.get("/auth/me")
def get_me(user: User = Depends(get_current_user), tenant: Tenant = Depends(get_current_tenant)):
    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "branch_id": user.branch_id,
            "must_change_password": bool(user.must_change_password),
        },
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "business_type": tenant.business_type,
            "currency": tenant.currency,
            "plan_tier": tenant.plan_tier,
            "subscription_status": tenant.subscription_status,
            "allow_managers_promote_to_manager": bool(tenant.allow_managers_promote_to_manager),
            "plan": get_plan(tenant.plan_tier),
        },
    }


class ChangePasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=8)


@router.post("/auth/change-password")
def change_own_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    validate_password_policy(payload.new_password)
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    db.commit()
    return {"status": "password_updated"}


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(..., min_length=3)


@router.post("/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Always returns a generic 200 response so attackers cannot enumerate accounts."""
    ident = payload.identifier.strip().lower()
    if "@" not in ident:
        ident = f"{ident.replace(' ', '').replace('+', '')}@phone.shoppulse.local"

    user = db.query(User).filter(User.email.ilike(ident), User.is_active == True).first()
    if user:
        code = f"{secrets.randbelow(1000000):06d}"
        db.add(OtpCode(
            user_id=user.id,
            target=payload.identifier.strip(),
            code_hash=hash_token(code),
            purpose="password_reset",
            expires_at=datetime.utcnow() + timedelta(minutes=10),
        ))
        db.commit()
        send_otp_message(payload.identifier.strip(), code, purpose="password reset")

    return {"message": "If an account exists for that phone/email, a 6-digit verification code has been sent."}


class ResetPasswordOtpRequest(BaseModel):
    identifier: str
    otp_code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8)


@router.post("/auth/reset-password-otp")
def reset_password_with_otp(payload: ResetPasswordOtpRequest, db: Session = Depends(get_db)):
    validate_password_policy(payload.new_password)
    ident = payload.identifier.strip().lower()
    if "@" not in ident:
        ident = f"{ident.replace(' ', '').replace('+', '')}@phone.shoppulse.local"

    user = db.query(User).filter(User.email.ilike(ident)).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")

    otp = (
        db.query(OtpCode)
        .filter(
            OtpCode.user_id == user.id,
            OtpCode.purpose == "password_reset",
            OtpCode.used_at.is_(None),
        )
        .order_by(OtpCode.created_at.desc())
        .first()
    )
    if not otp or otp.expires_at < datetime.utcnow() or otp.attempts >= otp.max_attempts:
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")

    if otp.code_hash != hash_token(payload.otp_code.strip()):
        otp.attempts = (otp.attempts or 0) + 1
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")

    otp.used_at = datetime.utcnow()
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    user.token_version = (user.token_version or 1) + 1
    db.query(UserSession).filter(UserSession.user_id == user.id, UserSession.revoked_at.is_(None)).update({"revoked_at": datetime.utcnow()})
    db.commit()
    return {"status": "password_reset_complete"}


@router.get("/auth/invite/{token}")
def inspect_invite_token(token: str, db: Session = Depends(get_db)):
    inv = db.query(InviteToken).filter(InviteToken.token_hash == hash_token(token)).first()
    if not inv or inv.used_at is not None or inv.expires_at < datetime.utcnow():
        raise HTTPException(status_code=404, detail="Invite link is invalid or has expired.")
    tenant = db.query(Tenant).filter(Tenant.id == inv.tenant_id).first()
    return {
        "full_name": inv.full_name,
        "email_or_phone": inv.email_or_phone,
        "role": inv.role,
        "shop_name": tenant.name if tenant else "ShopPulse Shop",
    }


class AcceptInviteRequest(BaseModel):
    token: str
    password: str = Field(..., min_length=8)
    pin_code: Optional[str] = None


@router.post("/auth/accept-invite")
def accept_invite(payload: AcceptInviteRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    validate_password_policy(payload.password)
    inv = db.query(InviteToken).filter(InviteToken.token_hash == hash_token(payload.token)).first()
    if not inv or inv.used_at is not None or inv.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="Invite link is invalid or has expired.")

    email_val = inv.email_or_phone.strip()
    if "@" not in email_val:
        email_val = f"{email_val.replace(' ', '').replace('+', '')}@phone.shoppulse.local"

    user = db.query(User).filter(User.email.ilike(email_val)).first()
    if not user:
        user = User(
            tenant_id=inv.tenant_id,
            branch_id=inv.shop_ids[0] if inv.shop_ids else None,
            email=email_val,
            full_name=inv.full_name,
            password_hash=hash_password(payload.password),
            pin_code=hash_pin(payload.pin_code) if payload.pin_code else None,
            role=inv.role,
            is_active=True,
            must_change_password=False,
            token_version=1,
        )
        db.add(user)
        db.flush()
    else:
        user.password_hash = hash_password(payload.password)
        user.must_change_password = False

    for sid in (inv.shop_ids or []):
        existing_m = db.query(ShopMember).filter(ShopMember.user_id == user.id, ShopMember.shop_id == sid).first()
        if existing_m:
            existing_m.role = inv.role
            existing_m.status = "active"
            existing_m.custom_permissions = DEFAULT_PERMISSIONS.get(inv.role, {})
        else:
            db.add(ShopMember(
                tenant_id=inv.tenant_id,
                user_id=user.id,
                shop_id=sid,
                role=inv.role,
                status="active",
                custom_permissions=DEFAULT_PERMISSIONS.get(inv.role, {}),
                invited_by=inv.invited_by,
            ))

    inv.used_at = datetime.utcnow()
    db.commit()

    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    sess, raw_refresh, csrf_token = _create_user_session(db, user, request, remember=True)
    _set_auth_cookies(response, raw_refresh, csrf_token, remember=True)
    access = create_access_token({"sub": user.id, "tenant_id": tenant.id, "role": user.role, "tv": user.token_version or 1, "sid": sess.id})
    return {
        "access_token": access,
        "refresh_token": raw_refresh,
        "csrf_token": csrf_token,
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role, "branch_id": user.branch_id},
        "tenant": {"id": tenant.id, "name": tenant.name, "business_type": tenant.business_type, "currency": tenant.currency, "plan_tier": tenant.plan_tier, "subscription_status": tenant.subscription_status},
    }


@router.get("/staff")
def list_staff(
    user: User = Depends(require_roles(["owner", "manager"])),
    db: Session = Depends(get_db),
):
    staff = db.query(User).filter(User.tenant_id == user.tenant_id).order_by(User.created_at.asc()).all()
    return [
        {
            "id": s.id,
            "email": s.email,
            "full_name": s.full_name,
            "role": s.role,
            "is_active": s.is_active,
            "created_at": s.created_at.isoformat(),
        }
        for s in staff
    ]


@router.post("/staff", status_code=status.HTTP_201_CREATED)
def create_staff(
    payload: StaffCreate,
    user: User = Depends(require_roles(["owner"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    validate_password_policy(payload.password)
    plan = get_plan(tenant.plan_tier)
    current_count = db.query(User).filter(User.tenant_id == tenant.id, User.is_active == True).count()
    if plan["max_users"] is not None and current_count >= plan["max_users"]:
        raise HTTPException(
            status_code=403,
            detail=f"Plan limit reached: {plan['name']} plan allows up to {plan['max_users']} staff users. Upgrade to add more.",
        )

    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=400, detail="Email already exists")

    new_user = User(
        tenant_id=tenant.id,
        branch_id=payload.branch_id or user.branch_id,
        email=payload.email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        pin_code=hash_pin(payload.pin_code) if payload.pin_code else None,
        role=payload.role,
        is_active=True,
    )
    db.add(new_user)
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="staff.created",
        entity_type="user", entity_id=new_user.id, details={"role": payload.role, "email": payload.email}
    ))
    db.commit()
    db.refresh(new_user)
    return {
        "id": new_user.id,
        "email": new_user.email,
        "full_name": new_user.full_name,
        "role": new_user.role,
        "is_active": new_user.is_active,
    }


@router.patch("/staff/{staff_id}/toggle")
def toggle_staff(
    staff_id: str,
    user: User = Depends(require_roles(["owner"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == staff_id, User.tenant_id == tenant.id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Staff member not found")
    if target.id == user.id:
        raise HTTPException(status_code=400, detail="Cannot deactivate yourself")
    target.is_active = not target.is_active
    db.commit()
    return {"id": target.id, "is_active": target.is_active}
