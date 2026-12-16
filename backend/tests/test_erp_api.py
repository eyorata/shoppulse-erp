import os
import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test_shoppulse.db"

from app.main import app  # noqa: E402
from app.db.session import Base, engine  # noqa: E402
from app.core.rate_limit import reset_rate_limits  # noqa: E402


@pytest.fixture(autouse=True)
def reset_db():
    reset_rate_limits()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


client = TestClient(app)


def test_full_erp_flow():
    # 1. Templates available
    res = client.get("/api/templates")
    assert res.status_code == 200
    templates = res.json()
    assert any(t["id"] == "grocery" for t in templates)

    # 2. Register grocery shop with ETB and demo seed
    reg = client.post("/api/auth/register", json={
        "shop_name": "Merkato Mini-Market",
        "business_type": "grocery",
        "currency": "ETB",
        "plan_tier": "growth",
        "owner_name": "Dawit Mekonnen",
        "email": "dawit@merkato.et",
        "password": "ShopPulse2026!",
        "pin_code": "4321",
        "seed_demo": True,
    })
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Check products populated from grocery template (oil, wheat, etc.)
    prods = client.get("/api/products", headers=headers).json()
    assert len(prods) >= 10
    oil = next(p for p in prods if "Oil" in p["name"])
    initial_stock = oil["current_stock"]

    # 4. Create a fast POS sale (cash)
    sale_res = client.post("/api/sales", headers=headers, json={
        "items": [{"product_id": oil["id"], "quantity": 2}],
        "payment_method": "cash",
        "client_tx_id": "offline-uuid-001",
    })
    assert sale_res.status_code == 201, sale_res.text
    sale_id = sale_res.json()["id"]

    # Idempotency check
    dup_res = client.post("/api/sales", headers=headers, json={
        "items": [{"product_id": oil["id"], "quantity": 2}],
        "payment_method": "cash",
        "client_tx_id": "offline-uuid-001",
    })
    assert dup_res.json()["status"] == "already_synced"

    # Stock decreased by 2
    prods_after = client.get("/api/products", headers=headers).json()
    oil_after = next(p for p in prods_after if p["id"] == oil["id"])
    assert oil_after["current_stock"] == initial_stock - 2

    # 5. Period comparisons: weekly, monthly, yearly, custom
    for p_mode in ("weekly", "monthly", "yearly", "custom"):
        cmp_res = client.get(f"/api/analytics/compare?period={p_mode}", headers=headers)
        assert cmp_res.status_code == 200
        assert "kpis" in cmp_res.json()
        assert len(cmp_res.json()["series"]) > 0

    # 6. Problem detection alerts & rich charts overview
    prob = client.get("/api/analytics/problems", headers=headers).json()
    assert len(prob["low_stock"]) > 0
    assert len(prob["dead_stock"]) > 0
    assert len(prob["cash_variance"]) > 0
    assert "running_out_soon" in prob

    # Per-item history endpoint
    hist = client.get(f"/api/products/{oil['id']}/history", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()["movements"]) > 0

    ov = client.get("/api/analytics/overview?days=30", headers=headers).json()
    assert ov["inventory_summary"]["total_skus"] >= 10
    assert len(ov["categories"]) > 0
    assert len(ov["payment_methods"]) > 0
    assert len(ov["by_weekday"]) == 7

    # 7. Void sale & restore stock
    void_res = client.post(f"/api/sales/{sale_id}/void", headers=headers, json={
        "reason": "Customer changed mind",
        "manager_pin": "4321",
    })
    assert void_res.status_code == 200
    assert void_res.json()["status"] == "voided"

    # 8. Grace period blocks writes with 402
    gp_res = client.post("/api/subscription/simulate-grace-period", headers=headers)
    assert gp_res.json()["subscription_status"] == "grace_period"

    blocked = client.post("/api/sales", headers=headers, json={
        "items": [{"product_id": oil["id"], "quantity": 1}],
        "payment_method": "cash",
    })
    assert blocked.status_code == 402


