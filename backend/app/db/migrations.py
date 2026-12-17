from sqlalchemy import inspect, text
from sqlalchemy.orm import Session
from app.db.session import engine, SessionLocal
from app.db.models import User, Branch, ShopMember, Product, BranchStock
from app.core.templates import _make_item_svg


DEFAULT_PERMISSIONS = {
    "owner": {
        "can_give_discounts": True,
        "can_void_sales": True,
        "can_edit_prices": True,
        "can_see_profit": True,
        "can_view_reports": True,
        "can_adjust_stock": True,
    },
    "manager": {
        "can_give_discounts": True,
        "can_void_sales": True,
        "can_edit_prices": True,
        "can_see_profit": True,
        "can_view_reports": True,
        "can_adjust_stock": True,
    },
    "store_keeper": {
        "can_give_discounts": False,
        "can_void_sales": False,
        "can_edit_prices": True,
        "can_see_profit": False,
        "can_view_reports": False,
        "can_adjust_stock": True,
    },
    "cashier": {
        "can_give_discounts": False,
        "can_void_sales": False,
        "can_edit_prices": False,
        "can_see_profit": False,
        "can_view_reports": False,
        "can_adjust_stock": False,
    },
}


def run_safe_migrations():
    """Add new columns non-destructively and migrate existing users into shop_members."""
    insp = inspect(engine)

    with engine.begin() as conn:
        if "tenants" in insp.get_table_names():
            cols = {c["name"] for c in insp.get_columns("tenants")}
            if "allow_managers_promote_to_manager" not in cols:
                conn.execute(text("ALTER TABLE tenants ADD COLUMN allow_managers_promote_to_manager BOOLEAN DEFAULT FALSE"))
            if "next_billing_date" not in cols:
                conn.execute(text("ALTER TABLE tenants ADD COLUMN next_billing_date TIMESTAMP"))
            if "last_paid_at" not in cols:
                conn.execute(text("ALTER TABLE tenants ADD COLUMN last_paid_at TIMESTAMP"))
            if "require_2fa_for_managers" not in cols:
                conn.execute(text("ALTER TABLE tenants ADD COLUMN require_2fa_for_managers BOOLEAN DEFAULT FALSE"))
            if "cashier_idle_timeout_minutes" not in cols:
                conn.execute(text("ALTER TABLE tenants ADD COLUMN cashier_idle_timeout_minutes INTEGER DEFAULT 30"))

        if "users" in insp.get_table_names():
            cols = {c["name"] for c in insp.get_columns("users")}
            if "must_change_password" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN must_change_password BOOLEAN DEFAULT FALSE"))
            if "token_version" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 1"))
            if "last_active_at" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN last_active_at TIMESTAMP"))
            if "totp_secret" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN totp_secret TEXT"))
            if "totp_enabled" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN DEFAULT FALSE"))
            if "backup_codes" not in cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN backup_codes TEXT DEFAULT '[]'"))
            if engine.dialect.name == "postgresql":
                conn.execute(text("ALTER TABLE users ALTER COLUMN pin_code TYPE VARCHAR(255)"))

        if "products" in insp.get_table_names():
            cols = {c["name"] for c in insp.get_columns("products")}
            if "archived_at" not in cols:
                conn.execute(text("ALTER TABLE products ADD COLUMN archived_at TIMESTAMP"))
            if "image_url" not in cols:
                conn.execute(text("ALTER TABLE products ADD COLUMN image_url TEXT DEFAULT ''"))

    # Migrate existing users into shop_members if they don't have a membership row yet
    db: Session = SessionLocal()
    try:
        users = db.query(User).all()
        for u in users:
            existing = db.query(ShopMember).filter(ShopMember.user_id == u.id).first()
            if not existing:
                shop_id = u.branch_id
                if not shop_id:
                    branch = db.query(Branch).filter(Branch.tenant_id == u.tenant_id).first()
                    if branch:
                        shop_id = branch.id
                if shop_id:
                    db.add(
                        ShopMember(
                            tenant_id=u.tenant_id,
                            user_id=u.id,
                            shop_id=shop_id,
                            role=u.role,
                            status="active" if u.is_active else "suspended",
                            custom_permissions=DEFAULT_PERMISSIONS.get(u.role, DEFAULT_PERMISSIONS["cashier"]),
                        )
                    )
        # Migrate existing product stock into branch_stocks for each tenant's main branch
        products = db.query(Product).all()
        for p in products:
            if not p.image_url:
                p.image_url = _make_item_svg(p.name, p.category or "")
            has_bs = db.query(BranchStock.id).filter(BranchStock.product_id == p.id).first()
            if not has_bs:
                main_branch = (
                    db.query(Branch)
                    .filter(Branch.tenant_id == p.tenant_id)
                    .order_by(Branch.is_main.desc(), Branch.created_at.asc())
                    .first()
                )
                if main_branch:
                    db.add(BranchStock(
                        tenant_id=p.tenant_id,
                        branch_id=main_branch.id,
                        product_id=p.id,
                        current_stock=float(p.current_stock or 0),
                        reorder_level=float(p.reorder_level or 5),
                    ))
        db.commit()
    finally:
        db.close()
