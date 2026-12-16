-- ShopPulse ERP Multi-Tenant PostgreSQL Schema with Row-Level Security (RLS)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tenants (Shops) & Subscriptions
CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    business_type TEXT NOT NULL DEFAULT 'grocery', -- 'grocery', 'hardware', 'pharmacy', 'clothing', 'general'
    currency TEXT NOT NULL DEFAULT 'ETB',
    plan_tier TEXT NOT NULL DEFAULT 'starter',      -- 'starter', 'growth', 'business'
    subscription_status TEXT NOT NULL DEFAULT 'active', -- 'active', 'grace_period', 'suspended'
    grace_ends_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Branches
CREATE TABLE IF NOT EXISTS branches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    location TEXT DEFAULT '',
    is_main BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Users (Staff)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    pin_code TEXT, -- 4-digit manager/owner PIN for void & discount approvals
    role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'cashier')),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Vendors (Suppliers)
CREATE TABLE IF NOT EXISTS vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    balance_owed NUMERIC(12, 2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Products (Customizable via JSONB)
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sku TEXT DEFAULT '',
    barcode TEXT DEFAULT '',
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    base_unit TEXT NOT NULL DEFAULT 'piece',
    purchase_unit TEXT DEFAULT '',
    conversion_factor NUMERIC(12, 3) DEFAULT 1,
    cost_price NUMERIC(12, 2) NOT NULL,
    sell_price NUMERIC(12, 2) NOT NULL,
    reorder_level NUMERIC(12, 3) DEFAULT 5,
    current_stock NUMERIC(12, 3) DEFAULT 0,
    custom_attributes JSONB DEFAULT '{}',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. Customers (Credit / Udhar / Tab Ledger)
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    credit_limit NUMERIC(12, 2) DEFAULT 5000.00,
    balance_owed NUMERIC(12, 2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Sales & Line Items
CREATE TABLE IF NOT EXISTS sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    cashier_id UUID REFERENCES users(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    client_tx_id TEXT, -- Client-generated UUID for offline sync idempotency
    total_amount NUMERIC(12, 2) NOT NULL,
    total_cost NUMERIC(12, 2) NOT NULL,
    discount_amount NUMERIC(12, 2) DEFAULT 0.00,
    payment_method TEXT NOT NULL, -- 'cash', 'telebirr', 'mobile_money', 'bank', 'credit', 'split'
    payment_breakdown JSONB DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
    void_reason TEXT,
    sold_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sale_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    quantity NUMERIC(12, 3) NOT NULL,
    unit_price NUMERIC(12, 2) NOT NULL,
    unit_cost NUMERIC(12, 2) NOT NULL
);

-- 8. Stock Movements (Append-Only Ledger)
CREATE TABLE IF NOT EXISTS stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    product_id UUID NOT NULL REFERENCES products(id),
    vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    change_qty NUMERIC(12, 3) NOT NULL,
    unit_cost NUMERIC(12, 2) DEFAULT 0.00,
    reason TEXT NOT NULL CHECK (reason IN ('sale', 'purchase', 'damage', 'spoilage', 'return', 'adjustment', 'transfer_in', 'transfer_out')),
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Credit Transactions
CREATE TABLE IF NOT EXISTS credit_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    sale_id UUID REFERENCES sales(id) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL,
    tx_type TEXT NOT NULL CHECK (tx_type IN ('charge', 'payment')),
    payment_method TEXT DEFAULT 'cash',
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 10. Shift Closes (Z-Reports)
CREATE TABLE IF NOT EXISTS shift_closes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    cashier_id UUID REFERENCES users(id) ON DELETE SET NULL,
    expected_cash NUMERIC(12, 2) NOT NULL,
    actual_cash NUMERIC(12, 2) NOT NULL,
    variance NUMERIC(12, 2) NOT NULL,
    total_sales NUMERIC(12, 2) NOT NULL,
    notes TEXT DEFAULT '',
    closed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Daily Sales Summary (Pre-aggregated for fast Weekly/Monthly/Yearly comparisons)
CREATE TABLE IF NOT EXISTS daily_sales_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    summary_date DATE NOT NULL,
    revenue NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    gross_profit NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    order_count INTEGER NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, summary_date)
);

-- 12. Audit Logs (Immutable)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT DEFAULT '',
    details JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes for fast period comparisons & lookups
CREATE INDEX IF NOT EXISTS idx_sales_tenant_date ON sales (tenant_id, sold_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_tenant_product ON stock_movements (tenant_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_summary_tenant_date ON daily_sales_summary (tenant_id, summary_date DESC);
CREATE INDEX IF NOT EXISTS idx_products_tenant_barcode ON products (tenant_id, barcode);

-- Enable Row-Level Security (RLS) on all tenant-scoped tables
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_closes ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_sales_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies (enforced when app sets SET LOCAL app.current_tenant_id = '<uuid>')
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'branches', 'users', 'vendors', 'products', 'customers',
        'sales', 'sale_items', 'stock_movements', 'credit_transactions',
        'shift_closes', 'daily_sales_summary', 'audit_logs'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation ON %I USING (current_setting(''app.current_tenant_id'', true) IS NULL OR current_setting(''app.current_tenant_id'', true) = '''' OR tenant_id = current_setting(''app.current_tenant_id'', true)::uuid)',
            tbl
        );
    END LOOP;
END $$;
