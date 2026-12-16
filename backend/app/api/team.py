from datetime import datetime, timedelta
from typing import List, Optional, Dict
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.models import User, Branch, ShopMember, UserSession, InviteToken, Tenant, AuditLog
from app.db.migrations import DEFAULT_PERMISSIONS
from app.core.security import (
    get_current_user, get_current_tenant, require_roles,
    require_active_subscription, hash_password, hash_pin, verify_sensitive_auth,
    generate_opaque_token, hash_token, validate_password_policy
)
from app.core.plans import get_plan

router = APIRouter(prefix="/team", tags=["Team & Per-Shop Access Control"])

ROLE_RANK = {"cashier": 1, "store_keeper": 1, "manager": 2, "owner": 3}


def _actor_shop_ids(db: Session, actor: User) -> List[str]:
    if actor.role == "owner":
        return [b.id for b in db.query(Branch.id).filter(Branch.tenant_id == actor.tenant_id).all()]
    rows = db.query(ShopMember.shop_id).filter(
        ShopMember.tenant_id == actor.tenant_id,
        ShopMember.user_id == actor.id,
        ShopMember.status == "active",
        ShopMember.role.in_(["owner", "manager"]),
    ).all()
    ids = [r[0] for r in rows]
    if not ids and actor.branch_id and actor.role == "manager":
        ids = [actor.branch_id]
    return ids


def _assert_can_manage_member(
    db: Session,
    actor: User,
    tenant: Tenant,
    target_member: ShopMember,
    new_role: Optional[str] = None,
):
    if actor.role == "cashier":
        raise HTTPException(status_code=403, detail="Cashiers cannot manage team members.")

    # Rule 1: Manager can only see and manage users of their own assigned shop(s)
    if actor.role != "owner":
        allowed_shops = _actor_shop_ids(db, actor)
        if target_member.shop_id not in allowed_shops:
            raise HTTPException(status_code=403, detail="Access denied: you cannot manage users in another shop.")

    # Rule 6: Users cannot change their own role
    if new_role is not None and target_member.user_id == actor.id:
        raise HTTPException(status_code=403, detail="Users cannot change their own role.")

    # Rule 2: Manager cannot change, suspend, or remove an Owner
    if actor.role != "owner" and target_member.role == "owner":
        raise HTTPException(status_code=403, detail="Managers cannot modify an Owner.")

    # Rule 3: Manager cannot grant a role higher than their own
    if new_role is not None and ROLE_RANK.get(new_role, 0) > ROLE_RANK.get(actor.role, 0):
        raise HTTPException(status_code=403, detail="You cannot grant a role higher than your own.")

    # Rule 4: Only Owner can create or remove Managers unless setting enabled
    if actor.role != "owner" and not tenant.allow_managers_promote_to_manager:
        if new_role == "manager" or (new_role is None and target_member.role == "manager"):
            raise HTTPException(
                status_code=403,
                detail="Only the Owner can create, promote to, or remove Managers.",
            )

    # Rule 5: Last Owner can never be removed, suspended, or demoted
    if target_member.role == "owner" and (new_role != "owner" or new_role is None):
        owner_count = (
            db.query(ShopMember.user_id)
            .filter(
                ShopMember.tenant_id == tenant.id,
                ShopMember.role == "owner",
                ShopMember.status == "active",
            )
            .distinct()
            .count()
        )
        if owner_count <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove or demote the last Owner of the business.")


