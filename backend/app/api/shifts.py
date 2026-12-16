from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.db.session import get_db
from app.db.models import ShiftClose, Sale, User, Tenant, AuditLog
from app.schemas import ShiftCloseCreate
from app.core.security import get_current_user, require_active_subscription
from app.core.permissions import require_permission

router = APIRouter(prefix="/shifts", tags=["Shift Close (Z-Report)"])


def _get_expected_cash_since_last_close(db: Session, tenant_id: str):
    last_close = (
        db.query(ShiftClose)
        .filter(ShiftClose.tenant_id == tenant_id)
        .order_by(ShiftClose.closed_at.desc())
        .first()
    )
    since_dt = last_close.closed_at if last_close else (datetime.utcnow() - timedelta(days=1))

    cash_sales = (
        db.query(func.coalesce(func.sum(Sale.total_amount), 0))
        .filter(
            Sale.tenant_id == tenant_id,
            Sale.status == "completed",
            Sale.payment_method == "cash",
            Sale.sold_at > since_dt,
        )
        .scalar()
    )
    total_sales = (
        db.query(func.coalesce(func.sum(Sale.total_amount), 0))
        .filter(
            Sale.tenant_id == tenant_id,
            Sale.status == "completed",
            Sale.sold_at > since_dt,
        )
        .scalar()
    )
    return float(cash_sales or 0), float(total_sales or 0), since_dt


@router.get("/current")
def get_current_shift_summary(user: User = Depends(require_permission("shift.view")), db: Session = Depends(get_db)):
    expected_cash, total_sales, since_dt = _get_expected_cash_since_last_close(db, user.tenant_id)
    return {
        "since": since_dt.isoformat(),
        "expected_cash": round(expected_cash, 2),
        "total_sales": round(total_sales, 2),
    }


@router.get("")
def list_shift_closes(limit: int = 20, user: User = Depends(require_permission("shift.view")), db: Session = Depends(get_db)):
    closes = (
        db.query(ShiftClose)
        .filter(ShiftClose.tenant_id == user.tenant_id)
        .order_by(ShiftClose.closed_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": s.id,
            "expected_cash": float(s.expected_cash),
            "actual_cash": float(s.actual_cash),
            "variance": float(s.variance),
            "total_sales": float(s.total_sales),
            "notes": s.notes,
            "closed_at": s.closed_at.isoformat(),
        }
        for s in closes
    ]


@router.post("/close", status_code=status.HTTP_201_CREATED)
def close_shift(
    payload: ShiftCloseCreate,
    user: User = Depends(require_permission("shift.close")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    expected_cash, total_sales, _ = _get_expected_cash_since_last_close(db, tenant.id)
    variance = round(payload.actual_cash - expected_cash, 2)

    sc = ShiftClose(
        tenant_id=tenant.id,
        branch_id=user.branch_id,
        cashier_id=user.id,
        expected_cash=round(expected_cash, 2),
        actual_cash=round(payload.actual_cash, 2),
        variance=variance,
        total_sales=round(total_sales, 2),
        notes=payload.notes,
    )
    db.add(sc)
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="shift.closed",
        entity_type="shift_close", entity_id=sc.id,
        details={"expected_cash": expected_cash, "actual_cash": payload.actual_cash, "variance": variance}
    ))
    db.commit()
    db.refresh(sc)
    return {
        "id": sc.id,
        "expected_cash": float(sc.expected_cash),
        "actual_cash": float(sc.actual_cash),
        "variance": float(sc.variance),
        "total_sales": float(sc.total_sales),
        "closed_at": sc.closed_at.isoformat(),
    }
