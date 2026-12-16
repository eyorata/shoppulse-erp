from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.models import User, Vendor, Product, Branch, Tenant, AuditLog
from app.schemas import PlanChangeRequest
from app.core.security import get_current_user, get_current_tenant, require_roles
from app.core.permissions import require_permission
from app.core.plans import PLAN_TIERS, get_plan

router = APIRouter(prefix="/subscription", tags=["SaaS Subscription & Plans"])


@router.get("/plans")
def list_plans():
    return list(PLAN_TIERS.values())


@router.get("/status")
def get_subscription_status(
    user: User = Depends(get_current_user),
    tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db),
):
    plan = get_plan(tenant.plan_tier)
    usage = {
        "users": db.query(User).filter(User.tenant_id == tenant.id, User.is_active == True).count(),
        "branches": db.query(Branch).filter(Branch.tenant_id == tenant.id).count(),
        "vendors": db.query(Vendor).filter(Vendor.tenant_id == tenant.id).count(),
        "products": db.query(Product).filter(Product.tenant_id == tenant.id, Product.is_active == True).count(),
    }
    return {
        "plan_tier": tenant.plan_tier,
        "subscription_status": tenant.subscription_status,
        "grace_ends_at": tenant.grace_ends_at.isoformat() if tenant.grace_ends_at else None,
        "plan": plan,
        "usage": usage,
    }


@router.post("/change-plan")
def change_plan(
    payload: PlanChangeRequest,
    user: User = Depends(require_permission("billing.manage")),
    tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db),
):
    tenant.plan_tier = payload.plan_tier
    tenant.subscription_status = "active"
    tenant.grace_ends_at = None
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="subscription.plan_changed",
        entity_type="tenant", entity_id=tenant.id, details={"new_plan": payload.plan_tier}
    ))
    db.commit()
    return {"plan_tier": tenant.plan_tier, "subscription_status": tenant.subscription_status}


@router.post("/simulate-grace-period")
def simulate_grace_period(
    user: User = Depends(require_permission("billing.manage")),
    tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db),
):
    """Toggle between active and 7-day read-only grace_period for testing SaaS billing resilience."""
    if tenant.subscription_status == "active":
        tenant.subscription_status = "grace_period"
        tenant.grace_ends_at = datetime.utcnow() + timedelta(days=7)
    else:
        tenant.subscription_status = "active"
        tenant.grace_ends_at = None
    db.commit()
    return {
        "subscription_status": tenant.subscription_status,
        "grace_ends_at": tenant.grace_ends_at.isoformat() if tenant.grace_ends_at else None,
    }