@router.get("/shops")
def list_shops(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = _actor_shop_ids(db, user) if user.role != "owner" else None
    q = db.query(Branch).filter(Branch.tenant_id == user.tenant_id)
    if allowed is not None:
        q = q.filter(Branch.id.in_(allowed))
    shops = q.order_by(Branch.created_at.asc()).all()
    return [{"id": s.id, "name": s.name, "location": s.location, "is_main": s.is_main} for s in shops]


class CreateShopRequest(BaseModel):
    name: str = Field(..., min_length=2)
    location: str = ""


@router.post("/shops", status_code=status.HTTP_201_CREATED)
def create_shop(
    payload: CreateShopRequest,
    user: User = Depends(require_roles(["owner"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    plan = get_plan(tenant.plan_tier)
    count = db.query(Branch).filter(Branch.tenant_id == tenant.id).count()
    if plan["max_branches"] is not None and count >= plan["max_branches"]:
        raise HTTPException(
            status_code=403,
            detail=f"Plan limit reached: {plan['name']} allows up to {plan['max_branches']} shop(s). Upgrade to add more.",
        )
    b = Branch(tenant_id=tenant.id, name=payload.name, location=payload.location, is_main=False)
    db.add(b)
    db.flush()
    # Owner automatically has access to the new shop
    db.add(ShopMember(
        tenant_id=tenant.id,
        user_id=user.id,
        shop_id=b.id,
        role="owner",
        status="active",
        custom_permissions=DEFAULT_PERMISSIONS["owner"],
    ))
    db.commit()
    return {"id": b.id, "name": b.name, "location": b.location, "is_main": b.is_main}


@router.get("/members")
def list_team_members(
    shop_id: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db),
):
    allowed_shops = _actor_shop_ids(db, user)
    if shop_id and user.role != "owner" and shop_id not in allowed_shops:
        raise HTTPException(status_code=403, detail="Access denied: you cannot view users of another shop.")

    q = (
        db.query(ShopMember, User, Branch)
        .join(User, User.id == ShopMember.user_id)
        .join(Branch, Branch.id == ShopMember.shop_id)
        .filter(ShopMember.tenant_id == tenant.id, ShopMember.status != "removed")
    )
    if user.role != "owner":
        q = q.filter(ShopMember.shop_id.in_(allowed_shops))
    if shop_id:
        q = q.filter(ShopMember.shop_id == shop_id)
    if role and role != "all":
        q = q.filter(ShopMember.role == role)

    rows = q.order_by(ShopMember.created_at.asc()).all()
    plan = get_plan(tenant.plan_tier)
    used_seats = db.query(User).filter(User.tenant_id == tenant.id, User.is_active == True).count()

    return {
        "members": [
            {
                "id": m.id,
                "user_id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "shop_id": b.id,
                "shop_name": b.name,
                "role": m.role,
                "status": m.status,
                "custom_permissions": m.custom_permissions or DEFAULT_PERMISSIONS.get(m.role, {}),
                "last_active_at": u.last_active_at.isoformat() if u.last_active_at else None,
            }
            for m, u, b in rows
        ],
        "seat_usage": {
            "used": used_seats,
            "max": plan["max_users"],
            "plan_name": plan["name"],
        },
        "allow_managers_promote_to_manager": bool(tenant.allow_managers_promote_to_manager),
    }


class InviteUserRequest(BaseModel):
    full_name: str = Field(..., min_length=2)
    email_or_phone: str = Field(..., min_length=3)
    shop_ids: List[str]
    role: str = Field(..., pattern="^(owner|manager|store_keeper|cashier)$")
    use_invite_link: bool = True
    temp_password: Optional[str] = None


@router.post("/invite", status_code=status.HTTP_201_CREATED)
def invite_user(
    payload: InviteUserRequest,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if not payload.shop_ids:
        raise HTTPException(status_code=400, detail="Select at least one shop.")

    # Hard rules for invite
    if user.role != "owner":
        allowed_shops = _actor_shop_ids(db, user)
        for sid in payload.shop_ids:
            if sid not in allowed_shops:
                raise HTTPException(status_code=403, detail="Managers can only invite users to their own assigned shop(s).")
        if ROLE_RANK[payload.role] > ROLE_RANK[user.role]:
            raise HTTPException(status_code=403, detail="You cannot invite a user with a role higher than your own.")
        if payload.role == "manager" and not tenant.allow_managers_promote_to_manager:
            raise HTTPException(status_code=403, detail="Only the Owner can invite Managers.")

    plan = get_plan(tenant.plan_tier)
    used_seats = db.query(User).filter(User.tenant_id == tenant.id, User.is_active == True).count()

    email_val = payload.email_or_phone.strip()
    if "@" not in email_val:
        email_val = f"{email_val.replace(' ', '').replace('+', '')}@phone.shoppulse.local"

    if payload.use_invite_link or not payload.temp_password:
        raw_inv = generate_opaque_token()
        db.add(InviteToken(
            tenant_id=tenant.id,
            email_or_phone=payload.email_or_phone.strip(),
            full_name=payload.full_name,
            shop_ids=payload.shop_ids,
            role=payload.role,
            token_hash=hash_token(raw_inv),
            invited_by=user.id,
            expires_at=datetime.utcnow() + timedelta(hours=48),
        ))
        db.add(AuditLog(
            tenant_id=tenant.id,
            user_id=user.id,
            action="team.invite_link_created",
            entity_type="invite_token",
            details={"email_or_phone": payload.email_or_phone, "role": payload.role, "shop_ids": payload.shop_ids},
        ))
        db.commit()
        return {
            "email": email_val,
            "invite_token": raw_inv,
            "invite_link": f"http://localhost:3000/?invite_token={raw_inv}",
            "expires_in_hours": 48,
        }

    validate_password_policy(payload.temp_password)
    target_user = db.query(User).filter(User.email == email_val).first()
    if not target_user:
        if plan["max_users"] is not None and used_seats >= plan["max_users"]:
            raise HTTPException(
                status_code=403,
                detail=f"You have used {used_seats} of {plan['max_users']} seats. Upgrade to add more.",
            )
        target_user = User(
            tenant_id=tenant.id,
            branch_id=payload.shop_ids[0],
            email=email_val,
            full_name=payload.full_name,
            password_hash=hash_password(payload.temp_password),
            role=payload.role,
            is_active=True,
            must_change_password=True,
            token_version=1,
        )
        db.add(target_user)
        db.flush()

    created_memberships = []
    for sid in payload.shop_ids:
        existing_m = db.query(ShopMember).filter(
            ShopMember.user_id == target_user.id,
            ShopMember.shop_id == sid,
        ).first()
        if existing_m:
            existing_m.role = payload.role
            existing_m.status = "active"
            existing_m.custom_permissions = DEFAULT_PERMISSIONS.get(payload.role, {})
            created_memberships.append(existing_m.id)
        else:
            m = ShopMember(
                tenant_id=tenant.id,
                user_id=target_user.id,
                shop_id=sid,
                role=payload.role,
                status="active",
                custom_permissions=DEFAULT_PERMISSIONS.get(payload.role, {}),
                invited_by=user.id,
            )
            db.add(m)
            db.flush()
            created_memberships.append(m.id)

        db.add(AuditLog(
            tenant_id=tenant.id,
            user_id=user.id,
            action="team.user_invited",
            entity_type="shop_member",
            entity_id=target_user.id,
            details={"email": email_val, "role": payload.role, "shop_id": sid},
        ))

    db.commit()
    return {
        "user_id": target_user.id,
        "email": email_val,
        "temp_password": payload.temp_password,
        "invite_link": f"http://localhost:3000/?invite={target_user.id}&email={email_val}",
    }


class RoleChangeRequest(BaseModel):
    role: str = Field(..., pattern="^(owner|manager|store_keeper|cashier)$")
    auth_secret: str = Field(..., min_length=1)


@router.patch("/members/{member_id}/role")
def change_member_role(
    member_id: str,
    payload: RoleChangeRequest,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if not verify_sensitive_auth(user, payload.auth_secret):
        raise HTTPException(status_code=403, detail="Invalid Manager PIN or password.")

    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")

    _assert_can_manage_member(db, user, tenant, m, new_role=payload.role)

    before_role = m.role
    m.role = payload.role
    m.custom_permissions = DEFAULT_PERMISSIONS.get(payload.role, {})
    target_user = db.query(User).filter(User.id == m.user_id).first()
    if target_user:
        target_user.role = payload.role
        target_user.token_version = (target_user.token_version or 1) + 1
        db.query(UserSession).filter(UserSession.user_id == target_user.id, UserSession.revoked_at.is_(None)).update({"revoked_at": datetime.utcnow()})

    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.role_changed",
        entity_type="shop_member",
        entity_id=m.id,
        details={"target_user_id": m.user_id, "before": before_role, "after": payload.role, "shop_id": m.shop_id},
    ))
    db.commit()
    return {"id": m.id, "role": m.role}


class ShopChangeRequest(BaseModel):
    shop_id: str
    auth_secret: str = Field(..., min_length=1)


@router.patch("/members/{member_id}/shop")
def change_member_shop(
    member_id: str,
    payload: ShopChangeRequest,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if not verify_sensitive_auth(user, payload.auth_secret):
        raise HTTPException(status_code=403, detail="Invalid Manager PIN or password.")

    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")

    _assert_can_manage_member(db, user, tenant, m)
    if user.role != "owner" and payload.shop_id not in _actor_shop_ids(db, user):
        raise HTTPException(status_code=403, detail="Managers cannot move users to a shop they do not manage.")

    before_shop = m.shop_id
    m.shop_id = payload.shop_id
    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.shop_changed",
        entity_type="shop_member",
        entity_id=m.id,
        details={"target_user_id": m.user_id, "before": before_shop, "after": payload.shop_id, "shop_id": payload.shop_id},
    ))
    db.commit()
    return {"id": m.id, "shop_id": m.shop_id}


class PermissionsUpdateRequest(BaseModel):
    custom_permissions: Dict[str, bool]


@router.patch("/members/{member_id}/permissions")
def update_member_permissions(
    member_id: str,
    payload: PermissionsUpdateRequest,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")
    _assert_can_manage_member(db, user, tenant, m)
    before = m.custom_permissions or {}
    m.custom_permissions = payload.custom_permissions
    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.permissions_updated",
        entity_type="shop_member",
        entity_id=m.id,
        details={"before": before, "after": payload.custom_permissions, "shop_id": m.shop_id},
    ))
    db.commit()
    return {"id": m.id, "custom_permissions": m.custom_permissions}


@router.post("/members/{member_id}/suspend")
def suspend_member(
    member_id: str,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")
    if m.user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot suspend yourself.")
    _assert_can_manage_member(db, user, tenant, m)

    before_status = m.status
    m.status = "suspended"
    target_user = db.query(User).filter(User.id == m.user_id).first()
    if target_user:
        # Immediately revoke active JWT sessions and refresh tokens
        target_user.token_version = (target_user.token_version or 1) + 1
        db.query(UserSession).filter(UserSession.user_id == target_user.id, UserSession.revoked_at.is_(None)).update({"revoked_at": datetime.utcnow()})
        # If no active memberships remain, mark user inactive
        other_active = db.query(ShopMember).filter(
            ShopMember.user_id == target_user.id,
            ShopMember.id != m.id,
            ShopMember.status == "active",
        ).count()
        if other_active == 0:
            target_user.is_active = False

    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.user_suspended",
        entity_type="shop_member",
        entity_id=m.id,
        details={"target_user_id": m.user_id, "before": before_status, "after": "suspended", "shop_id": m.shop_id},
    ))
    db.commit()
    return {"id": m.id, "status": "suspended"}


@router.post("/members/{member_id}/activate")
def activate_member(
    member_id: str,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")
    _assert_can_manage_member(db, user, tenant, m)
    m.status = "active"
    target_user = db.query(User).filter(User.id == m.user_id).first()
    if target_user:
        target_user.is_active = True
    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.user_activated",
        entity_type="shop_member",
        entity_id=m.id,
        details={"target_user_id": m.user_id, "shop_id": m.shop_id},
    ))
    db.commit()
    return {"id": m.id, "status": "active"}


