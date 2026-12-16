from datetime import datetime
from typing import Dict, List, Optional
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db, set_tenant_rls_context
from app.db.models import User, ShopMember, TemporaryPermission, SecurityEvent
from app.core.security import get_current_user

PERMISSIONS_CATALOG: List[Dict[str, str]] = [
    {"key": "sales.view", "group": "Sales & POS", "label": "View sales history"},
    {"key": "sales.create", "group": "Sales & POS", "label": "Ring up sales on POS"},
    {"key": "sales.void", "group": "Sales & POS", "label": "Void completed sales"},
    {"key": "sales.discount", "group": "Sales & POS", "label": "Apply checkout discounts"},
    {"key": "products.view", "group": "Inventory", "label": "View product catalog"},
    {"key": "products.create", "group": "Inventory", "label": "Add new products"},
    {"key": "products.edit", "group": "Inventory", "label": "Edit product details & prices"},
    {"key": "products.archive", "group": "Inventory", "label": "Archive & restore products"},
    {"key": "products.delete", "group": "Inventory", "label": "Permanently delete unused items"},
    {"key": "stock.adjust", "group": "Inventory", "label": "Adjust stock (purchase, damage, count)"},
    {"key": "stock.transfer", "group": "Inventory", "label": "Transfer stock between branches"},
    {"key": "purchases.manage", "group": "Vendors & Credit", "label": "Record supplier purchases"},
    {"key": "vendors.view", "group": "Vendors & Credit", "label": "View vendors & balances"},
    {"key": "vendors.manage", "group": "Vendors & Credit", "label": "Add vendors & record bills/payments"},
    {"key": "credit.view", "group": "Vendors & Credit", "label": "View customer credit (Udhar) ledger"},
    {"key": "credit.manage", "group": "Vendors & Credit", "label": "Add credit & record repayments"},
    {"key": "reports.view", "group": "Analytics", "label": "View sales & stock reports"},
    {"key": "profit.view", "group": "Analytics", "label": "View gross profit & margin reports"},
    {"key": "data.export", "group": "Analytics", "label": "Export sales & inventory CSVs"},
    {"key": "shift.view", "group": "Operations", "label": "View shift close Z-reports"},
    {"key": "shift.close", "group": "Operations", "label": "Close daily cash shift"},
    {"key": "team.view", "group": "Team & Admin", "label": "View team members"},
    {"key": "team.invite", "group": "Team & Admin", "label": "Invite new team members"},
    {"key": "team.manage", "group": "Team & Admin", "label": "Change roles, suspend & manage team"},
    {"key": "billing.manage", "group": "Team & Admin", "label": "Manage subscription plan & billing"},
    {"key": "audit.view", "group": "Team & Admin", "label": "View audit & security activity logs"},
    {"key": "settings.manage", "group": "Team & Admin", "label": "Manage shop & security settings"},
]

ALL_PERM_KEYS = [p["key"] for p in PERMISSIONS_CATALOG]

ROLE_PERMISSIONS: Dict[str, Dict[str, bool]] = {
    "owner": {k: True for k in ALL_PERM_KEYS},
    "manager": {
        **{k: True for k in ALL_PERM_KEYS},
        "billing.manage": False,
    },
    "store_keeper": {
        **{k: False for k in ALL_PERM_KEYS},
        "products.view": True,
        "products.create": True,
        "products.edit": True,
        "products.archive": True,
        "products.delete": True,
        "stock.adjust": True,
        "stock.transfer": True,
        "purchases.manage": True,
        "vendors.view": True,
        "vendors.manage": True,
    },
    "cashier": {
        **{k: False for k in ALL_PERM_KEYS},
        "sales.view": True,
        "sales.create": True,
        "products.view": True,
        "credit.view": True,
        "credit.manage": True,
        "shift.view": True,
        "shift.close": True,
    },
}

# Map legacy 6-toggle keys on ShopMember.custom_permissions to catalog keys
LEGACY_PERM_MAP = {
    "can_give_discounts": "sales.discount",
    "can_void_sales": "sales.void",
    "can_edit_prices": "products.edit",
    "can_see_profit": "profit.view",
    "can_view_reports": "reports.view",
    "can_adjust_stock": "stock.adjust",
}


