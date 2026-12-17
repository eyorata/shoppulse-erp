from datetime import datetime
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.db.session import get_db
from app.db.models import Product, Branch, BranchStock, StockMovement, SaleItem, Vendor, AuditLog, User, Tenant
from app.schemas import ProductCreate, ProductUpdate, StockAdjustmentRequest
from app.core.security import get_current_user, get_current_tenant, require_roles, require_active_subscription, verify_sensitive_auth
from app.core.permissions import require_permission
from app.core.plans import get_plan
from app.core.templates import BUSINESS_TEMPLATES

router = APIRouter(prefix="/products", tags=["Products & Stock"])


def _has_history(db: Session, product_id: str) -> bool:
    has_sale = db.query(SaleItem.id).filter(SaleItem.product_id == product_id).first() is not None
    if has_sale:
        return True
    has_mov = db.query(StockMovement.id).filter(StockMovement.product_id == product_id).first() is not None
    return has_mov


def _serialize_product(p: Product, db: Optional[Session] = None, branch_id: Optional[str] = None) -> dict:
    cost = float(p.cost_price)
    sell = float(p.sell_price)
    margin_pct = round(((sell - cost) / sell) * 100, 1) if sell > 0 else 0.0
    has_hist = _has_history(db, p.id) if db else False
    stock_val = float(p.current_stock or 0)
    reorder_val = float(p.reorder_level or 0)
    if db and branch_id and branch_id != "all":
        bs = db.query(BranchStock).filter(BranchStock.branch_id == branch_id, BranchStock.product_id == p.id).first()
        stock_val = float(bs.current_stock) if bs else 0.0
        reorder_val = float(bs.reorder_level) if bs else reorder_val
    return {
        "id": p.id,
        "sku": p.sku,
        "barcode": p.barcode,
        "name": p.name,
        "category": p.category,
        "base_unit": p.base_unit,
        "purchase_unit": p.purchase_unit,
        "conversion_factor": float(p.conversion_factor or 1),
        "cost_price": cost,
        "sell_price": sell,
        "margin_pct": margin_pct,
        "reorder_level": reorder_val,
        "current_stock": stock_val,
        "is_low_stock": stock_val <= reorder_val,
        "image_url": p.image_url or "",
        "custom_attributes": p.custom_attributes or {},
        "is_active": p.is_active,
        "archived_at": p.archived_at.isoformat() if p.archived_at else None,
        "has_history": has_hist,
    }


def _sync_total_stock(db: Session, product: Product):
    db.flush()
    total = db.query(func.coalesce(func.sum(BranchStock.current_stock), 0)).filter(
        BranchStock.product_id == product.id
    ).scalar()
    product.current_stock = float(total or 0)


@router.get("")
def list_products(
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    archived_only: bool = Query(False),
    branch_id: Optional[str] = Query(None),
    user: User = Depends(require_permission("products.view")),
    db: Session = Depends(get_db),
):
    q = db.query(Product).filter(Product.tenant_id == user.tenant_id)
    if archived_only:
        q = q.filter(Product.is_active == False)
    else:
        q = q.filter(Product.is_active == True)

    if category and category != "All":
        q = q.filter(Product.category == category)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (Product.name.ilike(term)) | (Product.sku.ilike(term)) | (Product.barcode.ilike(term))
        )
    products = q.order_by(Product.name.asc()).all()
    eff_branch = branch_id if branch_id else (user.branch_id if user.role != "owner" else "all")
    return [_serialize_product(p, db, eff_branch) for p in products]


@router.get("/meta")
def get_product_meta(
    user: User = Depends(require_permission("products.view")),
    tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db),
):
    existing = db.query(Product).filter(Product.tenant_id == user.tenant_id).all()
    existing_names = {p.name.lower() for p in existing}
    template = BUSINESS_TEMPLATES.get(tenant.business_type, BUSINESS_TEMPLATES["general"])

    cats = sorted(set([p.category for p in existing] + [p["category"] for p in template["products"]] + ["General"]))
    units = sorted(set([p.base_unit for p in existing] + template["units"] + ["kg", "liter", "piece", "pack"]))

    starter_items = [
        {
            **item,
            "already_added": item["name"].lower() in existing_names,
        }
        for item in template["products"]
    ]
    return {"categories": cats, "units": units, "starter_items": starter_items}


