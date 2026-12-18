from typing import Optional, List
from datetime import datetime, date, time
import uuid
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.db.session import get_db
from app.db.models import (
    Sale, SaleItem, Product, Branch, BranchStock, StockMovement, Customer,
    CreditTransaction, DailySalesSummary, AuditLog, User, Tenant
)
from app.schemas import SaleCreate, VoidSaleRequest
from app.core.security import get_current_user, require_active_subscription, verify_pin
from app.core.permissions import require_permission, get_user_allowed_shops, log_security_event

router = APIRouter(prefix="/sales", tags=["POS & Sales"])


@router.get("")
def list_sales(
    limit: int = 40,
    branch_id: Optional[str] = Query(None),
    user: User = Depends(require_permission("sales.view")),
    db: Session = Depends(get_db),
):
    q = db.query(Sale).filter(Sale.tenant_id == user.tenant_id)
    if branch_id and branch_id != "all":
        q = q.filter(Sale.branch_id == branch_id)
    sales = q.order_by(Sale.sold_at.desc()).limit(limit).all()
    result = []
    for s in sales:
        items = db.query(SaleItem).filter(SaleItem.sale_id == s.id).all()
        result.append({
            "id": s.id,
            "total_amount": float(s.total_amount),
            "total_cost": float(s.total_cost),
            "profit": round(float(s.total_amount) - float(s.total_cost), 2),
            "discount_amount": float(s.discount_amount or 0),
            "payment_method": s.payment_method,
            "status": s.status,
            "void_reason": s.void_reason,
            "sold_at": s.sold_at.isoformat(),
            "items": [
                {
                    "product_id": i.product_id,
                    "product_name": i.product_name,
                    "quantity": float(i.quantity),
                    "unit_price": float(i.unit_price),
                }
                for i in items
            ],
        })
    return result


