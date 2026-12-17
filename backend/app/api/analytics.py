import csv
import io
from datetime import date, datetime, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.db.session import get_db
from app.db.models import (
    DailySalesSummary, Product, Branch, BranchStock, Sale, SaleItem, ShiftClose, Customer, Vendor, User
)
from app.core.security import get_current_user, require_roles
from app.core.permissions import require_permission

router = APIRouter(prefix="/analytics", tags=["Analytics & Problem Detection"])


def _pct_change(current: float, previous: float) -> float:
    if previous == 0:
        return 100.0 if current > 0 else 0.0
    return round(((current - previous) / previous) * 100, 1)


def _fetch_range_summary(db: Session, tenant_id: str, start_d: date, end_d: date, branch_id: Optional[str] = None):
    if branch_id and branch_id != "all":
        start_dt = datetime.combine(start_d, datetime.min.time())
        end_dt = datetime.combine(end_d + timedelta(days=1), datetime.min.time())
        sales = (
            db.query(Sale)
            .filter(
                Sale.tenant_id == tenant_id,
                Sale.branch_id == branch_id,
                Sale.status == "completed",
                Sale.sold_at >= start_dt,
                Sale.sold_at < end_dt,
            )
            .all()
        )
        by_date: dict = {}
        total_rev = 0.0
        total_profit = 0.0
        for s in sales:
            d = s.sold_at.date()
            rev = float(s.total_amount or 0)
            prof = rev - float(s.total_cost or 0)
            total_rev += rev
            total_profit += prof
            if d not in by_date:
                by_date[d] = type("Row", (), {"revenue": 0.0, "gross_profit": 0.0, "order_count": 0})()
            by_date[d].revenue += rev
            by_date[d].gross_profit += prof
            by_date[d].order_count += 1
        return by_date, round(total_rev, 2), round(total_profit, 2), len(sales)

    rows = (
        db.query(DailySalesSummary)
        .filter(
            DailySalesSummary.tenant_id == tenant_id,
            DailySalesSummary.summary_date >= start_d,
            DailySalesSummary.summary_date <= end_d,
        )
        .order_by(DailySalesSummary.summary_date.asc())
        .all()
    )
    by_date = {r.summary_date: r for r in rows}
    total_rev = sum(float(r.revenue) for r in rows)
    total_profit = sum(float(r.gross_profit) for r in rows)
    total_orders = sum(int(r.order_count) for r in rows)
    return by_date, round(total_rev, 2), round(total_profit, 2), total_orders


