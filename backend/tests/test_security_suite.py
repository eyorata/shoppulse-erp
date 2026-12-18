import os
import pytest
from fastapi.testclient import TestClient
from passlib.hash import bcrypt as legacy_bcrypt

os.environ["DATABASE_URL"] = "sqlite:///./test_shoppulse.db"

from app.main import app  # noqa: E402
from app.db.session import Base, engine, SessionLocal  # noqa: E402
from app.db.models import User  # noqa: E402
from app.core.rate_limit import reset_rate_limits  # noqa: E402


@pytest.fixture(autouse=True)
def reset_db():
    reset_rate_limits()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


client = TestClient(app)


def _register_business(email="owner@sec.et"):
    res = client.post("/api/auth/register", json={
        "shop_name": "Shop A",
        "business_type": "grocery",
        "currency": "ETB",
        "plan_tier": "business",
        "owner_name": "Owner",
        "email": email,
        "password": "StrongPassword2026!",
        "pin_code": "1234",
        "seed_demo": True,
    })
    assert res.status_code == 201, res.text
    return res.json()


def test_1_to_3_cross_shop_escalation_and_last_owner():
    reg = _register_business()
    owner_h = {"Authorization": f"Bearer {reg['access_token']}"}
    shops = client.get("/api/team/shops", headers=owner_h).json()
    shop_a = shops[0]
    shop_b = client.post("/api/team/shops", headers=owner_h, json={"name": "Shop B"}).json()

    # Invite Manager A to Shop A via 48h invite link
    inv = client.post("/api/team/invite", headers=owner_h, json={
        "full_name": "Manager A",
        "email_or_phone": "mgra@sec.et",
        "shop_ids": [shop_a["id"]],
        "role": "manager",
        "use_invite_link": True,
    }).json()
    assert "invite_token" in inv

    # Manager A accepts invite & sets own password
    acc = client.post("/api/auth/accept-invite", json={
        "token": inv["invite_token"],
        "password": "MgrPassword2026!",
        "pin_code": "5678",
    })
    assert acc.status_code == 200
    mgr_h = {"Authorization": f"Bearer {acc.json()['access_token']}"}

    # 1. Manager of Shop A tries to read Shop B analytics -> 403
    r1 = client.get(f"/api/analytics/compare?period=weekly&branch_id={shop_b['id']}", headers=mgr_h)
    assert r1.status_code == 403

    # 2. Manager tries to grant themselves billing.manage permission -> 403
    r2 = client.post("/api/rbac/custom-roles", headers=mgr_h, json={
        "name": "SuperMgr",
        "permissions": {"billing.manage": True},
    })
    assert r2.status_code == 403

    # 3. Last owner removal/demotion -> 400
    members = client.get("/api/team/members", headers=owner_h).json()["members"]
    owner_member = next(m for m in members if m["role"] == "owner")
    r3 = client.post(f"/api/team/members/{owner_member['id']}/remove", headers=owner_h, json={"auth_secret": "1234"})
    assert r3.status_code == 400


def test_4_and_5_suspend_revocation_and_refresh_reuse_detection():
    reg = _register_business()
    owner_h = {"Authorization": f"Bearer {reg['access_token']}"}
    shops = client.get("/api/team/shops", headers=owner_h).json()

    # Create cashier with temp password
    client.post("/api/team/invite", headers=owner_h, json={
        "full_name": "Cashier X",
        "email_or_phone": "cx@sec.et",
        "shop_ids": [shops[0]["id"]],
        "role": "cashier",
        "use_invite_link": False,
        "temp_password": "CashierPass2026!",
    })
    cx_login = client.post("/api/auth/login", json={"email": "cx@sec.et", "password": "CashierPass2026!"}).json()
    cx_access = cx_login["access_token"]
    cx_refresh = cx_login["refresh_token"]
    cx_csrf = cx_login["csrf_token"]

    # Rotate refresh token once -> cx_refresh is now OLD/revoked
    rot = client.post("/api/auth/refresh", json={"refresh_token": cx_refresh}, headers={"X-CSRF-Token": cx_csrf})
    assert rot.status_code == 200
    new_refresh = rot.json()["refresh_token"]
    new_csrf = rot.json()["csrf_token"]

    # 5. Reuse OLD rotated refresh token -> revokes whole session family -> new_refresh also fails!
    client.cookies.clear()
    reused = client.post("/api/auth/refresh", json={"refresh_token": cx_refresh})
    assert reused.status_code == 401
    after_reuse = client.post("/api/auth/refresh", json={"refresh_token": new_refresh})
    assert after_reuse.status_code == 401

    # 4. Re-login, then suspend -> both access and refresh stop immediately
    cx_login2 = client.post("/api/auth/login", json={"email": "cx@sec.et", "password": "CashierPass2026!"}).json()
    cx_h2 = {"Authorization": f"Bearer {cx_login2['access_token']}"}
    cx_ref2 = cx_login2["refresh_token"]
    cx_csrf2 = cx_login2["csrf_token"]
    members = client.get("/api/team/members", headers=owner_h).json()["members"]
    cx_m = next(m for m in members if m["email"] == "cx@sec.et")
    client.post(f"/api/team/members/{cx_m['id']}/suspend", headers=owner_h)

    assert client.get("/api/auth/me", headers=cx_h2).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": cx_ref2}, headers={"X-CSRF-Token": cx_csrf2}).status_code == 401