@router.post("", status_code=status.HTTP_201_CREATED)
def create_sale(
    payload: SaleCreate,
    user: User = Depends(require_permission("sales.create")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Sale must have at least one item")

    # Idempotency check for offline-first POS sync
    if payload.client_tx_id:
        existing = db.query(Sale).filter(
            Sale.tenant_id == tenant.id,
            Sale.client_tx_id == payload.client_tx_id
        ).first()
        if existing:
            return {"id": existing.id, "status": "already_synced", "total_amount": float(existing.total_amount)}

    target_branch_id = payload.branch_id or user.branch_id
    if not target_branch_id:
        b = db.query(Branch).filter(Branch.tenant_id == tenant.id).first()
        target_branch_id = b.id if b else None

    total_amount = 0.0
    total_cost = 0.0
    resolved_items = []

    for item in payload.items:
        prod = db.query(Product).filter(Product.id == item.product_id, Product.tenant_id == tenant.id).first()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")

        bs = None
        if target_branch_id:
            bs = db.query(BranchStock).filter(
                BranchStock.branch_id == target_branch_id,
                BranchStock.product_id == prod.id,
            ).first()
        avail_stock = float(bs.current_stock) if bs else float(prod.current_stock or 0)
        if avail_stock < item.quantity:
            raise HTTPException(status_code=400, detail=f"Insufficient stock for {prod.name} (Available: {avail_stock})")

        u_price = item.unit_price if item.unit_price is not None else float(prod.sell_price)
        u_cost = float(prod.cost_price)
        total_amount += u_price * item.quantity
        total_cost += u_cost * item.quantity
        resolved_items.append((prod, bs, item.quantity, u_price, u_cost))

    final_total = max(0.0, round(total_amount - payload.discount_amount, 2))
    final_cost = round(total_cost, 2)

    # Validate customer if credit sale
    customer = None
    if payload.payment_method == "credit":
        if not payload.customer_id:
            raise HTTPException(status_code=400, detail="Customer is required for credit sales")
        customer = db.query(Customer).filter(Customer.id == payload.customer_id, Customer.tenant_id == tenant.id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Customer not found")

    sale = Sale(
        tenant_id=tenant.id,
        branch_id=target_branch_id,
        cashier_id=user.id,
        customer_id=payload.customer_id,
        client_tx_id=payload.client_tx_id,
        total_amount=final_total,
        total_cost=final_cost,
        discount_amount=payload.discount_amount,
        payment_method=payload.payment_method,
        payment_breakdown=payload.payment_breakdown,
        status="completed",
        sold_at=datetime.utcnow(),
    )
    db.add(sale)
    db.flush()

    for prod, bs, qty, u_price, u_cost in resolved_items:
        db.add(SaleItem(
            tenant_id=tenant.id,
            sale_id=sale.id,
            product_id=prod.id,
            product_name=prod.name,
            quantity=qty,
            unit_price=u_price,
            unit_cost=u_cost,
        ))
        if bs:
            bs.current_stock = float(bs.current_stock) - qty
            db.flush()
            total_bs = db.query(func.coalesce(func.sum(BranchStock.current_stock), 0)).filter(BranchStock.product_id == prod.id).scalar()
            prod.current_stock = float(total_bs or 0)
        else:
            prod.current_stock = float(prod.current_stock) - qty
        db.add(StockMovement(
            tenant_id=tenant.id,
            branch_id=target_branch_id,
            product_id=prod.id,
            user_id=user.id,
            change_qty=-qty,
            unit_cost=u_cost,
            reason="sale",
            notes=f"POS Sale {sale.id[:8]}",
        ))

    if customer:
        customer.balance_owed = float(customer.balance_owed or 0) + final_total
        db.add(CreditTransaction(
            tenant_id=tenant.id,
            customer_id=customer.id,
            sale_id=sale.id,
            amount=final_total,
            tx_type="charge",
            notes=f"POS Credit Sale {sale.id[:8]}",
        ))

    # Upsert daily_sales_summary
    today = date.today()
    summary = db.query(DailySalesSummary).filter(
        DailySalesSummary.tenant_id == tenant.id,
        DailySalesSummary.summary_date == today,
    ).first()
    if summary:
        summary.revenue = float(summary.revenue) + final_total
        summary.gross_profit = float(summary.gross_profit) + (final_total - final_cost)
        summary.order_count += 1
    else:
        db.add(DailySalesSummary(
            tenant_id=tenant.id,
            summary_date=today,
            revenue=final_total,
            gross_profit=round(final_total - final_cost, 2),
            order_count=1,
        ))

    db.commit()
    db.refresh(sale)
    return {
        "id": sale.id,
        "total_amount": float(sale.total_amount),
        "profit": round(final_total - final_cost, 2),
        "payment_method": sale.payment_method,
        "sold_at": sale.sold_at.isoformat(),
    }


@router.post("/{sale_id}/void")
def void_sale(
    sale_id: str,
    payload: VoidSaleRequest,
    user: User = Depends(require_permission("sales.void")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    sale = db.query(Sale).filter(Sale.id == sale_id, Sale.tenant_id == tenant.id).first()
    if not sale:
        raise HTTPException(status_code=404, detail="Sale not found")
    if sale.status == "voided":
        raise HTTPException(status_code=400, detail="Sale is already voided")

    # Require owner/manager role OR valid manager PIN
    if user.role == "cashier":
        managers = db.query(User).filter(
            User.tenant_id == tenant.id,
            User.role.in_(["owner", "manager"]),
            User.is_active == True,
        ).all()
        approver = next((m for m in managers if verify_pin(payload.manager_pin, m.pin_code)), None)
        if not approver:
            raise HTTPException(status_code=403, detail="Invalid Manager PIN for voiding sale")

    sale.status = "voided"
    sale.void_reason = payload.reason

    # Restore stock
    items = db.query(SaleItem).filter(SaleItem.sale_id == sale.id).all()
    for item in items:
        prod = db.query(Product).filter(Product.id == item.product_id).first()
        if prod:
            prod.current_stock = float(prod.current_stock) + float(item.quantity)
            db.add(StockMovement(
                tenant_id=tenant.id,
                branch_id=user.branch_id,
                product_id=prod.id,
                user_id=user.id,
                change_qty=float(item.quantity),
                unit_cost=float(item.unit_cost),
                reason="return",
                notes=f"Voided sale {sale.id[:8]}: {payload.reason}",
            ))

    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="sale.voided",
        entity_type="sale", entity_id=sale.id,
        details={"reason": payload.reason, "amount": float(sale.total_amount)}
    ))
    db.commit()
    return {"id": sale.id, "status": "voided"}


@router.get("/history-csv-template")
def download_sales_history_template():
    csv_body = (
        "date,item,quantity,revenue,cost,orders,payment_method,notes\n"
        "2026-12-01,Sunflower Cooking Oil 1L,10,2850,2400,6,cash,Paper notebook total\n"
        "2026-12-02,,1,5200,4100,18,telebirr,Full day summary (no item)\n"
    )
    return Response(
        content=csv_body,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="shoppulse_past_sales_template.csv"'},
    )


class PastSaleEntry(BaseModel):
    sale_date: date
    revenue: float = Field(..., ge=0)
    cost: Optional[float] = Field(None, ge=0)
    profit: Optional[float] = None
    orders: int = Field(1, ge=1, le=5000)
    payment_method: str = "cash"
    product_id: Optional[str] = None
    product_name: Optional[str] = None
    quantity: float = Field(1.0, gt=0)
    notes: str = ""


class PastSalesImportRequest(BaseModel):
    entries: List[PastSaleEntry] = Field(..., min_length=1, max_length=500)
    branch_id: Optional[str] = None


@router.post("/import-history", status_code=status.HTTP_201_CREATED)
def import_past_sales(
    payload: PastSalesImportRequest,
    user: User = Depends(require_permission("sales.create")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    target_branch_id = payload.branch_id or user.branch_id
    if not target_branch_id:
        mb = db.query(Branch).filter(Branch.tenant_id == tenant.id).first()
        target_branch_id = mb.id if mb else None

    products = db.query(Product).filter(Product.tenant_id == tenant.id).all()
    prod_by_id = {p.id: p for p in products}
    prod_by_name = {p.name.strip().lower(): p for p in products}

    total_rev = 0.0
    imported = 0
    for entry in payload.entries:
        rev = round(float(entry.revenue), 2)
        if entry.cost is not None:
            cost = round(float(entry.cost), 2)
        elif entry.profit is not None:
            cost = round(max(0.0, rev - float(entry.profit)), 2)
        else:
            cost = round(rev * 0.8, 2)

        pm = entry.payment_method if entry.payment_method in ("cash", "telebirr", "mobile_money", "bank", "credit") else "cash"
        sale_id = str(uuid.uuid4())
        sale = Sale(
            id=sale_id,
            tenant_id=tenant.id,
            branch_id=target_branch_id,
            cashier_id=user.id,
            total_amount=rev,
            total_cost=cost,
            payment_method=pm,
            status="completed",
            sold_at=datetime.combine(entry.sale_date, time(12, 0)),
        )
        db.add(sale)

        matched_prod = None
        if entry.product_id and entry.product_id in prod_by_id:
            matched_prod = prod_by_id[entry.product_id]
        elif entry.product_name and entry.product_name.strip().lower() in prod_by_name:
            matched_prod = prod_by_name[entry.product_name.strip().lower()]

        if matched_prod:
            qty = float(entry.quantity or 1.0)
            db.add(SaleItem(
                tenant_id=tenant.id,
                sale_id=sale_id,
                product_id=matched_prod.id,
                product_name=matched_prod.name,
                quantity=qty,
                unit_price=round(rev / qty, 2),
                unit_cost=round(cost / qty, 2),
            ))

        summary = db.query(DailySalesSummary).filter(
            DailySalesSummary.tenant_id == tenant.id,
            DailySalesSummary.summary_date == entry.sale_date,
        ).first()
        if summary:
            summary.revenue = round(float(summary.revenue or 0) + rev, 2)
            summary.gross_profit = round(float(summary.gross_profit or 0) + (rev - cost), 2)
            summary.order_count = int(summary.order_count or 0) + int(entry.orders)
        else:
            db.add(DailySalesSummary(
                tenant_id=tenant.id,
                summary_date=entry.sale_date,
                revenue=rev,
                gross_profit=round(rev - cost, 2),
                order_count=int(entry.orders),
            ))
        total_rev += rev
        imported += 1

    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="sales.history_imported",
        entity_type="sale",
        entity_id=tenant.id,
        details={"entries": imported, "total_revenue": round(total_rev, 2)},
    ))
    db.commit()
    return {"imported_count": imported, "total_revenue": round(total_rev, 2)}