def test_items_archive_delete_bulk_and_team_rbac():
    # Register Business plan owner (supports multiple shops)
    reg = client.post("/api/auth/register", json={
        "shop_name": "Bole Shop",
        "business_type": "grocery",
        "currency": "ETB",
        "plan_tier": "business",
        "owner_name": "Owner One",
        "email": "owner@bole.et",
        "password": "ShopPulse2026!",
        "pin_code": "1234",
        "seed_demo": True,
    })
    assert reg.status_code == 201
    owner_token = reg.json()["access_token"]
    owner_h = {"Authorization": f"Bearer {owner_token}"}

    # Create Shop B
    shop_b = client.post("/api/team/shops", headers=owner_h, json={"name": "Piassa Shop", "location": "Piassa"}).json()
    shops = client.get("/api/team/shops", headers=owner_h).json()
    shop_a = shops[0]

    # Case 3: Archive an item with sales history, then restore it
    prods = client.get("/api/products", headers=owner_h).json()
    item_with_hist = next(p for p in prods if p["has_history"])
    del_blocked = client.delete(f"/api/products/{item_with_hist['id']}", headers=owner_h)
    assert del_blocked.status_code == 409

    arch = client.post(f"/api/products/{item_with_hist['id']}/archive", headers=owner_h)
    assert arch.status_code == 200
    archived_list = client.get("/api/products?archived_only=true", headers=owner_h).json()
    assert any(p["id"] == item_with_hist["id"] for p in archived_list)

    rest = client.post(f"/api/products/{item_with_hist['id']}/restore", headers=owner_h)
    assert rest.status_code == 200
    assert rest.json()["is_active"] is True

    # Case 4: Delete an item with no history (0 stock, 0 sales)
    new_item = client.post("/api/products", headers=owner_h, json={
        "name": "Temp Item Zero History",
        "category": "General",
        "base_unit": "piece",
        "cost_price": 10,
        "sell_price": 15,
        "current_stock": 0,
    }).json()
    assert new_item["has_history"] is False
    del_ok = client.delete(f"/api/products/{new_item['id']}?auth_secret=1234", headers=owner_h)
    assert del_ok.status_code == 200
    assert del_ok.json()["deleted"] is True

    # Case 6: Bulk import 100 items including 3 rows with errors
    rows = [{"name": f"Bulk Item {i}", "base_unit": "piece", "sell_price": 50 + i, "current_stock": 10} for i in range(97)]
    rows.append({"name": "", "base_unit": "piece", "sell_price": 20, "current_stock": 5})  # Error 1: missing name
    rows.append({"name": "Missing Price Item", "base_unit": "kg", "sell_price": "", "current_stock": 5})  # Error 2: missing price
    rows.append({"name": "Bad Price Item", "base_unit": "kg", "sell_price": "abc", "current_stock": 5})  # Error 3: invalid price
    bulk_res = client.post("/api/products/bulk-csv", headers=owner_h, json={"rows": rows, "dry_run": False})
    assert bulk_res.status_code == 200
    assert bulk_res.json()["imported"] == 97
    assert bulk_res.json()["error_count"] == 3

    # Invite Manager A to Shop A, Cashier B to Shop B
    mgr_a = client.post("/api/team/invite", headers=owner_h, json={
        "full_name": "Manager A",
        "email_or_phone": "mgra@bole.et",
        "shop_ids": [shop_a["id"]],
        "role": "manager",
        "use_invite_link": False,
        "temp_password": "ShopPulse2026!",
    }).json()
    cashier_b = client.post("/api/team/invite", headers=owner_h, json={
        "full_name": "Cashier B",
        "email_or_phone": "cashierb@bole.et",
        "shop_ids": [shop_b["id"]],
        "role": "cashier",
        "use_invite_link": False,
        "temp_password": "ShopPulse2026!",
    }).json()

    # Login as Manager A
    mgr_login = client.post("/api/auth/login", json={"email": "mgra@bole.et", "password": "ShopPulse2026!"}).json()
    mgr_h = {"Authorization": f"Bearer {mgr_login['access_token']}"}

    # Find Shop B cashier member_id as Owner
    all_members = client.get("/api/team/members", headers=owner_h).json()["members"]
    cashier_b_member = next(m for m in all_members if m["email"] == "cashierb@bole.et")
    mgr_a_member = next(m for m in all_members if m["email"] == "mgra@bole.et")

    # Case 1: Manager of Shop A tries to edit a user of Shop B (must fail 403)
    cross_shop = client.post(f"/api/team/members/{cashier_b_member['id']}/suspend", headers=mgr_h)
    assert cross_shop.status_code == 403

    # Case 2: Manager tries to make themselves Owner (must fail 403)
    self_promote = client.patch(f"/api/team/members/{mgr_a_member['id']}/role", headers=mgr_h, json={
        "role": "owner",
        "auth_secret": "ShopPulse2026!",
    })
    assert self_promote.status_code == 403

    # Case 5: Suspend a cashier who is logged in -> active session ends immediately (401)
    cb_login = client.post("/api/auth/login", json={"email": "cashierb@bole.et", "password": "ShopPulse2026!"}).json()
    cb_h = {"Authorization": f"Bearer {cb_login['access_token']}"}
    assert client.get("/api/auth/me", headers=cb_h).status_code == 200

    susp = client.post(f"/api/team/members/{cashier_b_member['id']}/suspend", headers=owner_h)
    assert susp.status_code == 200
    assert client.get("/api/auth/me", headers=cb_h).status_code == 401