class RemoveMemberRequest(BaseModel):
    auth_secret: str = Field(..., min_length=1)


@router.post("/members/{member_id}/remove")
def remove_member(
    member_id: str,
    payload: RemoveMemberRequest,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    if not verify_sensitive_auth(user, payload.auth_secret):
        raise HTTPException(status_code=403, detail="Invalid Manager PIN or password.")

    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")
    if m.user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot remove yourself.")
    _assert_can_manage_member(db, user, tenant, m)

    # Soft-remove membership; never hard-delete User row so historical sales & audit logs stay intact
    m.status = "removed"
    target_user = db.query(User).filter(User.id == m.user_id).first()
    if target_user:
        target_user.token_version = (target_user.token_version or 1) + 1
        db.query(UserSession).filter(UserSession.user_id == target_user.id, UserSession.revoked_at.is_(None)).update({"revoked_at": datetime.utcnow()})
        other_active = db.query(ShopMember).filter(
            ShopMember.user_id == target_user.id,
            ShopMember.id != m.id,
            ShopMember.status == "active",
        ).count()
        if other_active == 0:
            target_user.is_active = False

    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.user_removed",
        entity_type="shop_member",
        entity_id=m.id,
        details={"target_user_id": m.user_id, "shop_id": m.shop_id},
    ))
    db.commit()
    return {"id": m.id, "status": "removed"}