@router.get("/check-duplicate")
def check_duplicate(
    name: Optional[str] = Query(None),
    barcode: Optional[str] = Query(None),
    user: User = Depends(require_permission("products.view")),
    db: Session = Depends(get_db),
):
    dup_name = False
    dup_barcode = False
    if name and name.strip():
        dup_name = (
            db.query(Product.id)
            .filter(Product.tenant_id == user.tenant_id, Product.name.ilike(name.strip()))
            .first()
            is not None
        )
    if barcode and barcode.strip():
        dup_barcode = (
            db.query(Product.id)
            .filter(Product.tenant_id == user.tenant_id, Product.barcode == barcode.strip())
            .first()
            is not None
        )
    return {"duplicate_name": dup_name, "duplicate_barcode": dup_barcode}


@router.get("/csv-template")
def download_csv_template():
    csv_content = (
        "name,base_unit,sell_price,current_stock,cost_price,category,barcode,reorder_level\n"
        "Sunflower Oil 1L,liter,285,20,240,Cooking Oils,629100100991,10\n"
        "Wheat Flour 1kg,kg,98,50,82,Grains & Flour,629100100992,20\n"
    )
    return PlainTextResponse(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=shoppulse_items_template.csv"},
    )


class BulkCsvRequest(BaseModel):
    rows: List[Dict[str, Any]]
    dry_run: bool = False


@router.post("/bulk-csv")
def bulk_import_csv(
    payload: BulkCsvRequest,
    user: User = Depends(require_permission("products.create")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    errors: List[Dict[str, Any]] = []
    valid_rows: List[Dict[str, Any]] = []

    for idx, row in enumerate(payload.rows, start=1):
        name = str(row.get("name", "")).strip()
        unit = str(row.get("base_unit", "") or "piece").strip()
        sell_raw = row.get("sell_price")
        stock_raw = row.get("current_stock", 0)
        cost_raw = row.get("cost_price")
        category = str(row.get("category", "") or "General").strip()
        barcode = str(row.get("barcode", "") or "").strip()
        reorder_raw = row.get("reorder_level", 5)

        if not name:
            errors.append({"row": idx, "message": f"Row {idx}: name is missing"})
            continue
        if sell_raw is None or str(sell_raw).strip() == "":
            errors.append({"row": idx, "message": f"Row {idx}: price is missing"})
            continue
        try:
            sell_price = float(sell_raw)
            if sell_price < 0:
                raise ValueError()
        except ValueError:
            errors.append({"row": idx, "message": f"Row {idx}: invalid price '{sell_raw}'"})
            continue

        try:
            current_stock = float(stock_raw if stock_raw not in (None, "") else 0)
        except ValueError:
            errors.append({"row": idx, "message": f"Row {idx}: invalid stock '{stock_raw}'"})
            continue

        try:
            cost_price = float(cost_raw) if cost_raw not in (None, "") else round(sell_price * 0.8, 2)
        except ValueError:
            cost_price = round(sell_price * 0.8, 2)

        try:
            reorder_level = float(reorder_raw if reorder_raw not in (None, "") else 5)
        except ValueError:
            reorder_level = 5.0

        valid_rows.append({
            "row": idx,
            "name": name,
            "base_unit": unit,
            "sell_price": sell_price,
            "cost_price": cost_price,
            "current_stock": current_stock,
            "category": category,
            "barcode": barcode,
            "reorder_level": reorder_level,
        })

    if payload.dry_run:
        return {
            "total_rows": len(payload.rows),
            "valid_count": len(valid_rows),
            "error_count": len(errors),
            "errors": errors,
            "preview": valid_rows[:20],
        }

    plan = get_plan(tenant.plan_tier)
    existing_count = db.query(Product).filter(Product.tenant_id == tenant.id, Product.is_active == True).count()
    if plan["max_products"] is not None and (existing_count + len(valid_rows)) > plan["max_products"]:
        raise HTTPException(
            status_code=403,
            detail=f"Plan limit exceeded: {plan['name']} allows up to {plan['max_products']} products.",
        )

    created_ids = []
    for r in valid_rows:
        p = Product(
            tenant_id=tenant.id,
            name=r["name"],
            category=r["category"],
            base_unit=r["base_unit"],
            cost_price=r["cost_price"],
            sell_price=r["sell_price"],
            current_stock=r["current_stock"],
            reorder_level=r["reorder_level"],
            barcode=r["barcode"],
        )
        db.add(p)
        db.flush()
        created_ids.append(p.id)
        if r["current_stock"] != 0:
            db.add(StockMovement(
                tenant_id=tenant.id,
                branch_id=user.branch_id,
                product_id=p.id,
                user_id=user.id,
                change_qty=r["current_stock"],
                unit_cost=r["cost_price"],
                reason="purchase",
                notes="Bulk CSV import",
            ))

    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="product.bulk_import",
        entity_type="product",
        details={"imported": len(created_ids), "errors": len(errors), "shop_id": user.branch_id},
    ))
    db.commit()
    return {"imported": len(created_ids), "error_count": len(errors), "errors": errors}