def test_super_admin_portal():
    # Register a shop
    reg = client.post("/api/auth/register", json={
        "shop_name": "Admin Test Shop",
        "business_type": "grocery",
        "currency": "ETB",
        "plan_tier": "growth",
        "owner_name": "Tester",
        "email": "tester@shop.et",
        "password": "ShopPulse2026!",
        "seed_demo": False,
    })
    assert reg.status_code == 201
    tenant_id = reg.json()["tenant"]["id"]

    # Login as Super-Admin
    adm = client.post("/api/admin/login", json={
        "email": "admin@shoppulse.et",
        "password": "admin123456",
    })
    assert adm.status_code == 200
    adm_h = {"Authorization": f"Bearer {adm.json()['access_token']}"}

    ov = client.get("/api/admin/overview", headers=adm_h).json()
    assert ov["total_shops"] >= 1
    assert ov["mrr_etb"] >= 1299

    shops = client.get("/api/admin/shops", headers=adm_h).json()
    assert any(s["id"] == tenant_id for s in shops)

    # Stop / Suspend shop
    stop = client.post(f"/api/admin/shops/{tenant_id}/status", headers=adm_h, json={"status": "suspended"})
    assert stop.status_code == 200
    assert stop.json()["subscription_status"] == "suspended"

    # Mark Paid (+30 days) reactivates shop
    paid = client.post(f"/api/admin/shops/{tenant_id}/mark-paid", headers=adm_h, json={
        "amount": 1299,
        "payment_method": "telebirr",
        "reference": "TXN-9988",
        "period_days": 30,
    })
    assert paid.status_code == 200
    assert paid.json()["subscription_status"] == "active"

    payments = client.get("/api/admin/payments", headers=adm_h).json()
    assert len(payments) >= 1

    # View operational shop details
    det = client.get(f"/api/admin/shops/{tenant_id}", headers=adm_h)
    assert det.status_code == 200
    assert det.json()["shop"]["name"] == "Admin Test Shop"
    assert len(det.json()["branches"]) >= 1
    assert len(det.json()["staff"]) >= 1
    assert len(det.json()["payments"]) >= 1


