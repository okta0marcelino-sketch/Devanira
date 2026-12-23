"""Audit trail, platform flags and entitlements."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .db import now
from .errors import Problem
from .models import AgentTask, AuditLog, Entitlement, Message, Plan, PlatformFlag, Workspace


def audit(db: Session, actor: str, action: str, subject="", tenant: UUID | None = None, **data):
    db.add(
        AuditLog(
            tenant_id=tenant or db.info.get("tenant"),
            actor=str(actor),
            action=action,
            subject=str(subject),
            data=data,
        )
    )


def flag(db: Session, name: str) -> dict:
    row = db.get(PlatformFlag, name)
    return row.value if row else {}


def set_flag(db: Session, name: str, value: dict) -> None:
    row = db.get(PlatformFlag, name)
    if row:
        row.value = value
    else:
        db.add(PlatformFlag(name=name, value=value))


def stopped(db: Session) -> bool:
    return bool(flag(db, "emergency_stop").get("on"))


def halt_outbound(db: Session, tenant: UUID | None, reason: str) -> int:
    """Cancels every message that has not left yet. Messages being handed to a
    provider at this moment finish and are reconciled."""
    q = update(Message).where(Message.state == "RESERVED").values(state="CANCELLED", error=reason)
    if tenant:
        q = q.where(Message.tenant_id == tenant)
    n = db.execute(q).rowcount
    t = update(AgentTask).where(AgentTask.state == "QUEUED", AgentTask.type == "delivery")
    if tenant:
        t = t.where(AgentTask.tenant_id == tenant)
    db.execute(t.values(state="CANCELLED", error=reason, finished_at=now()))
    return n


@dataclass
class Rights:
    plan: Plan
    source: str


def rights(db: Session, tenant: UUID) -> Rights:
    """The plan in force. An expired entitlement falls back to Free."""
    e = db.scalar(select(Entitlement).where(Entitlement.tenant_id == tenant))
    if e and (e.valid_until is None or e.valid_until > now()):
        return Rights(db.get_one(Plan, e.plan), e.source)
    return Rights(db.get_one(Plan, "free"), "default")


def workspace(db: Session) -> Workspace:
    w = db.get(Workspace, db.info["tenant"])
    if not w:
        raise Problem(404, "not_found", "Workspace not found.")
    return w