class StarterImportRequest(BaseModel):
    names: List[str]


@router.post("/starter-import")
def import_starter_items(
    payload: StarterImportRequest,
    user: User = Depends(require_permission("products.create")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    template = BUSINESS_TEMPLATES.get(tenant.business_type, BUSINESS_TEMPLATES["general"])
    selected = [p for p in template["products"] if p["name"] in payload.names]
    added = 0
    for item in selected:
        exists = db.query(Product.id).filter(Product.tenant_id == tenant.id, Product.name.ilike(item["name"])).first()
        if exists:
            continue
        p = Product(
            tenant_id=tenant.id,
            sku=item.get("sku", ""),
            barcode=item.get("barcode", ""),
            name=item["name"],
            category=item["category"],
            base_unit=item["base_unit"],
            purchase_unit=item.get("purchase_unit", ""),
            conversion_factor=item.get("conversion_factor", 1),
            cost_price=item["cost_price"],
            sell_price=item["sell_price"],
            reorder_level=item.get("reorder_level", 5),
            current_stock=item.get("current_stock", 0),
            image_url=item.get("image_url", ""),
            custom_attributes=item.get("custom_attributes", {}),
        )
        db.add(p)
        db.flush()
        added += 1
        if item.get("current_stock", 0) > 0:
            db.add(StockMovement(
                tenant_id=tenant.id,
                branch_id=user.branch_id,
                product_id=p.id,
                user_id=user.id,
                change_qty=item["current_stock"],
                unit_cost=item["cost_price"],
                reason="purchase",
                notes="Starter template item added",
            ))
    db.commit()
    return {"added": added}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    user: User = Depends(require_permission("products.create")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    plan = get_plan(tenant.plan_tier)
    count = db.query(Product).filter(Product.tenant_id == tenant.id, Product.is_active == True).count()
    if plan["max_products"] is not None and count >= plan["max_products"]:
        raise HTTPException(
            status_code=403,
            detail=f"Plan limit reached: {plan['name']} plan allows up to {plan['max_products']} products.",
        )

    p = Product(
        tenant_id=tenant.id,
        sku=payload.sku,
        barcode=payload.barcode,
        name=payload.name,
        category=payload.category,
        base_unit=payload.base_unit,
        purchase_unit=payload.purchase_unit,
        conversion_factor=payload.conversion_factor,
        cost_price=payload.cost_price,
        sell_price=payload.sell_price,
        reorder_level=payload.reorder_level,
        current_stock=payload.current_stock,
        image_url=payload.image_url,
        custom_attributes=payload.custom_attributes,
    )
    db.add(p)
    db.flush()

    target_branch_id = user.branch_id
    if not target_branch_id:
        mb = db.query(Branch).filter(Branch.tenant_id == tenant.id).first()
        target_branch_id = mb.id if mb else None
    if target_branch_id:
        db.add(BranchStock(
            tenant_id=tenant.id,
            branch_id=target_branch_id,
            product_id=p.id,
            current_stock=payload.current_stock,
            reorder_level=payload.reorder_level,
        ))

    if payload.current_stock != 0:
        db.add(StockMovement(
            tenant_id=tenant.id,
            branch_id=user.branch_id,
            product_id=p.id,
            user_id=user.id,
            change_qty=payload.current_stock,
            unit_cost=payload.cost_price,
            reason="purchase",
            notes="Opening stock on product creation",
        ))
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="product.created",
        entity_type="product", entity_id=p.id,
        details={"name": p.name, "sell_price": payload.sell_price, "shop_id": user.branch_id}
    ))
    db.commit()
    db.refresh(p)
    return _serialize_product(p, db)


@router.patch("/{product_id}")
def update_product(
    product_id: str,
    payload: ProductUpdate,
    user: User = Depends(require_permission("products.edit")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.id == product_id, Product.tenant_id == tenant.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")

    old_price = float(p.sell_price)
    old_cat = p.category
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(p, field, val)

    if payload.sell_price is not None and payload.sell_price != old_price:
        db.add(AuditLog(
            tenant_id=tenant.id, user_id=user.id, action="product.price_updated",
            entity_type="product", entity_id=p.id,
            details={"name": p.name, "before": old_price, "after": payload.sell_price, "shop_id": user.branch_id}
        ))
    if payload.category is not None and payload.category != old_cat:
        db.add(AuditLog(
            tenant_id=tenant.id, user_id=user.id, action="product.category_updated",
            entity_type="product", entity_id=p.id,
            details={"name": p.name, "before": old_cat, "after": payload.category, "shop_id": user.branch_id}
        ))

    db.commit()
    db.refresh(p)
    return _serialize_product(p, db)


@router.post("/{product_id}/archive")
def archive_product(
    product_id: str,
    user: User = Depends(require_permission("products.archive")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.id == product_id, Product.tenant_id == tenant.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    p.is_active = False
    p.archived_at = datetime.utcnow()
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="product.archived",
        entity_type="product", entity_id=p.id,
        details={"name": p.name, "before": True, "after": False, "shop_id": user.branch_id}
    ))
    db.commit()
    return {"id": p.id, "is_active": False, "archived_at": p.archived_at.isoformat()}


@router.post("/{product_id}/restore")
def restore_product(
    product_id: str,
    user: User = Depends(require_permission("products.archive")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.id == product_id, Product.tenant_id == tenant.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    p.is_active = True
    p.archived_at = None
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="product.restored",
        entity_type="product", entity_id=p.id,
        details={"name": p.name, "before": False, "after": True, "shop_id": user.branch_id}
    ))
    db.commit()
    return _serialize_product(p, db)


@router.delete("/{product_id}")
def delete_product(
    product_id: str,
    auth_secret: str = Query(""),
    user: User = Depends(require_permission("products.delete")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.id == product_id, Product.tenant_id == tenant.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")

    if _has_history(db, p.id):
        raise HTTPException(
            status_code=409,
            detail="This item has past sales or stock movements, so it will be archived instead of deleted. You can restore it anytime.",
        )

    if auth_secret and not verify_sensitive_auth(user, auth_secret):
        raise HTTPException(status_code=403, detail="Invalid PIN or password")

    name = p.name
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="product.deleted",
        entity_type="product", entity_id=p.id,
        details={"name": name, "shop_id": user.branch_id}
    ))
    db.delete(p)
    db.commit()
    return {"id": product_id, "deleted": True}


class BulkActionRequest(BaseModel):
    product_ids: List[str]
    action: str  # change_category, change_price, archive, restore, delete
    category: Optional[str] = None
    sell_price: Optional[float] = None


@router.post("/bulk-action")
def bulk_action(
    payload: BulkActionRequest,
    user: User = Depends(require_permission("products.edit")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    items = db.query(Product).filter(Product.tenant_id == tenant.id, Product.id.in_(payload.product_ids)).all()
    affected = 0
    archived_instead = 0
    for p in items:
        if payload.action == "change_category" and payload.category:
            p.category = payload.category
            affected += 1
        elif payload.action == "change_price" and payload.sell_price is not None:
            p.sell_price = payload.sell_price
            affected += 1
        elif payload.action == "archive":
            p.is_active = False
            p.archived_at = datetime.utcnow()
            affected += 1
        elif payload.action == "restore":
            p.is_active = True
            p.archived_at = None
            affected += 1
        elif payload.action == "delete":
            if _has_history(db, p.id):
                p.is_active = False
                p.archived_at = datetime.utcnow()
                archived_instead += 1
            else:
                db.delete(p)
                affected += 1
    db.commit()
    return {"affected": affected, "archived_instead": archived_instead}


@router.post("/stock-adjust")
def adjust_stock(
    payload: StockAdjustmentRequest,
    user: User = Depends(require_permission("stock.adjust")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.id == payload.product_id, Product.tenant_id == tenant.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")

    qty = payload.change_qty
    if payload.reason in ("damage", "spoilage", "transfer_out") and qty > 0:
        qty = -qty

    target_branch_id = payload.branch_id or user.branch_id
    if not target_branch_id:
        mb = db.query(Branch).filter(Branch.tenant_id == tenant.id).first()
        target_branch_id = mb.id if mb else None

    bs = None
    if target_branch_id:
        bs = db.query(BranchStock).filter(
            BranchStock.branch_id == target_branch_id, BranchStock.product_id == p.id
        ).first()
        if not bs:
            bs = BranchStock(
                tenant_id=tenant.id,
                branch_id=target_branch_id,
                product_id=p.id,
                current_stock=0,
                reorder_level=float(p.reorder_level or 5),
            )
            db.add(bs)
            db.flush()

    old_stock = float(bs.current_stock) if bs else float(p.current_stock)
    new_stock = old_stock + qty
    if new_stock < 0:
        raise HTTPException(status_code=400, detail="Insufficient stock for this deduction")

    if bs:
        bs.current_stock = new_stock
        bs.updated_at = datetime.utcnow()
        _sync_total_stock(db, p)
    else:
        p.current_stock = new_stock

    unit_cost = payload.unit_cost if payload.unit_cost is not None else float(p.cost_price)
    if payload.reason == "purchase" and payload.unit_cost is not None:
        p.cost_price = payload.unit_cost

    if payload.reason == "purchase" and payload.vendor_id and qty > 0:
        vendor = db.query(Vendor).filter(Vendor.id == payload.vendor_id, Vendor.tenant_id == tenant.id).first()
        if vendor:
            vendor.balance_owed = float(vendor.balance_owed) + (qty * unit_cost)

    movement = StockMovement(
        tenant_id=tenant.id,
        branch_id=target_branch_id,
        product_id=p.id,
        vendor_id=payload.vendor_id,
        user_id=user.id,
        change_qty=qty,
        unit_cost=unit_cost,
        reason=payload.reason,
        notes=payload.notes,
    )
    db.add(movement)
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action=f"stock.{payload.reason}",
        entity_type="product", entity_id=p.id,
        details={"product_name": p.name, "before": old_stock, "after": new_stock, "notes": payload.notes, "shop_id": target_branch_id}
    ))
    db.commit()
    db.refresh(p)
    return {"product": _serialize_product(p, db, target_branch_id), "movement_id": movement.id}


class StockTransferRequest(BaseModel):
    product_id: str
    from_branch_id: str
    to_branch_id: str
    quantity: float
    notes: str = ""


@router.post("/transfer")
def transfer_stock(
    payload: StockTransferRequest,
    user: User = Depends(require_permission("stock.transfer")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if payload.from_branch_id == payload.to_branch_id:
        raise HTTPException(status_code=400, detail="Source and destination branches must be different")
    if payload.quantity <= 0:
        raise HTTPException(status_code=400, detail="Transfer quantity must be greater than 0")

    p = db.query(Product).filter(Product.id == payload.product_id, Product.tenant_id == tenant.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")

    src = db.query(BranchStock).filter(BranchStock.branch_id == payload.from_branch_id, BranchStock.product_id == p.id).first()
    src_avail = float(src.current_stock) if src else 0.0
    if src_avail < payload.quantity:
        raise HTTPException(status_code=400, detail=f"Insufficient stock in source branch (Available: {src_avail})")

    dst = db.query(BranchStock).filter(BranchStock.branch_id == payload.to_branch_id, BranchStock.product_id == p.id).first()
    if not dst:
        dst = BranchStock(
            tenant_id=tenant.id,
            branch_id=payload.to_branch_id,
            product_id=p.id,
            current_stock=0,
            reorder_level=float(p.reorder_level or 5),
        )
        db.add(dst)
        db.flush()

    src.current_stock = src_avail - payload.quantity
    dst.current_stock = float(dst.current_stock) + payload.quantity
    _sync_total_stock(db, p)

    db.add(StockMovement(
        tenant_id=tenant.id, branch_id=payload.from_branch_id, product_id=p.id, user_id=user.id,
        change_qty=-payload.quantity, unit_cost=float(p.cost_price), reason="transfer_out",
        notes=payload.notes or f"Transfer to branch {payload.to_branch_id[:8]}",
    ))
    db.add(StockMovement(
        tenant_id=tenant.id, branch_id=payload.to_branch_id, product_id=p.id, user_id=user.id,
        change_qty=payload.quantity, unit_cost=float(p.cost_price), reason="transfer_in",
        notes=payload.notes or f"Transfer from branch {payload.from_branch_id[:8]}",
    ))
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="stock.transfer",
        entity_type="product", entity_id=p.id,
        details={"product_name": p.name, "qty": payload.quantity, "from": payload.from_branch_id, "to": payload.to_branch_id},
    ))
    db.commit()
    return {"status": "transferred", "from_stock": float(src.current_stock), "to_stock": float(dst.current_stock)}


@router.get("/movements")
def list_stock_movements(
    limit: int = 50,
    user: User = Depends(require_permission("products.view")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(StockMovement, Product.name)
        .join(Product, Product.id == StockMovement.product_id)
        .filter(StockMovement.tenant_id == user.tenant_id)
        .order_by(StockMovement.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": m.id,
            "product_id": m.product_id,
            "product_name": prod_name,
            "change_qty": float(m.change_qty),
            "unit_cost": float(m.unit_cost or 0),
            "reason": m.reason,
            "notes": m.notes,
            "created_at": m.created_at.isoformat(),
        }
        for m, prod_name in rows
    ]


@router.get("/{product_id}/history")
def get_product_history(
    product_id: str,
    user: User = Depends(require_permission("products.view")),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.id == product_id, Product.tenant_id == user.tenant_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")

    movements = (
        db.query(StockMovement)
        .filter(StockMovement.tenant_id == user.tenant_id, StockMovement.product_id == p.id)
        .order_by(StockMovement.created_at.desc())
        .limit(50)
        .all()
    )
    audits = (
        db.query(AuditLog, User.full_name)
        .outerjoin(User, User.id == AuditLog.user_id)
        .filter(AuditLog.tenant_id == user.tenant_id, AuditLog.entity_id == p.id)
        .order_by(AuditLog.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "product": _serialize_product(p, db),
        "movements": [
            {
                "id": m.id,
                "change_qty": float(m.change_qty),
                "unit_cost": float(m.unit_cost or 0),
                "reason": m.reason,
                "notes": m.notes,
                "created_at": m.created_at.isoformat(),
            }
            for m in movements
        ],
        "edits": [
            {
                "id": a.id,
                "action": a.action,
                "details": a.details or {},
                "user_name": u_name or "System",
                "created_at": a.created_at.isoformat(),
            }
            for a, u_name in audits
        ],
    }
