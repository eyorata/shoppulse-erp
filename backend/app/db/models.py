import uuid
from datetime import datetime, date
from sqlalchemy import (
    Column, String, Text, Boolean, DateTime, Date, Numeric, Integer, ForeignKey, JSON, UniqueConstraint
)
from sqlalchemy.dialects.postgresql import JSONB
from app.db.session import Base

JSONType = JSON().with_variant(JSONB, "postgresql")


def gen_uuid() -> str:
    return str(uuid.uuid4())


class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String, nullable=False)
    business_type = Column(String, nullable=False, default="grocery")
    currency = Column(String(10), nullable=False, default="ETB")
    plan_tier = Column(String, nullable=False, default="starter")  # starter, growth, business
    subscription_status = Column(String, nullable=False, default="active")  # active, grace_period, suspended
    grace_ends_at = Column(DateTime, nullable=True)
    next_billing_date = Column(DateTime, nullable=True)
    last_paid_at = Column(DateTime, nullable=True)
    allow_managers_promote_to_manager = Column(Boolean, default=False)
    require_2fa_for_managers = Column(Boolean, default=False)
    cashier_idle_timeout_minutes = Column(Integer, default=30)
    created_at = Column(DateTime, default=datetime.utcnow)


class Branch(Base):
    __tablename__ = "branches"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String, nullable=False)
    location = Column(String, default="")
    is_main = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id = Column(String(36), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True)
    email = Column(String, unique=True, nullable=False, index=True)
    full_name = Column(String, nullable=False)
    password_hash = Column(String, nullable=False)
    pin_code = Column(String(255), nullable=True)
    role = Column(String, nullable=False, default="owner")  # owner, manager, cashier
    is_active = Column(Boolean, default=True)
    must_change_password = Column(Boolean, default=False)
    token_version = Column(Integer, default=1)
    last_active_at = Column(DateTime, nullable=True)
    totp_secret = Column(String, nullable=True)
    totp_enabled = Column(Boolean, default=False)
    backup_codes = Column(JSONType, default=list)
    created_at = Column(DateTime, default=datetime.utcnow)