def test_6_lockout_and_generic_error_and_10_bcrypt_upgrade():
    reg = _register_business("legacy@sec.et")

    # 10. Simulate legacy bcrypt hash in DB, log in, verify auto-upgrade to Argon2id
    db = SessionLocal()
    u = db.query(User).filter(User.email == "legacy@sec.et").first()
    u.password_hash = legacy_bcrypt.hash("LegacyPass2026!")
    db.commit()
    db.close()

    ok_login = client.post("/api/auth/login", json={"email": "legacy@sec.et", "password": "LegacyPass2026!"})
    assert ok_login.status_code == 200

    db = SessionLocal()
    u_after = db.query(User).filter(User.email == "legacy@sec.et").first()
    assert u_after.password_hash.startswith("$argon2")
    db.close()

    # 6. Generic error for unknown vs wrong password, and lockout after 5+ failures
    unk = client.post("/api/auth/login", json={"email": "nobody@sec.et", "password": "WrongPassword1!"})
    wrg = client.post("/api/auth/login", json={"email": "legacy@sec.et", "password": "WrongPassword1!"})
    assert unk.status_code == 401 and wrg.status_code == 401
    assert unk.json()["detail"] == wrg.json()["detail"] == "Incorrect phone/email or password"

    for _ in range(4):
        client.post("/api/auth/login", json={"email": "legacy@sec.et", "password": "WrongPassword1!"})
    locked = client.post("/api/auth/login", json={"email": "legacy@sec.et", "password": "WrongPassword1!"})
    assert locked.status_code == 429


def test_7_offline_sync_and_8_cashier_void_403_and_9_endpoint_coverage():
    reg = _register_business()
    owner_h = {"Authorization": f"Bearer {reg['access_token']}"}
    shops = client.get("/api/team/shops", headers=owner_h).json()

    client.post("/api/team/invite", headers=owner_h, json={
        "full_name": "Cashier Y",
        "email_or_phone": "cy@sec.et",
        "shop_ids": [shops[0]["id"]],
        "role": "cashier",
        "use_invite_link": False,
        "temp_password": "CashierPass2026!",
    })
    cy = client.post("/api/auth/login", json={"email": "cy@sec.et", "password": "CashierPass2026!"}).json()
    cy_h = {"Authorization": f"Bearer {cy['access_token']}"}

    # 7. Cashier rings sale (simulating queued offline tx synced after re-login)
    prods = client.get("/api/products", headers=cy_h).json()
    oil = next(p for p in prods if "Oil" in p["name"])
    sale = client.post("/api/sales", headers=cy_h, json={
        "items": [{"product_id": oil["id"], "quantity": 1}],
        "payment_method": "cash",
        "client_tx_id": "offline-sync-999",
    })
    assert sale.status_code == 201
    sale_id = sale.json()["id"]

    # 8. Cashier calls void endpoint directly -> must return 403 and log security event
    void_try = client.post(f"/api/sales/{sale_id}/void", headers=cy_h, json={"reason": "test", "manager_pin": "0000"})
    assert void_try.status_code == 403

    events = client.get("/api/security/events?event_type=authz.denied", headers=owner_h).json()
    assert len(events) >= 1

    # 9. Verify every non-public /api route has dependencies (no unprotected business endpoints)
    public_paths = {
        "/api/health", "/api/templates", "/api/auth/register", "/api/auth/login", "/api/auth/google",
        "/api/auth/refresh", "/api/auth/logout", "/api/auth/forgot-password",
        "/api/auth/reset-password-otp", "/api/auth/accept-invite", "/api/auth/invite/{token}",
        "/api/products/csv-template", "/api/sales/history-csv-template", "/api/subscription/plans", "/api/admin/login",
        "/api/security/pin-login",
    }
    for route in app.routes:
        path = getattr(route, "path", "")
        if path.startswith("/api") and path not in public_paths:
            dependant = getattr(route, "dependant", None)
            assert dependant is not None and len(dependant.dependencies) > 0, f"Unprotected endpoint: {path}"
