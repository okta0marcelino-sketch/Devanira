"""Hard limits for research and AI. Space is reserved before work starts and
the ledger is append-only, so a limit holds under concurrency and after a crash."""

from datetime import date
from uuid import UUID, uuid4

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from .config import settings
from .db import lock, now
from .errors import Problem
from .governance import rights
from .models import BudgetLimit, CreditEntry

AI, RESEARCH = "ai_usd_micro", "research"
_net = case(
    (CreditEntry.entry.in_(["reserve", "commit"]), CreditEntry.amount),
    (CreditEntry.entry == "release", -CreditEntry.amount),
    else_=0,
)


def month() -> date:
    return now().date().replace(day=1)


def used(db: Session, tenant: UUID | None, unit: str) -> int:
    """Reserved plus spent this month. `commit` records the real amount after a
    `release` of the whole hold, so the sum is always what counts."""
    q = select(func.coalesce(func.sum(_net), 0)).where(
        CreditEntry.unit == unit, CreditEntry.month == month()
    )
    if tenant:
        q = q.where(CreditEntry.tenant_id == tenant)
    return int(db.scalar(q) or 0)


def limit(db: Session, tenant: UUID, unit: str) -> int:
    plan = rights(db, tenant).plan
    top = plan.ai_monthly if unit == AI else plan.research_quota
    grants = db.scalar(
        select(func.coalesce(func.sum(CreditEntry.amount), 0)).where(
            CreditEntry.tenant_id == tenant,
            CreditEntry.unit == unit,
            CreditEntry.entry == "grant",
            CreditEntry.month == month(),
        )
    )
    top += int(grants or 0)
    own = db.scalar(
        select(BudgetLimit.monthly).where(BudgetLimit.tenant_id == tenant, BudgetLimit.unit == unit)
    )
    return min(top, own) if own is not None else top


def _entry(db, tenant, unit, entry, amount, reservation, reference, when) -> None:
    db.add(
        CreditEntry(
            tenant_id=tenant, unit=unit, entry=entry, amount=amount,
            reservation=reservation, month=when, reference=reference,
        )
    )


def reserve(db: Session, tenant: UUID, unit: str, amount: int, reference: str) -> UUID:
    if amount <= 0:
        raise ValueError("A reservation needs a positive amount")
    if unit == AI:
        # One lock for the platform limit, always taken before the workspace lock.
        lock(db, "budget", unit)
        # Row level security hides other workspaces, so this sum comes from a
        # security definer function that returns the total only.
        total = int(db.scalar(select(func.platform_usage(unit, month()))) or 0)
        if total + amount > settings().ai_global_monthly:
            raise Problem(402, "budget_exceeded", "The platform AI budget for this month is used up.")
    lock(db, "budget", tenant, unit)
    top = limit(db, tenant, unit)
    if used(db, tenant, unit) + amount > top:
        raise Problem(
            402, "budget_exceeded",
            "The AI budget for this month is used up." if unit == AI
            else "The research quota for this month is used up.",
            unit=unit, limit=top,
        )
    rid = uuid4()
    _entry(db, tenant, unit, "reserve", amount, rid, reference, month())
    db.flush()
    return rid


def close(db: Session, tenant: UUID, reservation: UUID, spent: int) -> None:
    """Releases the hold and records what was really used. Safe to repeat."""
    lock(db, "reservation", reservation)
    rows = {
        r.entry: r
        for r in db.scalars(
            select(CreditEntry).where(
                CreditEntry.reservation == reservation, CreditEntry.tenant_id == tenant
            )
        )
    }
    hold = rows.get("reserve")
    if not hold or "release" in rows:
        return
    if spent > hold.amount:
        raise ValueError("More was used than was reserved")
    _entry(db, tenant, hold.unit, "release", hold.amount, reservation, hold.reference, hold.month)
    if spent:
        _entry(db, tenant, hold.unit, "commit", spent, reservation, hold.reference, hold.month)
    db.flush()


def summary(db: Session, tenant: UUID) -> dict:
    return {
        unit: {"used": used(db, tenant, unit), "limit": limit(db, tenant, unit)}
        for unit in (AI, RESEARCH)
    }