class ResetCredentialsRequest(BaseModel):
    new_password: Optional[str] = None
    new_pin: Optional[str] = None


@router.post("/members/{member_id}/reset-credentials")
def reset_member_credentials(
    member_id: str,
    payload: ResetCredentialsRequest,
    user: User = Depends(require_roles(["owner", "manager"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    m = db.query(ShopMember).filter(ShopMember.id == member_id, ShopMember.tenant_id == tenant.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found.")
    _assert_can_manage_member(db, user, tenant, m)

    target_user = db.query(User).filter(User.id == m.user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.new_password:
        target_user.password_hash = hash_password(payload.new_password)
        target_user.must_change_password = True
        target_user.token_version = (target_user.token_version or 1) + 1
        db.query(UserSession).filter(UserSession.user_id == target_user.id, UserSession.revoked_at.is_(None)).update({"revoked_at": datetime.utcnow()})
    if payload.new_pin is not None:
        target_user.pin_code = hash_pin(payload.new_pin) if payload.new_pin else None

    db.add(AuditLog(
        tenant_id=tenant.id,
        user_id=user.id,
        action="team.credentials_reset",
        entity_type="shop_member",
        entity_id=m.id,
        details={"target_user_id": m.user_id, "shop_id": m.shop_id},
    ))
    db.commit()
    return {"status": "updated"}


class TeamSettingsRequest(BaseModel):
    allow_managers_promote_to_manager: bool


@router.patch("/settings")
def update_team_settings(
    payload: TeamSettingsRequest,
    user: User = Depends(require_roles(["owner"])),
    tenant: Tenant = Depends(require_active_subscription),
    db: Session = Depends(get_db),
):
    tenant.allow_managers_promote_to_manager = payload.allow_managers_promote_to_manager
    db.commit()
    return {"allow_managers_promote_to_manager": bool(tenant.allow_managers_promote_to_manager)}
