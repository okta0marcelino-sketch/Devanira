"""Daily work in each workspace's own time zone. A restart catches up with
today's jobs, and a unique run key keeps each one from running twice."""

from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert

from .agents import start_run
from .db import now, system_tx, tenant_tx
from .governance import stopped
from .jobs import enqueue
from .models import AgentConfig, Schedule, Workspace

DEFAULTS = [("growth", "08:00"), ("inbox", "09:00"), ("meeting", "09:05"), ("proposal", "09:10"), ("crm", "09:15")]



def install(db, tenant: UUID) -> None:
    for job, at in DEFAULTS:
        db.execute(insert(Schedule).values(id=uuid4(), tenant_id=tenant, agent_id=None, job=job, at=at, enabled=True))


def tick(moment=None) -> int:
    moment = moment or now()
    started = 0
    with system_tx() as db:
        if stopped(db):
            return 0
        spaces = db.execute(select(Workspace.id, Workspace.timezone).where(
            Workspace.status == "active", Workspace.emergency_stop.is_(False))).all()
    for tenant, tz in spaces:
        local = moment.astimezone(ZoneInfo(tz))
        with tenant_tx(tenant) as db:
            for s in db.scalars(select(Schedule).where(Schedule.enabled, Schedule.at <= local.strftime("%H:%M"))
                                .with_for_update(skip_locked=True)):
                if s.last_on and s.last_on >= local.date():
                    continue
                s.last_on = local.date()
                if s.agent_id:
                    a = db.get(AgentConfig, s.agent_id)
                    if a and a.status == "active":
                        start_run(db, a, f"daily:{local.date()}", False, "scheduler")
                        started += 1
                else:
                    enqueue(db, s.job, f"{s.job}:{local.date()}")
                    started += 1
    with system_tx() as db:
        db.execute(text("delete from idempotent_replies where created_at < now() - interval '2 days'"))
        db.execute(text("delete from sessions where expires_at < now()"))
    from .privacy import run_due

    run_due()
    from .push import flush

    flush()
    return started