class ShopMember(Base):
    __tablename__ = "shop_members"
    __table_args__ = (UniqueConstraint("user_id", "shop_id", name="uq_user_shop_access"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    shop_id = Column(String(36), ForeignKey("branches.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String, nullable=False, default="cashier")  # owner, manager, cashier
    status = Column(String, nullable=False, default="active")  # active, suspended, removed
    custom_permissions = Column(JSONType, default=dict)
    invited_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Vendor(Base):
    __tablename__ = "vendors"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String, nullable=False)
    phone = Column(String, default="")
    email = Column(String, default="")
    notes = Column(String, default="")
    balance_owed = Column(Numeric(12, 2), default=0.00)
    created_at = Column(DateTime, default=datetime.utcnow)


class Product(Base):
    __tablename__ = "products"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    sku = Column(String, default="")
    barcode = Column(String, default="", index=True)
    name = Column(String, nullable=False)
    category = Column(String, nullable=False)
    base_unit = Column(String, nullable=False, default="piece")
    purchase_unit = Column(String, default="")
    conversion_factor = Column(Numeric(12, 3), default=1)
    cost_price = Column(Numeric(12, 2), nullable=False)
    sell_price = Column(Numeric(12, 2), nullable=False)
    reorder_level = Column(Numeric(12, 3), default=5)
    current_stock = Column(Numeric(12, 3), default=0)
    image_url = Column(Text, default="")
    custom_attributes = Column(JSONType, default=dict)
    is_active = Column(Boolean, default=True)
    archived_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class BranchStock(Base):
    __tablename__ = "branch_stocks"
    __table_args__ = (UniqueConstraint("branch_id", "product_id", name="uq_branch_product_stock"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id = Column(String(36), ForeignKey("branches.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    current_stock = Column(Numeric(12, 3), default=0)
    reorder_level = Column(Numeric(12, 3), default=5)
    updated_at = Column(DateTime, default=datetime.utcnow)


class Customer(Base):
    __tablename__ = "customers"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String, nullable=False)
    phone = Column(String, default="")
    credit_limit = Column(Numeric(12, 2), default=5000.00)
    balance_owed = Column(Numeric(12, 2), default=0.00)
    created_at = Column(DateTime, default=datetime.utcnow)


class Sale(Base):
    __tablename__ = "sales"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id = Column(String(36), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True)
    cashier_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    customer_id = Column(String(36), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True)
    client_tx_id = Column(String, nullable=True, index=True)
    total_amount = Column(Numeric(12, 2), nullable=False)
    total_cost = Column(Numeric(12, 2), nullable=False)
    discount_amount = Column(Numeric(12, 2), default=0.00)
    payment_method = Column(String, nullable=False, default="cash")
    payment_breakdown = Column(JSONType, default=dict)
    status = Column(String, nullable=False, default="completed")
    void_reason = Column(String, nullable=True)
    sold_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class SaleItem(Base):
    __tablename__ = "sale_items"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    sale_id = Column(String(36), ForeignKey("sales.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id"), nullable=False)
    product_name = Column(String, nullable=False)
    quantity = Column(Numeric(12, 3), nullable=False)
    unit_price = Column(Numeric(12, 2), nullable=False)
    unit_cost = Column(Numeric(12, 2), nullable=False)


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id = Column(String(36), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True)
    product_id = Column(String(36), ForeignKey("products.id"), nullable=False, index=True)
    vendor_id = Column(String(36), ForeignKey("vendors.id", ondelete="SET NULL"), nullable=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    change_qty = Column(Numeric(12, 3), nullable=False)
    unit_cost = Column(Numeric(12, 2), default=0.00)
    reason = Column(String, nullable=False)  # sale, purchase, damage, spoilage, return, adjustment, transfer_in, transfer_out
    notes = Column(String, default="")
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class CreditTransaction(Base):
    __tablename__ = "credit_transactions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    customer_id = Column(String(36), ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    sale_id = Column(String(36), ForeignKey("sales.id", ondelete="SET NULL"), nullable=True)
    amount = Column(Numeric(12, 2), nullable=False)
    tx_type = Column(String, nullable=False)  # charge, payment
    payment_method = Column(String, default="cash")
    notes = Column(String, default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class ShiftClose(Base):
    __tablename__ = "shift_closes"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id = Column(String(36), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True)
    cashier_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    expected_cash = Column(Numeric(12, 2), nullable=False)
    actual_cash = Column(Numeric(12, 2), nullable=False)
    variance = Column(Numeric(12, 2), nullable=False)
    total_sales = Column(Numeric(12, 2), nullable=False)
    notes = Column(String, default="")
    closed_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class DailySalesSummary(Base):
    __tablename__ = "daily_sales_summary"
    __table_args__ = (UniqueConstraint("tenant_id", "summary_date", name="uq_tenant_summary_date"),)

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    summary_date = Column(Date, nullable=False, index=True)
    revenue = Column(Numeric(12, 2), nullable=False, default=0.00)
    gross_profit = Column(Numeric(12, 2), nullable=False, default=0.00)
    order_count = Column(Integer, nullable=False, default=0)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String, nullable=False)
    entity_type = Column(String, nullable=False)
    entity_id = Column(String, default="")
    details = Column(JSONType, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)


class PlatformPayment(Base):
    __tablename__ = "platform_payments"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    amount = Column(Numeric(12, 2), nullable=False)
    currency = Column(String(10), nullable=False, default="ETB")
    payment_method = Column(String, nullable=False, default="telebirr")
    reference = Column(String, default="")
    period_days = Column(Integer, nullable=False, default=30)
    notes = Column(String, default="")
    recorded_by = Column(String, default="admin")
    created_at = Column(DateTime, default=datetime.utcnow)


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    family_id = Column(String(36), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    device_name = Column(String, default="Unknown Device")
    user_agent = Column(String, default="")
    ip_address = Column(String, default="")
    is_remembered = Column(Boolean, default=True)
    is_trusted = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_used_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=False)
    revoked_at = Column(DateTime, nullable=True)


class LoginAttempt(Base):
    __tablename__ = "login_attempts"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    key = Column(String, unique=True, nullable=False, index=True)  # e.g. "acct:email" or "ip:1.2.3.4"
    failed_count = Column(Integer, default=0)
    locked_until = Column(DateTime, nullable=True)
    last_failed_at = Column(DateTime, default=datetime.utcnow)


class OtpCode(Base):
    __tablename__ = "otp_codes"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    target = Column(String, nullable=False)
    code_hash = Column(String(128), nullable=False)
    purpose = Column(String, nullable=False, default="password_reset")
    attempts = Column(Integer, default=0)
    max_attempts = Column(Integer, default=5)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class InviteToken(Base):
    __tablename__ = "invite_tokens"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    email_or_phone = Column(String, nullable=False)
    full_name = Column(String, nullable=False)
    shop_ids = Column(JSONType, default=list)
    role = Column(String, nullable=False, default="cashier")
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    invited_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class CustomRole(Base):
    __tablename__ = "custom_roles"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String, nullable=False)
    description = Column(String, default="")
    permissions = Column(JSONType, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)


class TemporaryPermission(Base):
    __tablename__ = "temporary_permissions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    shop_id = Column(String(36), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True)
    permissions = Column(JSONType, default=dict)
    granted_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reason = Column(String, default="")
    expires_at = Column(DateTime, nullable=False)
    revoked_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ApprovalRequest(Base):
    __tablename__ = "approval_requests"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    shop_id = Column(String(36), ForeignKey("branches.id", ondelete="CASCADE"), nullable=True)
    requested_by = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    action_type = Column(String, nullable=False)  # 'void_sale', 'discount', 'price_override'
    payload = Column(JSONType, default=dict)
    status = Column(String, nullable=False, default="pending")  # pending, approved, rejected
    reviewed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class PosDevice(Base):
    __tablename__ = "pos_devices"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    shop_id = Column(String(36), ForeignKey("branches.id", ondelete="CASCADE"), nullable=False)
    device_name = Column(String, nullable=False)
    device_secret_hash = Column(String(128), nullable=False)
    registered_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_active = Column(Boolean, default=True)
    last_used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class SecurityEvent(Base):
    __tablename__ = "security_events"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    tenant_id = Column(String(36), nullable=True, index=True)
    user_id = Column(String(36), nullable=True, index=True)
    shop_id = Column(String(36), nullable=True)
    event_type = Column(String, nullable=False, index=True)
    severity = Column(String, nullable=False, default="info")  # info, warning, critical
    description = Column(String, nullable=False)
    ip_address = Column(String, default="")
    user_agent = Column(String, default="")
    details = Column(JSONType, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
