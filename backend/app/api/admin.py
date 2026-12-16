from datetime import datetime, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.core.config import settings
from app.core.rate_limit import rate_limit
from app.core.plans import get_plan
from app.core.permissions import log_security_event
from app.db.session import get_db
from app.db.models import Tenant, Branch, User, Product, Vendor, Customer, Sale, PlatformPayment, AuditLog

router = APIRouter(prefix="/admin", tags=["Platform Super-Admin"])
admin_bearer = HTTPBearer(auto_error=False)


def _check_admin_ip(request: Request):
    if settings.ADMIN_IP_ALLOWLIST.strip():
        allowed = {ip.strip() for ip in settings.ADMIN_IP_ALLOWLIST.split(",") if ip.strip()}
        client_ip = request.client.host if request.client else ""
        if client_ip not in allowed:
            raise HTTPException(status_code=403, detail="Admin access restricted by IP allowlist.")


def require_platform_admin(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(admin_bearer),
) -> str:
    _check_admin_ip(request)
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin authentication required")
    try:
        payload = jwt.decode(credentials.credentials, settings.ADMIN_JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        if not payload.get("is_platform_admin"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Platform admin access required")
        return payload.get("sub", "admin")
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired admin token")


class AdminLoginRequest(BaseModel):
    email: str
    password: str
    totp_code: Optional[str] = None


@router.post("/login", dependencies=[Depends(rate_limit(max_requests=8, window_seconds=300))])
def admin_login(payload: AdminLoginRequest, request: Request):
    _check_admin_ip(request)
    if payload.email.strip().lower() != settings.ADMIN_EMAIL.lower() or payload.password != settings.ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid Super-Admin credentials")
    expire = datetime.utcnow() + timedelta(minutes=settings.ADMIN_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode(
        {"sub": settings.ADMIN_EMAIL, "is_platform_admin": True, "exp": expire},
        settings.ADMIN_JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )
    return {"access_token": token, "token_type": "bearer", "email": settings.ADMIN_EMAIL, "expires_in_minutes": settings.ADMIN_TOKEN_EXPIRE_MINUTES}


@router.get("/overview")
def admin_overview(
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    tenants = db.query(Tenant).all()
    active_count = sum(1 for t in tenants if t.subscription_status == "active")
    grace_count = sum(1 for t in tenants if t.subscription_status == "grace_period")
    suspended_count = sum(1 for t in tenants if t.subscription_status == "suspended")

    mrr_etb = sum(
        get_plan(t.plan_tier)["price_etb"]
        for t in tenants
        if t.subscription_status == "active"
    )
    total_collected = db.query(func.coalesce(func.sum(PlatformPayment.amount), 0)).scalar()
    total_platform_sales = db.query(func.coalesce(func.sum(Sale.total_amount), 0)).filter(Sale.status == "completed").scalar()

    now = datetime.utcnow()
    soon = now + timedelta(days=7)
    renewing_soon = [
        {
            "id": t.id,
            "name": t.name,
            "plan_tier": t.plan_tier,
            "next_billing_date": t.next_billing_date.isoformat(),
        }
        for t in tenants
        if t.next_billing_date and now <= t.next_billing_date <= soon
    ]

    return {
        "total_shops": len(tenants),
        "active_shops": active_count,
        "grace_shops": grace_count,
        "suspended_shops": suspended_count,
        "mrr_etb": mrr_etb,
        "total_subscription_collected": round(float(total_collected or 0), 2),
        "total_platform_sales": round(float(total_platform_sales or 0), 2),
        "renewing_soon": renewing_soon,
    }


@router.get("/shops")
def list_all_shops(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None),
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Tenant)
    if status_filter and status_filter != "all":
        q = q.filter(Tenant.subscription_status == status_filter)
    if search:
        q = q.filter(Tenant.name.ilike(f"%{search.strip()}%"))

    tenants = q.order_by(Tenant.created_at.desc()).all()
    result = []
    for t in tenants:
        owner = db.query(User).filter(User.tenant_id == t.id, User.role == "owner").first()
        staff_count = db.query(User).filter(User.tenant_id == t.id, User.is_active == True).count()
        product_count = db.query(Product).filter(Product.tenant_id == t.id, Product.is_active == True).count()
        sales_vol = (
            db.query(func.coalesce(func.sum(Sale.total_amount), 0))
            .filter(Sale.tenant_id == t.id, Sale.status == "completed")
            .scalar()
        )
        result.append({
            "id": t.id,
            "name": t.name,
            "business_type": t.business_type,
            "currency": t.currency,
            "plan_tier": t.plan_tier,
            "plan_price_etb": get_plan(t.plan_tier)["price_etb"],
            "subscription_status": t.subscription_status,
            "next_billing_date": t.next_billing_date.isoformat() if t.next_billing_date else None,
            "last_paid_at": t.last_paid_at.isoformat() if t.last_paid_at else None,
            "grace_ends_at": t.grace_ends_at.isoformat() if t.grace_ends_at else None,
            "owner_name": owner.full_name if owner else "—",
            "owner_email": owner.email if owner else "—",
            "staff_count": staff_count,
            "product_count": product_count,
            "sales_volume": round(float(sales_vol or 0), 2),
            "created_at": t.created_at.isoformat(),
        })
    return result


@router.get("/shops/{tenant_id}")
def get_shop_details(
    tenant_id: str,
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Shop not found")

    branches = db.query(Branch).filter(Branch.tenant_id == t.id).order_by(Branch.created_at.asc()).all()
    staff = db.query(User).filter(User.tenant_id == t.id).order_by(User.created_at.asc()).all()
    payments = (
        db.query(PlatformPayment)
        .filter(PlatformPayment.tenant_id == t.id)
        .order_by(PlatformPayment.created_at.desc())
        .all()
    )

    product_count = db.query(Product).filter(Product.tenant_id == t.id, Product.is_active == True).count()
    vendor_count = db.query(Vendor).filter(Vendor.tenant_id == t.id).count()
    customer_count = db.query(Customer).filter(Customer.tenant_id == t.id).count()
    order_count = db.query(Sale).filter(Sale.tenant_id == t.id, Sale.status == "completed").count()
    last_sale = (
        db.query(Sale.sold_at)
        .filter(Sale.tenant_id == t.id, Sale.status == "completed")
        .order_by(Sale.sold_at.desc())
        .first()
    )

    return {
        "shop": {
            "id": t.id,
            "name": t.name,
            "business_type": t.business_type,
            "currency": t.currency,
            "plan_tier": t.plan_tier,
            "subscription_status": t.subscription_status,
            "next_billing_date": t.next_billing_date.isoformat() if t.next_billing_date else None,
            "last_paid_at": t.last_paid_at.isoformat() if t.last_paid_at else None,
            "grace_ends_at": t.grace_ends_at.isoformat() if t.grace_ends_at else None,
            "created_at": t.created_at.isoformat(),
        },
        "usage": {
            "staff_count": len([u for u in staff if u.is_active]),
            "branch_count": len(branches),
            "product_count": product_count,
            "vendor_count": vendor_count,
            "customer_count": customer_count,
            "order_count": order_count,
            "last_sale_at": last_sale[0].isoformat() if last_sale else None,
        },
        "branches": [
            {"id": b.id, "name": b.name, "location": b.location, "is_main": b.is_main}
            for b in branches
        ],
        "staff": [
            {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "is_active": u.is_active,
                "last_active_at": u.last_active_at.isoformat() if u.last_active_at else None,
            }
            for u in staff
        ],
        "payments": [
            {
                "id": p.id,
                "amount": float(p.amount),
                "currency": p.currency,
                "payment_method": p.payment_method,
                "reference": p.reference,
                "period_days": p.period_days,
                "created_at": p.created_at.isoformat(),
            }
            for p in payments
        ],
    }


class MarkPaidRequest(BaseModel):
    amount: float = Field(..., gt=0)
    payment_method: str = "telebirr"
    reference: str = ""
    period_days: int = Field(30, ge=1, le=365)
    notes: str = ""


@router.post("/shops/{tenant_id}/mark-paid")
def mark_shop_paid(
    tenant_id: str,
    payload: MarkPaidRequest,
    admin_email: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Shop not found")

    now = datetime.utcnow()
    base_date = t.next_billing_date if (t.next_billing_date and t.next_billing_date > now) else now
    t.subscription_status = "active"
    t.grace_ends_at = None
    t.last_paid_at = now
    t.next_billing_date = base_date + timedelta(days=payload.period_days)

    payment = PlatformPayment(
        tenant_id=t.id,
        amount=payload.amount,
        currency=t.currency,
        payment_method=payload.payment_method,
        reference=payload.reference,
        period_days=payload.period_days,
        notes=payload.notes,
        recorded_by=admin_email,
    )
    db.add(payment)
    db.add(AuditLog(
        tenant_id=t.id,
        action="platform.payment_recorded",
        entity_type="tenant",
        entity_id=t.id,
        details={"amount": payload.amount, "method": payload.payment_method, "days": payload.period_days},
    ))
    db.commit()
    return {
        "id": t.id,
        "subscription_status": t.subscription_status,
        "next_billing_date": t.next_billing_date.isoformat(),
    }


class StatusChangeRequest(BaseModel):
    status: str = Field(..., pattern="^(active|grace_period|suspended)$")


@router.post("/shops/{tenant_id}/status")
def set_shop_status(
    tenant_id: str,
    payload: StatusChangeRequest,
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Shop not found")

    before = t.subscription_status
    t.subscription_status = payload.status
    if payload.status == "grace_period":
        t.grace_ends_at = datetime.utcnow() + timedelta(days=7)
    elif payload.status == "active":
        t.grace_ends_at = None
        if not t.next_billing_date:
            t.next_billing_date = datetime.utcnow() + timedelta(days=30)

    db.add(AuditLog(
        tenant_id=t.id,
        action="platform.status_changed",
        entity_type="tenant",
        entity_id=t.id,
        details={"before": before, "after": payload.status},
    ))
    db.commit()
    return {"id": t.id, "subscription_status": t.subscription_status}


class AdminPlanRequest(BaseModel):
    plan_tier: str = Field(..., pattern="^(starter|growth|business)$")


@router.patch("/shops/{tenant_id}/plan")
def admin_change_plan(
    tenant_id: str,
    payload: AdminPlanRequest,
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Shop not found")
    t.plan_tier = payload.plan_tier
    db.commit()
    return {"id": t.id, "plan_tier": t.plan_tier}


@router.get("/payments")
def list_platform_payments(
    limit: int = 40,
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PlatformPayment, Tenant.name)
        .join(Tenant, Tenant.id == PlatformPayment.tenant_id)
        .order_by(PlatformPayment.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": p.id,
            "tenant_id": p.tenant_id,
            "shop_name": shop_name,
            "amount": float(p.amount),
            "currency": p.currency,
            "payment_method": p.payment_method,
            "reference": p.reference,
            "period_days": p.period_days,
            "created_at": p.created_at.isoformat(),
        }
        for p, shop_name in rows
    ]


class SupportViewRequest(BaseModel):
    reason: str = Field(..., min_length=3)


@router.post("/shops/{tenant_id}/support-view")
def admin_support_view(
    tenant_id: str,
    payload: SupportViewRequest,
    request: Request,
    admin_email: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    """Read-only audited support view — logs every access into audit_logs and security_events."""
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Shop not found")
    db.add(AuditLog(
        tenant_id=t.id, action="admin.support_view", entity_type="tenant", entity_id=t.id,
        details={"admin": admin_email, "reason": payload.reason},
    ))
    db.commit()
    log_security_event(
        db, "admin.support_view",
        f"Platform admin ({admin_email}) opened read-only support view: {payload.reason}",
        tenant_id=t.id, severity="warning", request=request,
    )
    return {"mode": "read_only_support", "shop": t.name, "reason": payload.reason, "audited": True}


@router.post("/run-expiry-check")
def run_expiry_check(
    _admin: str = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    """Automated billing check: overdue active shops -> grace_period; expired grace -> suspended."""
    now = datetime.utcnow()
    moved_to_grace = 0
    moved_to_suspended = 0

    for t in db.query(Tenant).all():
        if t.subscription_status == "active" and t.next_billing_date and t.next_billing_date < now:
            t.subscription_status = "grace_period"
            t.grace_ends_at = now + timedelta(days=7)
            moved_to_grace += 1
        elif t.subscription_status == "grace_period" and t.grace_ends_at and t.grace_ends_at < now:
            t.subscription_status = "suspended"
            moved_to_suspended += 1

    db.commit()
    return {"moved_to_grace": moved_to_grace, "moved_to_suspended": moved_to_suspended}
