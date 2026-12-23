"""Export and erase a workspace or an account."""

from datetime import timedelta
from uuid import UUID, uuid4

from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from .db import now, system_tx, tenant_tx
from .errors import Problem
from .governance import audit, halt_outbound
from .models import TENANT_TABLES, Base, DeletionRequest, Membership, User, Workspace

SECRET = {"sealed_password", "token_hash", "address_hash", "lease", "domain_token"}
NOT_CONTENT = {"outbox", "deletion_requests", "abuse_cases"}
WAIT = timedelta(days=7)


def export(db: Session) -> dict:
    """Everything the workspace owns, without credentials."""
    out: dict = {"exported_at": now().isoformat(), "workspace": str(db.info["tenant"]), "tables": {}}
    for name in TENANT_TABLES:
        if name in NOT_CONTENT:
            continue
        t = Base.metadata.tables[name]
        rows = db.execute(select(*[c for c in t.c if c.name not in SECRET]).where(t.c.tenant_id == db.info["tenant"]))
        out["tables"][name] = [dict(r._mapping) for r in rows]
    return jsonable_encoder(out)


def request(db: Session, kind: str, actor: UUID) -> DeletionRequest:
    tenant = db.info["tenant"]
    old = db.scalar(select(DeletionRequest).where(DeletionRequest.kind == kind, DeletionRequest.status == "pending"))
    if old:
        return old
    r = DeletionRequest(id=uuid4(), tenant_id=tenant, kind=kind, due_at=now() + (WAIT if kind == "delete" else timedelta()))
    db.add(r)
    if kind == "delete":
        db.get_one(Workspace, tenant).status = "deleting"
        halt_outbound(db, tenant, "workspace_deleting")
    audit(db, actor, "privacy_" + kind, r.id)
    db.flush()
    return r


def cancel_delete(db: Session, actor: UUID) -> None:
    r = db.scalar(select(DeletionRequest).where(DeletionRequest.kind == "delete", DeletionRequest.status == "pending")
                  .with_for_update())
    if not r:
        raise Problem(409, "wrong_state", "No deletion is waiting.")
    r.status = "cancelled"
    db.get_one(Workspace, db.info["tenant"]).status = "active"
    audit(db, actor, "privacy_delete_cancelled", r.id)


def run_due() -> int:
    with system_tx() as db:
        due = db.execute(select(DeletionRequest.id, DeletionRequest.tenant_id, DeletionRequest.kind).where(
            DeletionRequest.status == "pending", DeletionRequest.due_at <= now())).all()
        # A finished export is a copy of everything, so it does not stay.
        db.execute(text("update deletion_requests set result = null, status = 'expired' "
                        "where kind = 'export' and status = 'done' and done_at < now() - interval '7 days'"))
    for rid, tenant, kind in due:
        if kind == "export":
            with tenant_tx(tenant) as db:
                r = db.scalar(select(DeletionRequest).where(DeletionRequest.id == rid).with_for_update())
                if r.status == "pending":
                    r.result, r.status, r.done_at = export(db), "done", now()
        else:
            erase(tenant, rid)
    return len(due)


def erase(tenant: UUID, rid: UUID) -> None:
    with system_tx() as db:
        r = db.scalar(select(DeletionRequest).where(DeletionRequest.id == rid).with_for_update())
        if r.status != "pending" or r.due_at > now():
            return
        # People who opted out stay protected if the business comes back
        # under a new workspace. Only keyed hashes remain.
        db.execute(text(
            "insert into suppression_list (id, tenant_id, address_hash, reason) "
            "select gen_random_uuid(), null, address_hash, reason from suppression_list where tenant_id = :t "
            "and reason in ('unsubscribe','complaint') on conflict do nothing"), {"t": tenant})
        db.execute(text("delete from suppression_list where tenant_id = :t"), {"t": tenant})
        db.execute(text("delete from workspaces where id = :t"), {"t": tenant})
        db.execute(text("delete from deletion_requests where tenant_id = :t and kind = 'export'"), {"t": tenant})
        r.status, r.done_at = "done", now()
        audit(db, "system", "workspace_erased", rid, tenant=tenant)


def delete_account(user: UUID) -> None:
    with system_tx() as db:
        mine = db.scalars(select(Membership.tenant_id).where(Membership.user_id == user, Membership.role == "owner")).all()
        for t in mine:
            n = db.scalar(select(func.count()).select_from(Membership).where(
                Membership.tenant_id == t, Membership.role == "owner"))
            if n == 1 and db.get_one(Workspace, t).status != "deleting":
                raise Problem(409, "last_owner", "Delete your workspaces, or give them another owner, first.")
        db.delete(db.get_one(User, user))
        audit(db, "system", "account_erased")
