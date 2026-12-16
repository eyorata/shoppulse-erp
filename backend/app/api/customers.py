from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.models import Customer, CreditTransaction, User, Tenant, AuditLog
from app.schemas import CustomerCreate, CreditPaymentRequest
from app.core.security import get_current_user, require_active_subscription
from app.core.permissions import require_permission

router = APIRouter(prefix="/customers", tags=["Customer Credit Ledger"])


class CreditChargeRequest(BaseModel):
    amount: float = Field(..., gt=0)
    notes: str = ""


@router.get("")
def list_customers(user: User = Depends(require_permission("credit.view")), db: Session = Depends(get_db)):
    customers = (
        db.query(Customer)
        .filter(Customer.tenant_id == user.tenant_id)
        .order_by(Customer.balance_owed.desc(), Customer.name.asc())
        .all()
    )
    return [
        {
            "id": c.id,
            "name": c.name,
            "phone": c.phone,
            "credit_limit": float(c.credit_limit or 0),
            "balance_owed": float(c.balance_owed or 0),
        }
        for c in customers
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreate,
    user: User = Depends(require_permission("credit.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    c = Customer(
        tenant_id=tenant.id,
        name=payload.name,
        phone=payload.phone,
        credit_limit=payload.credit_limit,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return {
        "id": c.id,
        "name": c.name,
        "phone": c.phone,
        "credit_limit": float(c.credit_limit),
        "balance_owed": 0.0,
    }


@router.post("/{customer_id}/pay")
def record_credit_payment(
    customer_id: str,
    payload: CreditPaymentRequest,
    user: User = Depends(require_permission("credit.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id, Customer.tenant_id == tenant.id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")

    c.balance_owed = max(0.0, float(c.balance_owed or 0) - payload.amount)
    db.add(CreditTransaction(
        tenant_id=tenant.id,
        customer_id=c.id,
        amount=payload.amount,
        tx_type="payment",
        payment_method=payload.payment_method,
        notes=payload.notes or "Credit balance payment",
    ))
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="credit.payment",
        entity_type="customer", entity_id=c.id, details={"amount": payload.amount}
    ))
    db.commit()
    return {"id": c.id, "balance_owed": float(c.balance_owed)}


@router.post("/{customer_id}/charge")
def add_customer_credit(
    customer_id: str,
    payload: CreditChargeRequest,
    user: User = Depends(require_permission("credit.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id, Customer.tenant_id == tenant.id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")

    c.balance_owed = round(float(c.balance_owed or 0) + payload.amount, 2)
    db.add(CreditTransaction(
        tenant_id=tenant.id,
        customer_id=c.id,
        amount=payload.amount,
        tx_type="charge",
        payment_method="credit",
        notes=payload.notes or "Manual credit / Udhar added",
    ))
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="credit.charged",
        entity_type="customer", entity_id=c.id, details={"amount": payload.amount, "notes": payload.notes}
    ))
    db.commit()
    return {"id": c.id, "balance_owed": float(c.balance_owed)}


@router.get("/{customer_id}/transactions")
def list_customer_transactions(
    customer_id: str,
    user: User = Depends(require_permission("credit.view")),
    db: Session = Depends(get_db),
):
    txs = (
        db.query(CreditTransaction)
        .filter(CreditTransaction.tenant_id == user.tenant_id, CreditTransaction.customer_id == customer_id)
        .order_by(CreditTransaction.created_at.desc())
        .all()
    )
    return [
        {
            "id": t.id,
            "amount": float(t.amount),
            "tx_type": t.tx_type,
            "payment_method": t.payment_method,
            "notes": t.notes,
            "created_at": t.created_at.isoformat(),
        }
        for t in txs
    ]