@router.get("/compare")
def compare_periods(
    period: str = Query("daily", pattern="^(daily|weekly|monthly|yearly|custom)$"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    compare_start: Optional[date] = None,
    compare_end: Optional[date] = None,
    branch_id: Optional[str] = Query(None),
    user: User = Depends(require_permission("reports.view")),
    db: Session = Depends(get_db),
):
    today = date.today()

    if period == "daily":
        cur_end = today
        cur_start = today
        prev_end = today - timedelta(days=1)
        prev_start = prev_end
    elif period == "weekly":
        cur_end = today
        cur_start = today - timedelta(days=6)
        prev_end = cur_start - timedelta(days=1)
        prev_start = prev_end - timedelta(days=6)
    elif period == "monthly":
        cur_end = today
        cur_start = today - timedelta(days=29)
        prev_end = cur_start - timedelta(days=1)
        prev_start = prev_end - timedelta(days=29)
    elif period == "yearly":
        cur_end = today
        cur_start = date(today.year, 1, 1)
        prev_start = date(today.year - 1, 1, 1)
        prev_end = date(today.year - 1, 12, 31)
    else:  # custom
        cur_end = end_date or today
        cur_start = start_date or (cur_end - timedelta(days=6))
        span = (cur_end - cur_start).days
        prev_end = compare_end or (cur_start - timedelta(days=1))
        prev_start = compare_start or (prev_end - timedelta(days=span))

    eff_branch = branch_id if branch_id else (user.branch_id if user.role != "owner" else "all")
    cur_map, cur_rev, cur_profit, cur_orders = _fetch_range_summary(db, user.tenant_id, cur_start, cur_end, eff_branch)
    prev_map, prev_rev, prev_profit, prev_orders = _fetch_range_summary(db, user.tenant_id, prev_start, prev_end, eff_branch)

    series = []
    if period == "yearly":
        # Group by month 1..12
        months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        for m_idx, m_name in enumerate(months, start=1):
            c_rev = sum(float(r.revenue) for d, r in cur_map.items() if d.month == m_idx)
            c_prof = sum(float(r.gross_profit) for d, r in cur_map.items() if d.month == m_idx)
            p_rev = sum(float(r.revenue) for d, r in prev_map.items() if d.month == m_idx)
            p_prof = sum(float(r.gross_profit) for d, r in prev_map.items() if d.month == m_idx)
            series.append({
                "label": m_name,
                "current_revenue": round(c_rev, 2),
                "previous_revenue": round(p_rev, 2),
                "current_profit": round(c_prof, 2),
                "previous_profit": round(p_prof, 2),
            })
    else:
        total_days = (cur_end - cur_start).days + 1
        for i in range(total_days):
            c_d = cur_start + timedelta(days=i)
            p_d = prev_start + timedelta(days=i)
            c_row = cur_map.get(c_d)
            p_row = prev_map.get(p_d)
            series.append({
                "label": c_d.strftime("%b %d"),
                "current_revenue": round(float(c_row.revenue), 2) if c_row else 0.0,
                "previous_revenue": round(float(p_row.revenue), 2) if p_row else 0.0,
                "current_profit": round(float(c_row.gross_profit), 2) if c_row else 0.0,
                "previous_profit": round(float(p_row.gross_profit), 2) if p_row else 0.0,
            })

    cur_margin = round((cur_profit / cur_rev) * 100, 1) if cur_rev > 0 else 0.0
    prev_margin = round((prev_profit / prev_rev) * 100, 1) if prev_rev > 0 else 0.0

    return {
        "period": period,
        "current_range": {"start": cur_start.isoformat(), "end": cur_end.isoformat()},
        "previous_range": {"start": prev_start.isoformat(), "end": prev_end.isoformat()},
        "kpis": {
            "current_revenue": cur_rev,
            "previous_revenue": prev_rev,
            "revenue_change_pct": _pct_change(cur_rev, prev_rev),
            "current_profit": cur_profit,
            "previous_profit": prev_profit,
            "profit_change_pct": _pct_change(cur_profit, prev_profit),
            "current_margin_pct": cur_margin,
            "previous_margin_pct": prev_margin,
            "current_orders": cur_orders,
            "previous_orders": prev_orders,
            "orders_change_pct": _pct_change(cur_orders, prev_orders),
        },
        "series": series,
    }


@router.get("/problems")
def get_problem_detection(user: User = Depends(require_permission("reports.view")), db: Session = Depends(get_db)):
    tid = user.tenant_id
    today = date.today()
    thirty_days_ago = datetime.utcnow() - timedelta(days=30)

    products = db.query(Product).filter(Product.tenant_id == tid, Product.is_active == True).all()

    low_stock = []
    expiring_soon = []
    profit_traps = []

    for p in products:
        stock = float(p.current_stock or 0)
        reorder = float(p.reorder_level or 0)
        cost = float(p.cost_price or 0)
        sell = float(p.sell_price or 0)
        margin_pct = round(((sell - cost) / sell) * 100, 1) if sell > 0 else 0.0

        if stock <= reorder:
            low_stock.append({
                "id": p.id,
                "name": p.name,
                "category": p.category,
                "current_stock": stock,
                "reorder_level": reorder,
                "base_unit": p.base_unit,
            })

        attrs = p.custom_attributes or {}
        exp_str = attrs.get("expiry_date")
        if exp_str:
            try:
                exp_date = date.fromisoformat(str(exp_str)[:10])
                days_left = (exp_date - today).days
                if days_left <= 30:
                    expiring_soon.append({
                        "id": p.id,
                        "name": p.name,
                        "expiry_date": exp_date.isoformat(),
                        "days_left": days_left,
                        "current_stock": stock,
                    })
            except ValueError:
                pass

        if margin_pct < 12.0:
            profit_traps.append({
                "id": p.id,
                "name": p.name,
                "cost_price": cost,
                "sell_price": sell,
                "margin_pct": margin_pct,
            })

    # Sales per product in last 30 days
    sales_agg = (
        db.query(
            SaleItem.product_id,
            SaleItem.product_name,
            func.sum(SaleItem.quantity).label("qty_sold"),
            func.sum((SaleItem.unit_price - SaleItem.unit_cost) * SaleItem.quantity).label("total_profit"),
            func.sum(SaleItem.unit_price * SaleItem.quantity).label("total_rev"),
        )
        .join(Sale, Sale.id == SaleItem.sale_id)
        .filter(
            SaleItem.tenant_id == tid,
            Sale.status == "completed",
            Sale.sold_at >= thirty_days_ago,
        )
        .group_by(SaleItem.product_id, SaleItem.product_name)
        .all()
    )

    sold_product_ids = {row.product_id for row in sales_agg}
    qty_by_product = {row.product_id: float(row.qty_sold or 0) for row in sales_agg}
    dead_stock = []
    dead_stock_value = 0.0
    running_out_soon = []

    for p in products:
        stk = float(p.current_stock or 0)
        if p.id not in sold_product_ids and stk > 0:
            tied_up = round(stk * float(p.cost_price), 2)
            dead_stock_value += tied_up
            dead_stock.append({
                "id": p.id,
                "name": p.name,
                "current_stock": stk,
                "base_unit": p.base_unit,
                "tied_up_capital": tied_up,
            })

        qty_30d = qty_by_product.get(p.id, 0.0)
        if qty_30d > 0 and stk > 0:
            daily_vel = qty_30d / 30.0
            days_left = round(stk / daily_vel, 1)
            if days_left <= 14:
                running_out_soon.append({
                    "id": p.id,
                    "name": p.name,
                    "current_stock": stk,
                    "base_unit": p.base_unit,
                    "daily_velocity": round(daily_vel, 2),
                    "days_left": days_left,
                })

    performers = [
        {
            "product_id": r.product_id,
            "name": r.product_name,
            "qty_sold": round(float(r.qty_sold or 0), 2),
            "total_profit": round(float(r.total_profit or 0), 2),
            "total_revenue": round(float(r.total_rev or 0), 2),
        }
        for r in sales_agg
    ]
    performers_sorted = sorted(performers, key=lambda x: x["total_profit"], reverse=True)

    # Cash variance trend
    shifts = (
        db.query(ShiftClose)
        .filter(ShiftClose.tenant_id == tid)
        .order_by(ShiftClose.closed_at.desc())
        .limit(10)
        .all()
    )
    cash_variance = [
        {
            "date": s.closed_at.strftime("%b %d"),
            "expected": float(s.expected_cash),
            "actual": float(s.actual_cash),
            "variance": float(s.variance),
        }
        for s in reversed(shifts)
    ]

    total_credit_owed = db.query(func.coalesce(func.sum(Customer.balance_owed), 0)).filter(Customer.tenant_id == tid).scalar()
    total_vendor_owed = db.query(func.coalesce(func.sum(Vendor.balance_owed), 0)).filter(Vendor.tenant_id == tid).scalar()

    return {
        "low_stock": low_stock,
        "expiring_soon": sorted(expiring_soon, key=lambda x: x["days_left"]),
        "running_out_soon": sorted(running_out_soon, key=lambda x: x["days_left"])[:8],
        "dead_stock": dead_stock,
        "dead_stock_value": round(dead_stock_value, 2),
        "profit_traps": profit_traps,
        "top_performers": performers_sorted[:5],
        "bottom_performers": list(reversed(performers_sorted[-5:])) if len(performers_sorted) > 5 else [],
        "cash_variance": cash_variance,
        "total_credit_owed": round(float(total_credit_owed or 0), 2),
        "total_vendor_owed": round(float(total_vendor_owed or 0), 2),
    }


@router.get("/overview")
def get_shop_charts_overview(
    days: int = Query(30, ge=1, le=365),
    period: Optional[str] = Query(None, pattern="^(daily|weekly|monthly|yearly|custom)$"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    branch_id: Optional[str] = Query(None),
    user: User = Depends(require_permission("profit.view")),
    db: Session = Depends(get_db),
):
    """Rich shop metrics for dashboard bar & pie charts: categories, payment methods, peak hours, weekdays, branch comparison, and inventory valuation."""
    tid = user.tenant_id
    today = date.today()
    until_dt = None
    if period == "daily":
        since_dt = datetime.combine(today, datetime.min.time())
    elif period == "weekly":
        since_dt = datetime.combine(today - timedelta(days=6), datetime.min.time())
    elif period == "monthly":
        since_dt = datetime.combine(today - timedelta(days=29), datetime.min.time())
    elif period == "yearly":
        since_dt = datetime.combine(date(today.year, 1, 1), datetime.min.time())
    elif period == "custom":
        since_dt = datetime.combine(start_date or (today - timedelta(days=29)), datetime.min.time())
        if end_date:
            until_dt = datetime.combine(end_date + timedelta(days=1), datetime.min.time())
    else:
        since_dt = datetime.utcnow() - timedelta(days=days)
    eff_branch = branch_id if branch_id else (user.branch_id if user.role != "owner" else "all")

    # 1. Inventory Valuation & Stock Health (branch-aware)
    products = db.query(Product).filter(Product.tenant_id == tid, Product.is_active == True).all()
    branch_stock_map = {}
    if eff_branch and eff_branch != "all":
        for bs in db.query(BranchStock).filter(BranchStock.tenant_id == tid, BranchStock.branch_id == eff_branch).all():
            branch_stock_map[bs.product_id] = (float(bs.current_stock or 0), float(bs.reorder_level or 0))

    inv_cost_val = 0.0
    inv_retail_val = 0.0
    total_units = 0.0
    healthy_count = 0
    low_stock_count = 0
    out_of_stock_count = 0

    prod_cat_map = {}
    for p in products:
        if eff_branch and eff_branch != "all":
            stk, reorder = branch_stock_map.get(p.id, (0.0, float(p.reorder_level or 0)))
        else:
            stk = float(p.current_stock or 0)
            reorder = float(p.reorder_level or 0)
        inv_cost_val += stk * float(p.cost_price or 0)
        inv_retail_val += stk * float(p.sell_price or 0)
        total_units += stk
        prod_cat_map[p.id] = p.category
        if stk <= 0:
            out_of_stock_count += 1
        elif stk <= reorder:
            low_stock_count += 1
        else:
            healthy_count += 1

    # 2. Sales in window -> Payment Methods, Day of Week, Peak Hours
    sales_q = db.query(Sale).filter(Sale.tenant_id == tid, Sale.status == "completed", Sale.sold_at >= since_dt)
    if until_dt:
        sales_q = sales_q.filter(Sale.sold_at < until_dt)
    if eff_branch and eff_branch != "all":
        sales_q = sales_q.filter(Sale.branch_id == eff_branch)
    sales = sales_q.all()

    pm_map: dict = {}
    weekday_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    weekday_map = {d: {"day": d, "revenue": 0.0, "orders": 0} for d in weekday_names}
    hour_map = {h: {"hour": f"{h:02d}:00", "revenue": 0.0, "orders": 0} for h in range(7, 22)}

    total_rev_window = 0.0
    for s in sales:
        amt = float(s.total_amount or 0)
        total_rev_window += amt
        pm = s.payment_method or "cash"
        if pm not in pm_map:
            pm_map[pm] = {"method": pm, "revenue": 0.0, "orders": 0}
        pm_map[pm]["revenue"] += amt
        pm_map[pm]["orders"] += 1

        wd = weekday_names[s.sold_at.weekday()]
        weekday_map[wd]["revenue"] += amt
        weekday_map[wd]["orders"] += 1

        hr = s.sold_at.hour
        if hr in hour_map:
            hour_map[hr]["revenue"] += amt
            hour_map[hr]["orders"] += 1

    payment_methods = sorted(
        [
            {
                "method": v["method"],
                "revenue": round(v["revenue"], 2),
                "orders": v["orders"],
                "pct": round((v["revenue"] / total_rev_window) * 100, 1) if total_rev_window > 0 else 0.0,
            }
            for v in pm_map.values()
        ],
        key=lambda x: x["revenue"],
        reverse=True,
    )

    # 3. Category Sales & Profit
    si_q = (
        db.query(SaleItem)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .filter(SaleItem.tenant_id == tid, Sale.status == "completed", Sale.sold_at >= since_dt)
    )
    if until_dt:
        si_q = si_q.filter(Sale.sold_at < until_dt)
    if eff_branch and eff_branch != "all":
        si_q = si_q.filter(Sale.branch_id == eff_branch)
    sale_items = si_q.all()
    cat_map: dict = {}
    for item in sale_items:
        cat = prod_cat_map.get(item.product_id, "Other")
        rev = float(item.unit_price) * float(item.quantity)
        prof = (float(item.unit_price) - float(item.unit_cost)) * float(item.quantity)
        if cat not in cat_map:
            cat_map[cat] = {"category": cat, "revenue": 0.0, "profit": 0.0, "units": 0.0}
        cat_map[cat]["revenue"] += rev
        cat_map[cat]["profit"] += prof
        cat_map[cat]["units"] += float(item.quantity)

    categories = sorted(
        [
            {
                "category": v["category"],
                "revenue": round(v["revenue"], 2),
                "profit": round(v["profit"], 2),
                "units": round(v["units"], 1),
            }
            for v in cat_map.values()
        ],
        key=lambda x: x["revenue"],
        reverse=True,
    )

    # 4. Branch-by-Branch Comparison (for Whole Business view)
    branches = db.query(Branch).filter(Branch.tenant_id == tid).order_by(Branch.created_at.asc()).all()
    all_window_sales = (
        db.query(Sale)
        .filter(Sale.tenant_id == tid, Sale.status == "completed", Sale.sold_at >= since_dt)
        .all()
    )
    branch_agg = {
        b.id: {"branch_id": b.id, "branch_name": b.name, "revenue": 0.0, "profit": 0.0, "orders": 0}
        for b in branches
    }
    for s in all_window_sales:
        if s.branch_id and s.branch_id in branch_agg:
            rev = float(s.total_amount or 0)
            prof = rev - float(s.total_cost or 0)
            branch_agg[s.branch_id]["revenue"] += rev
            branch_agg[s.branch_id]["profit"] += prof
            branch_agg[s.branch_id]["orders"] += 1

    avg_order_value = round(total_rev_window / len(sales), 2) if sales else 0.0

    return {
        "inventory_summary": {
            "total_skus": len(products),
            "total_units": round(total_units, 1),
            "cost_value": round(inv_cost_val, 2),
            "retail_value": round(inv_retail_val, 2),
            "potential_profit": round(inv_retail_val - inv_cost_val, 2),
            "healthy_count": healthy_count,
            "low_stock_count": low_stock_count,
            "out_of_stock_count": out_of_stock_count,
        },
        "avg_order_value": avg_order_value,
        "payment_methods": payment_methods,
        "categories": categories,
        "by_branch": [
            {
                **v,
                "revenue": round(v["revenue"], 2),
                "profit": round(v["profit"], 2),
            }
            for v in branch_agg.values()
        ],
        "by_weekday": [
            {**v, "revenue": round(v["revenue"], 2)} for v in weekday_map.values()
        ],
        "by_hour": [
            {**v, "revenue": round(v["revenue"], 2)} for v in hour_map.values()
        ],
    }


@router.get("/export/sales")
def export_sales_csv(user: User = Depends(require_permission("data.export")), db: Session = Depends(get_db)):
    sales = (
        db.query(Sale)
        .filter(Sale.tenant_id == user.tenant_id)
        .order_by(Sale.sold_at.desc())
        .all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["sold_at", "sale_id", "payment_method", "status", "total_amount", "total_cost", "gross_profit"])
    for s in sales:
        amt = float(s.total_amount or 0)
        cost = float(s.total_cost or 0)
        writer.writerow([s.sold_at.isoformat(), s.id, s.payment_method, s.status, amt, cost, round(amt - cost, 2)])
    return PlainTextResponse(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=shoppulse_sales_export.csv"},
    )


@router.get("/export/inventory")
def export_inventory_csv(user: User = Depends(require_permission("data.export")), db: Session = Depends(get_db)):
    products = (
        db.query(Product)
        .filter(Product.tenant_id == user.tenant_id, Product.is_active == True)
        .order_by(Product.name.asc())
        .all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["sku", "barcode", "name", "category", "base_unit", "cost_price", "sell_price", "current_stock", "reorder_level", "stock_cost_value"])
    for p in products:
        stk = float(p.current_stock or 0)
        cp = float(p.cost_price or 0)
        writer.writerow([p.sku, p.barcode, p.name, p.category, p.base_unit, cp, float(p.sell_price or 0), stk, float(p.reorder_level or 0), round(stk * cp, 2)])
    return PlainTextResponse(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=shoppulse_inventory_export.csv"},
    )