def log_security_event(
    db: Session,
    event_type: str,
    description: str,
    *,
    tenant_id: Optional[str] = None,
    user_id: Optional[str] = None,
    shop_id: Optional[str] = None,
    severity: str = "info",
    request: Optional[Request] = None,
    details: Optional[dict] = None,
):
    """Append-only security event logger. Never logs secrets, passwords, PINs, OTPs, or tokens."""
    ip = request.client.host if (request and request.client) else ""
    ua = request.headers.get("user-agent", "")[:250] if request else ""
    safe_details = {
        k: v for k, v in (details or {}).items()
        if k.lower() not in {"password", "pin", "pin_code", "otp", "token", "secret", "auth_secret"}
    }
    db.add(SecurityEvent(
        tenant_id=tenant_id,
        user_id=user_id,
        shop_id=shop_id,
        event_type=event_type,
        severity=severity,
        description=description,
        ip_address=ip,
        user_agent=ua,
        details=safe_details,
    ))
    db.commit()


def get_user_allowed_shops(db: Session, user: User) -> List[str]:
    if user.role == "owner":
        return []  # Owner has access to all shops in tenant
    rows = db.query(ShopMember.shop_id).filter(
        ShopMember.tenant_id == user.tenant_id,
        ShopMember.user_id == user.id,
        ShopMember.status == "active",
    ).all()
    ids = [r[0] for r in rows]
    if not ids and user.branch_id:
        ids = [user.branch_id]
    return ids


def resolve_user_permissions(db: Session, user: User, shop_id: Optional[str] = None) -> Dict[str, bool]:
    if user.role == "owner":
        return dict(ROLE_PERMISSIONS["owner"])

    perms = dict(ROLE_PERMISSIONS.get(user.role, ROLE_PERMISSIONS["cashier"]))

    # Apply ShopMember custom_permissions
    q = db.query(ShopMember).filter(
        ShopMember.tenant_id == user.tenant_id,
        ShopMember.user_id == user.id,
        ShopMember.status == "active",
    )
    if shop_id and shop_id != "all":
        q = q.filter(ShopMember.shop_id == shop_id)
    memberships = q.all()

    for m in memberships:
        base = ROLE_PERMISSIONS.get(m.role, {})
        for k, v in base.items():
            if v:
                perms[k] = True
        for k, v in (m.custom_permissions or {}).items():
            mapped = LEGACY_PERM_MAP.get(k, k)
            if mapped in perms:
                perms[mapped] = bool(v)

    # Apply active TemporaryPermissions
    now = datetime.utcnow()
    temp_rows = db.query(TemporaryPermission).filter(
        TemporaryPermission.tenant_id == user.tenant_id,
        TemporaryPermission.user_id == user.id,
        TemporaryPermission.revoked_at.is_(None),
        TemporaryPermission.expires_at > now,
    ).all()
    for tr in temp_rows:
        if shop_id and shop_id != "all" and tr.shop_id and tr.shop_id != shop_id:
            continue
        for k, v in (tr.permissions or {}).items():
            if v and k in perms:
                perms[k] = True

    return perms


def require_permission(perm: str):
    """Central RBAC dependency: enforces permission, scopes shop access, sets RLS context, and logs 403 denials."""
    def _checker(
        request: Request,
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        shop_id = request.query_params.get("branch_id") or request.query_params.get("shop_id")
        if shop_id and shop_id != "all" and user.role != "owner":
            allowed = get_user_allowed_shops(db, user)
            if shop_id not in allowed:
                log_security_event(
                    db, "authz.denied",
                    f"{user.full_name} tried to access unauthorized shop {shop_id}",
                    tenant_id=user.tenant_id, user_id=user.id, shop_id=shop_id,
                    severity="warning", request=request, details={"permission": perm, "path": request.url.path},
                )
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied for this shop.")

        set_tenant_rls_context(db, user.tenant_id)
        perms = resolve_user_permissions(db, user, shop_id=shop_id)
        if not perms.get(perm, False):
            log_security_event(
                db, "authz.denied",
                f"{user.full_name} denied permission '{perm}' on {request.url.path}",
                tenant_id=user.tenant_id, user_id=user.id, shop_id=shop_id or user.branch_id,
                severity="warning", request=request, details={"permission": perm, "path": request.url.path},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {perm}",
            )
        return user
    return _checker