def test_security_headers_health_rate_limit_and_csv_exports():
    # Health check & security headers
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["db"] == "connected"
    assert h.headers.get("X-Content-Type-Options") == "nosniff"
    assert h.headers.get("X-Frame-Options") == "DENY"

    # Register and test CSV exports
    reg = client.post("/api/auth/register", json={
        "shop_name": "Export Shop",
        "business_type": "grocery",
        "currency": "ETB",
        "plan_tier": "growth",
        "owner_name": "Owner",
        "email": "export@shop.et",
        "password": "ShopPulse2026!",
        "seed_demo": True,
    })
    hdrs = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    s_csv = client.get("/api/analytics/export/sales", headers=hdrs)
    assert s_csv.status_code == 200
    assert "sold_at,sale_id,payment_method" in s_csv.text

    i_csv = client.get("/api/analytics/export/inventory", headers=hdrs)
    assert i_csv.status_code == 200
    assert "sku,barcode,name,category" in i_csv.text

    # Rate limit on admin login (max 8 attempts)
    for _ in range(8):
        client.post("/api/admin/login", json={"email": "admin@shoppulse.et", "password": "wrong"})
    blocked = client.post("/api/admin/login", json={"email": "admin@shoppulse.et", "password": "wrong"})
    assert blocked.status_code == 429

    # Customer Credit & Vendor Charge / Pay
    cust = client.post("/api/customers", headers=hdrs, json={"name": "Abebe", "phone": "0911", "credit_limit": 5000}).json()
    c_chg = client.post(f"/api/customers/{cust['id']}/charge", headers=hdrs, json={"amount": 750, "notes": "Opening tab"})
    assert c_chg.status_code == 200
    assert c_chg.json()["balance_owed"] == 750.0
    c_pay = client.post(f"/api/customers/{cust['id']}/pay", headers=hdrs, json={"amount": 250, "payment_method": "telebirr"})
    assert c_pay.json()["balance_owed"] == 500.0

    vend = client.post("/api/vendors", headers=hdrs, json={"name": "Oil Depot", "phone": "0922"}).json()
    v_chg = client.post(f"/api/vendors/{vend['id']}/charge", headers=hdrs, json={"amount": 1200, "notes": "Invoice #10"})
    assert v_chg.status_code == 200
    assert v_chg.json()["balance_owed"] == 1200.0
    v_pay = client.post(f"/api/vendors/{vend['id']}/pay", headers=hdrs, json={"amount": 400})
    assert v_pay.json()["balance_owed"] == 800.0


def test_multi_branch_stock_transfer_and_store_keeper():
    reg = client.post("/api/auth/register", json={
        "shop_name": "Main Branch",
        "business_type": "grocery",
        "currency": "ETB",
        "plan_tier": "business",
        "owner_name": "Boss",
        "email": "boss@multi.et",
        "password": "ShopPulse2026!",
        "seed_demo": True,
    })
    assert reg.status_code == 201
    owner_h = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    shops = client.get("/api/team/shops", headers=owner_h).json()
    branch_a = shops[0]
    branch_b = client.post("/api/team/shops", headers=owner_h, json={"name": "Piassa Branch", "location": "Piassa"}).json()

    # Get an item in Branch A
    prods_a = client.get(f"/api/products?branch_id={branch_a['id']}", headers=owner_h).json()
    oil = next(p for p in prods_a if "Oil" in p["name"])
    orig_a = oil["current_stock"]

    # Transfer 5 units from Branch A to Branch B
    tf = client.post("/api/products/transfer", headers=owner_h, json={
        "product_id": oil["id"],
        "from_branch_id": branch_a["id"],
        "to_branch_id": branch_b["id"],
        "quantity": 5,
        "notes": "Restock Piassa",
    })
    assert tf.status_code == 200
    assert tf.json()["from_stock"] == orig_a - 5
    assert tf.json()["to_stock"] == 5

    # Whole business total remains orig_a
    prods_all = client.get("/api/products?branch_id=all", headers=owner_h).json()
    oil_all = next(p for p in prods_all if p["id"] == oil["id"])
    assert oil_all["current_stock"] == orig_a

    # Invite Store Keeper
    client.post("/api/team/invite", headers=owner_h, json={
        "full_name": "Store Keeper 1",
        "email_or_phone": "sk@multi.et",
        "shop_ids": [branch_b["id"]],
        "role": "store_keeper",
        "use_invite_link": False,
        "temp_password": "ShopPulse2026!",
    })
    sk_login = client.post("/api/auth/login", json={"email": "sk@multi.et", "password": "ShopPulse2026!"}).json()
    sk_h = {"Authorization": f"Bearer {sk_login['access_token']}"}

    # Store keeper CAN adjust stock in Branch B, CANNOT view owner profit analytics
    adj = client.post("/api/products/stock-adjust", headers=sk_h, json={
        "product_id": oil["id"],
        "change_qty": 10,
        "reason": "purchase",
        "branch_id": branch_b["id"],
        "notes": "Delivery",
    })
    assert adj.status_code == 200
    assert adj.json()["product"]["current_stock"] == 15

    assert client.get("/api/analytics/overview", headers=sk_h).status_code == 403

    # Branch-by-branch comparison for Owner
    ov = client.get("/api/analytics/overview?days=30&branch_id=all", headers=owner_h).json()
    assert len(ov["by_branch"]) == 2
