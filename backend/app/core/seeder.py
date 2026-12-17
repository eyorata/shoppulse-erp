import random
import uuid
from datetime import datetime, timedelta, date
from sqlalchemy.orm import Session
from app.core.templates import BUSINESS_TEMPLATES
from app.core.security import hash_password
from app.db.migrations import DEFAULT_PERMISSIONS
from app.db.models import (
    Tenant, Branch, User, ShopMember, Vendor, Product, BranchStock, Customer, Sale, SaleItem,
    StockMovement, CreditTransaction, ShiftClose, DailySalesSummary, AuditLog
)


def populate_template_and_demo(
    db: Session,
    tenant: Tenant,
    owner: User,
    branch: Branch,
    seed_demo: bool = True,
):
    template = BUSINESS_TEMPLATES.get(tenant.business_type, BUSINESS_TEMPLATES["general"])

    # 1. Vendors
    vendors = []
    for v_data in template.get("vendors", []):
        v = Vendor(
            tenant_id=tenant.id,
            name=v_data["name"],
            phone=v_data.get("phone", ""),
            balance_owed=v_data.get("balance_owed", 0.0) if seed_demo else 0.0,
        )
        db.add(v)
        vendors.append(v)
    db.flush()

    # 2. Products
    products = []
    for p_data in template.get("products", []):
        p = Product(
            tenant_id=tenant.id,
            sku=p_data.get("sku", ""),
            barcode=p_data.get("barcode", ""),
            name=p_data["name"],
            category=p_data["category"],
            base_unit=p_data["base_unit"],
            purchase_unit=p_data.get("purchase_unit", ""),
            conversion_factor=p_data.get("conversion_factor", 1),
            cost_price=p_data["cost_price"],
            sell_price=p_data["sell_price"],
            reorder_level=p_data.get("reorder_level", 5),
            current_stock=p_data.get("current_stock", 0),
            image_url=p_data.get("image_url", ""),
            custom_attributes=p_data.get("custom_attributes", {}),
        )
        db.add(p)
        products.append(p)
    db.flush()

    # Initial stock ledger entries & branch_stocks
    for p in products:
        db.add(BranchStock(
            tenant_id=tenant.id,
            branch_id=branch.id,
            product_id=p.id,
            current_stock=float(p.current_stock),
            reorder_level=float(p.reorder_level),
        ))
        if float(p.current_stock) > 0:
            db.add(
                StockMovement(
                    tenant_id=tenant.id,
                    branch_id=branch.id,
                    product_id=p.id,
                    vendor_id=vendors[0].id if vendors else None,
                    user_id=owner.id,
                    change_qty=float(p.current_stock),
                    unit_cost=float(p.cost_price),
                    reason="purchase",
                    notes="Initial template stock",
                    created_at=datetime.utcnow() - timedelta(days=45),
                )
            )

    if not seed_demo:
        db.commit()
        return

    # 3. Demo Staff Cashier
    cashier = User(
        tenant_id=tenant.id,
        branch_id=branch.id,
        email=f"cashier.{tenant.id[:6]}@shoppulse.local",
        full_name="Tigist Bekele (Cashier)",
        password_hash=hash_password("cashier123"),
        role="cashier",
        is_active=True,
    )
    db.add(cashier)
    db.flush()
    db.add(ShopMember(
        tenant_id=tenant.id,
        user_id=cashier.id,
        shop_id=branch.id,
        role="cashier",
        status="active",
        custom_permissions=DEFAULT_PERMISSIONS["cashier"],
        invited_by=owner.id,
    ))

    # 4. Demo Customers (Credit / Udhar Ledger)
    c1 = Customer(tenant_id=tenant.id, name="Abebe Kebede", phone="+251-911-440011", credit_limit=5000.0, balance_owed=680.0)
    c2 = Customer(tenant_id=tenant.id, name="Sara Mohammed", phone="+251-912-440022", credit_limit=8000.0, balance_owed=1250.0)
    c3 = Customer(tenant_id=tenant.id, name="Dawit Tadesse", phone="+251-913-440033", credit_limit=3000.0, balance_owed=0.0)
    db.add_all([c1, c2, c3])
    db.flush()

    db.add(CreditTransaction(tenant_id=tenant.id, customer_id=c1.id, amount=680.0, tx_type="charge", notes="Weekly household groceries on credit"))
    db.add(CreditTransaction(tenant_id=tenant.id, customer_id=c2.id, amount=1250.0, tx_type="charge", notes="Bulk oil & flour on tab"))

    # 5. Seed 45 days of historical sales so Weekly / Monthly / Yearly / Custom comparisons are rich
    # Keep the last product (or tea leaves) as dead stock if > 3 products
    active_products = products[:-1] if len(products) > 3 else products
    rng = random.Random(42)
    today = date.today()
    payment_methods = ["cash", "cash", "cash", "telebirr", "bank", "credit"]

    sales_batch = []
    sale_items_batch = []
    summaries_batch = []

    for day_offset in range(44, -1, -1):
        target_date = today - timedelta(days=day_offset)
        # Slight upward trend + weekend boost
        is_weekend = target_date.weekday() in (4, 5, 6)
        num_orders = rng.randint(5, 9) if is_weekend else rng.randint(3, 6)
        day_rev = 0.0
        day_profit = 0.0

        for order_i in range(num_orders):
            chosen = rng.sample(active_products, k=min(rng.randint(1, 3), len(active_products)))
            sale_total = 0.0
            sale_cost = 0.0
            sale_dt = datetime.combine(target_date, datetime.min.time()) + timedelta(hours=rng.randint(8, 20), minutes=rng.randint(0, 59))
            pm = rng.choice(payment_methods)
            sale_id = str(uuid.uuid4())

            for prod in chosen:
                qty = rng.choice([1, 2, 3])
                u_price = float(prod.sell_price)
                u_cost = float(prod.cost_price)
                sale_total += qty * u_price
                sale_cost += qty * u_cost
                sale_items_batch.append(
                    SaleItem(
                        id=str(uuid.uuid4()),
                        tenant_id=tenant.id,
                        sale_id=sale_id,
                        product_id=prod.id,
                        product_name=prod.name,
                        quantity=qty,
                        unit_price=u_price,
                        unit_cost=u_cost,
                    )
                )

            sales_batch.append(
                Sale(
                    id=sale_id,
                    tenant_id=tenant.id,
                    branch_id=branch.id,
                    cashier_id=cashier.id if order_i % 2 == 0 else owner.id,
                    customer_id=c1.id if pm == "credit" else None,
                    total_amount=round(sale_total, 2),
                    total_cost=round(sale_cost, 2),
                    payment_method=pm,
                    status="completed",
                    sold_at=sale_dt,
                )
            )
            day_rev += sale_total
            day_profit += (sale_total - sale_cost)

        summaries_batch.append(
            DailySalesSummary(
                tenant_id=tenant.id,
                summary_date=target_date,
                revenue=round(day_rev, 2),
                gross_profit=round(day_profit, 2),
                order_count=num_orders,
            )
        )

    db.add_all(sales_batch)
    db.flush()
    db.add_all(sale_items_batch)
    db.add_all(summaries_batch)

    # 6. Seed 7 recent Shift Closes (Z-Reports) to power Cash Variance Trend chart
    for s_offset in range(7, 0, -1):
        s_date = datetime.combine(today - timedelta(days=s_offset), datetime.min.time()) + timedelta(hours=21)
        expected = round(rng.uniform(2500, 6500), 2)
        variance = round(rng.choice([0, 0, -45, -120, 25, -15, 0]), 2)
        actual = round(expected + variance, 2)
        db.add(
            ShiftClose(
                tenant_id=tenant.id,
                branch_id=branch.id,
                cashier_id=cashier.id,
                expected_cash=expected,
                actual_cash=actual,
                variance=variance,
                total_sales=round(expected * 1.25, 2),
                notes="End of day drawer count" if variance == 0 else "Minor drawer variance noted",
                closed_at=s_date,
            )
        )

    # 7. Audit Log
    db.add(
        AuditLog(
            tenant_id=tenant.id,
            user_id=owner.id,
            action="tenant.onboarded",
            entity_type="tenant",
            entity_id=tenant.id,
            details={"business_type": tenant.business_type, "plan_tier": tenant.plan_tier},
        )
    )
    db.commit()
