from datetime import datetime, timedelta
from typing import Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.db.models import (
    User, ShopMember, CustomRole, TemporaryPermission, ApprovalRequest, Tenant, AuditLog
)
from app.core.security import (
    get_current_user, get_current_tenant, require_roles,
    require_active_subscription, verify_sensitive_auth, verify_password, create_access_token
)
from app.core.permissions import (
    PERMISSIONS_CATALOG, ROLE_PERMISSIONS, resolve_user_permissions,
    require_permission, log_security_event
)

router = APIRouter(prefix="/rbac", tags=["RBAC, Approvals & Step-Up"])


@router.get("/catalog")
def get_permissions_catalog(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {
        "catalog": PERMISSIONS_CATALOG,
        "role_defaults": ROLE_PERMISSIONS,
        "my_permissions": resolve_user_permissions(db, user),
    }


@router.get("/custom-roles")
def list_custom_roles(
    user: User = Depends(require_permission("team.view")),
    db: Session = Depends(get_db),
):
    roles = db.query(CustomRole).filter(CustomRole.tenant_id == user.tenant_id).all()
    return [
        {"id": r.id, "name": r.name, "description": r.description, "permissions": r.permissions or {}}
        for r in roles
    ]


class CustomRoleCreate(BaseModel):
    name: str = Field(..., min_length=2)
    description: str = ""
    permissions: Dict[str, bool]


@router.post("/custom-roles", status_code=status.HTTP_201_CREATED)
def create_custom_role(
    payload: CustomRoleCreate,
    user: User = Depends(require_permission("team.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    # Delegation rule: user can only grant permissions they themselves hold
    actor_perms = resolve_user_permissions(db, user)
    for k, v in payload.permissions.items():
        if v and not actor_perms.get(k, False):
            raise HTTPException(status_code=403, detail=f"You cannot grant permission '{k}' that you do not hold.")

    cr = CustomRole(
        tenant_id=tenant.id,
        name=payload.name,
        description=payload.description,
        permissions=payload.permissions,
    )
    db.add(cr)
    db.commit()
    db.refresh(cr)
    return {"id": cr.id, "name": cr.name, "description": cr.description, "permissions": cr.permissions}


class TempAccessRequest(BaseModel):
    user_id: str
    shop_id: Optional[str] = None
    permissions: Dict[str, bool]
    days: int = Field(7, ge=1, le=90)
    reason: str = ""


@router.get("/temporary-access")
def list_temporary_access(
    user: User = Depends(require_permission("team.view")),
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    rows = (
        db.query(TemporaryPermission, User.full_name)
        .join(User, User.id == TemporaryPermission.user_id)
        .filter(
            TemporaryPermission.tenant_id == user.tenant_id,
            TemporaryPermission.revoked_at.is_(None),
            TemporaryPermission.expires_at > now,
        )
        .all()
    )
    return [
        {
            "id": tp.id,
            "user_id": tp.user_id,
            "user_name": uname,
            "shop_id": tp.shop_id,
            "permissions": tp.permissions,
            "reason": tp.reason,
            "expires_at": tp.expires_at.isoformat(),
        }
        for tp, uname in rows
    ]


@router.post("/temporary-access", status_code=status.HTTP_201_CREATED)
def grant_temporary_access(
    payload: TempAccessRequest,
    request: Request,
    user: User = Depends(require_permission("team.manage")),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if payload.user_id == user.id:
        raise HTTPException(status_code=403, detail="Users cannot grant themselves temporary permissions.")

    actor_perms = resolve_user_permissions(db, user)
    for k, v in payload.permissions.items():
        if v and not actor_perms.get(k, False):
            raise HTTPException(status_code=403, detail=f"You cannot grant permission '{k}' that you do not hold.")

    tp = TemporaryPermission(
        tenant_id=tenant.id,
        user_id=payload.user_id,
        shop_id=payload.shop_id,
        permissions=payload.permissions,
        granted_by=user.id,
        reason=payload.reason,
        expires_at=datetime.utcnow() + timedelta(days=payload.days),
    )
    db.add(tp)
    db.commit()
    log_security_event(
        db, "team.temp_access_granted",
        f"{user.full_name} granted {payload.days}-day temporary access",
        tenant_id=tenant.id, user_id=user.id, shop_id=payload.shop_id,
        request=request, details={"target_user_id": payload.user_id, "days": payload.days},
    )
    return {"id": tp.id, "expires_at": tp.expires_at.isoformat()}


class ApprovalCreate(BaseModel):
    action_type: str = Field(..., pattern="^(void_sale|discount|price_override)$")
    shop_id: Optional[str] = None
    payload: dict = Field(default_factory=dict)


@router.get("/approvals")
def list_approvals(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        db.query(ApprovalRequest, User.full_name)
        .join(User, User.id == ApprovalRequest.requested_by)
        .filter(ApprovalRequest.tenant_id == user.tenant_id)
    )
    if user.role == "cashier":
        q = q.filter(ApprovalRequest.requested_by == user.id)
    rows = q.order_by(ApprovalRequest.created_at.desc()).limit(30).all()
    return [
        {
            "id": a.id,
            "action_type": a.action_type,
            "shop_id": a.shop_id,
            "payload": a.payload,
            "status": a.status,
            "requested_by_name": uname,
            "created_at": a.created_at.isoformat(),
        }
        for a, uname in rows
    ]


@router.post("/approvals", status_code=status.HTTP_201_CREATED)
def request_approval(
    body: ApprovalCreate,
    user: User = Depends(get_current_user),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    ar = ApprovalRequest(
        tenant_id=tenant.id,
        shop_id=body.shop_id or user.branch_id,
        requested_by=user.id,
        action_type=body.action_type,
        payload=body.payload,
        status="pending",
    )
    db.add(ar)
    db.commit()
    db.refresh(ar)
    return {"id": ar.id, "status": ar.status}


class ApprovalDecision(BaseModel):
    decision: str = Field(..., pattern="^(approved|rejected)$")


@router.post("/approvals/{approval_id}/decide")
def decide_approval(
    approval_id: str,
    body: ApprovalDecision,
    user: User = Depends(require_permission("sales.void")),
    db: Session = Depends(get_db),
):
    ar = db.query(ApprovalRequest).filter(ApprovalRequest.id == approval_id, ApprovalRequest.tenant_id == user.tenant_id).first()
    if not ar:
        raise HTTPException(status_code=404, detail="Approval request not found")
    ar.status = body.decision
    ar.reviewed_by = user.id
    ar.reviewed_at = datetime.utcnow()
    db.commit()
    return {"id": ar.id, "status": ar.status}


class StepUpRequest(BaseModel):
    auth_secret: str


@router.post("/step-up")
def step_up_verify(
    body: StepUpRequest,
    user: User = Depends(get_current_user),
):
    if not verify_sensitive_auth(user, body.auth_secret):
        raise HTTPException(status_code=403, detail="Invalid PIN or password for step-up verification.")
    token = create_access_token({"sub": user.id, "step_up": True}, expires_delta=timedelta(minutes=5))
    return {"step_up_token": token, "expires_in_seconds": 300}


class TransferOwnershipRequest(BaseModel):
    new_owner_user_id: str
    password: str


@router.post("/transfer-ownership")
def transfer_ownership(
    body: TransferOwnershipRequest,
    request: Request,
    user: User = Depends(require_roles(["owner"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=403, detail="Invalid owner password.")
    if body.new_owner_user_id == user.id:
        raise HTTPException(status_code=400, detail="You are already the owner.")

    target = db.query(User).filter(User.id == body.new_owner_user_id, User.tenant_id == tenant.id, User.is_active == True).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target user not found.")

    target.role = "owner"
    user.role = "manager"
    db.query(ShopMember).filter(ShopMember.user_id == target.id).update({"role": "owner"})
    db.query(ShopMember).filter(ShopMember.user_id == user.id).update({"role": "manager"})
    db.add(AuditLog(
        tenant_id=tenant.id, user_id=user.id, action="tenant.ownership_transferred",
        entity_type="tenant", entity_id=tenant.id, details={"from": user.id, "to": target.id}
    ))
    db.commit()
    log_security_event(
        db, "tenant.ownership_transferred",
        f"Ownership transferred from {user.full_name} to {target.full_name}",
        tenant_id=tenant.id, user_id=user.id, severity="critical", request=request,
    )
    return {"status": "ownership_transferred", "new_owner_id": target.id}
