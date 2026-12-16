from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.models import Vendor, User, Tenant, AuditLog
from app.schemas import VendorCreate, VendorPaymentRequest
from app.core.security import get_current_user, require_roles, require_active_subscription
from app.core.permissions import require_permission
from app.core.plans import get_plan

router = APIRouter(prefix="/vendors", tags=["Vendors"])


class VendorChargeRequest(BaseModel):
    amount: float = Field(..., gt=0)
    notes: str = ""


@router.get("")
def list_vendors(user: User = Depends(require_permission("vendors.view")), db: Session = Depends(get_db)):
    vendors = db.query(Vendor).filter(Vendor.tenant_id == user.tenant_id).order_by(Vendor.name.asc()).all()
    return [
        {
            "id": v.id,
            "name": v.name,
            "phone": v.phone,
            "email": v.email,
            "notes": v.notes,
            "balance_owed": float(v.balance_owed or 0),
        }
        for v in vendors
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_vendor(
    payload: VendorCreate,
    user: User = Depends(require_permission("vendors.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    plan = get_plan(tenant.plan_tier)
    count = db.query(Vendor).filter(Vendor.tenant_id == tenant.id).count()
    if plan["max_vendors"] is not None and count >= plan["max_vendors"]:
        raise HTTPException(
            status_code=403,
            detail=f"Plan limit reached: {plan['name']} plan allows up to {plan['max_vendors']} vendors.",
        )

    v = Vendor(
        tenant_id=tenant.id,
        name=payload.name,
        phone=payload.phone,
        email=payload.email,
        notes=payload.notes,
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return {
        "id": v.id,
        "name": v.name,
        "phone": v.phone,
        "email": v.email,
        "notes": v.notes,
        "balance_owed": float(v.balance_owed or 0),
    }


@router.post("/{vendor_id}/pay")
def pay_vendor(
    vendor_id: str,
    payload: VendorPaymentRequest,
    user: User = Depends(require_permission("vendors.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    v = db.query(Vendor).filter(Vendor.id == vendor_id, Vendor.tenant_id == tenant.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    v.balance_owed = max(0.0, float(v.balance_owed or 0) - payload.amount)
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="vendor.payment",
        entity_type="vendor", entity_id=v.id, details={"amount": payload.amount, "notes": payload.notes}
    ))
    db.commit()
    return {"id": v.id, "balance_owed": float(v.balance_owed)}


@router.post("/{vendor_id}/charge")
def add_vendor_bill(
    vendor_id: str,
    payload: VendorChargeRequest,
    user: User = Depends(require_permission("vendors.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    v = db.query(Vendor).filter(Vendor.id == vendor_id, Vendor.tenant_id == tenant.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    v.balance_owed = round(float(v.balance_owed or 0) + payload.amount, 2)
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="vendor.bill_added",
        entity_type="vendor", entity_id=v.id, details={"amount": payload.amount, "notes": payload.notes}
    ))
    db.commit()
    return {"id": v.id, "balance_owed": float(v.balance_owed)}
