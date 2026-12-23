"""Durable work queue.

PostgreSQL holds the truth. A request writes its task and an outbox row in one
transaction; the relay hands the task id to Celery. Losing Redis loses
nothing: the sweeper finds queued tasks and expired leases again.
"""

import logging
import random
from datetime import timedelta
from uuid import UUID, uuid4

from celery import Celery
from redis import Redis
from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import settings
from .db import now, system_tx, tenant_tx
from .errors import Problem
from .governance import stopped
from .models import AgentTask, DeadLetter, Outbox, Workspace

log = logging.getLogger("prospectra.jobs")
LEASE = timedelta(minutes=3)
ALIVE = "prospectra:worker"
PER_TENANT = 3  # tasks of one workspace that may run at the same time

celery = Celery("prospectra", broker=settings().redis_url)
celery.conf.update(
    task_ignore_result=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_time_limit=170,
    broker_connection_retry_on_startup=True,
    timezone="UTC",
    beat_schedule={
        "relay": {"task": "prospectra.relay", "schedule": 2.0, "options": {"expires": 2}},
        "sweep": {"task": "prospectra.sweep", "schedule": 20.0, "options": {"expires": 20}},
        "clock": {"task": "prospectra.clock", "schedule": 60.0, "options": {"expires": 50}},
    },
)


def enqueue(
    db: Session, type_: str, key: str, *, company: UUID | None = None, run: UUID | None = None,
    input: dict | None = None, not_before=None, max_attempts: int = 3, trace: str = "",
) -> UUID:
    """Adds a task once per key. Returns the id of the one that exists."""
    tenant = db.info["tenant"]
    row = db.scalar(
        insert(AgentTask)
        .values(id=uuid4(), tenant_id=tenant, type=type_, idempotency_key=key, company_id=company, run_id=run,
                input=input or {}, not_before=not_before or now(), max_attempts=max_attempts,
                trace_id=trace or uuid4().hex)
        .on_conflict_do_nothing(index_elements=["tenant_id", "idempotency_key"])
        .returning(AgentTask.id)
    )
    if row:
        if not not_before or not_before <= now():
            db.add(Outbox(tenant_id=tenant, topic="task", payload={"id": str(row)}))
        return row
    return db.scalar(select(AgentTask.id).where(AgentTask.idempotency_key == key))


def client():
    """The Redis behind the broker, for the worker's sign of life."""
    return Redis.from_url(settings().redis_url, socket_timeout=2, socket_connect_timeout=2)


def relay(limit: int = 200) -> int:
    with system_tx() as db:
        rows = db.scalars(
            select(Outbox).where(Outbox.published_at.is_(None)).order_by(Outbox.created_at)
            .limit(limit).with_for_update(skip_locked=True)
        ).all()
        for r in rows:
            run_task.delay(str(r.tenant_id), r.payload["id"])
            r.published_at = now()
        db.execute(text("delete from outbox where published_at < now() - interval '2 days'"))
        return len(rows)


def ready(limit: int = 60) -> list[tuple[str, str]]:
    """Queued tasks whose time has come, one per workspace in turn, so a large
    workspace cannot hold up a small one."""
    with system_tx() as db:
        # A crashed worker's lease ran out. Sending is never simply repeated.
        lost = db.scalars(
            select(AgentTask).where(AgentTask.state == "RUNNING", AgentTask.lease_until < now())
            .limit(100).with_for_update(skip_locked=True)
        ).all()
        for t in lost:
            _again(db, t, "worker_lost")
        turn = func.row_number().over(partition_by=AgentTask.tenant_id, order_by=AgentTask.not_before)
        q = (
            select(AgentTask.tenant_id, AgentTask.id, turn.label("turn"))
            .join(Workspace, Workspace.id == AgentTask.tenant_id)
            .where(AgentTask.state == "QUEUED", AgentTask.not_before <= now(), Workspace.status == "active")
            .subquery()
        )
        rows = db.execute(select(q.c.tenant_id, q.c.id).order_by(q.c.turn).limit(limit)).all()
        return [(str(a), str(b)) for a, b in rows]


def _again(db: Session, t: AgentTask, error: str) -> None:
    t.lease, t.lease_until, t.error = None, None, error
    if t.attempt >= t.max_attempts:
        t.state, t.finished_at = "FAILED", now()
        db.add(DeadLetter(tenant_id=t.tenant_id, task_id=t.id, type=t.type, error=error))
    else:
        wait = min(600, 5 * 2**t.attempt) * random.uniform(0.7, 1.3)  # noqa: S311
        t.state, t.not_before = "QUEUED", now() + timedelta(seconds=wait)


def execute(tenant: str | UUID, task_id: str | UUID) -> str:
    """Runs one task if it is free to run. Returns its state afterwards."""
    from .agents import HANDLERS, Blocked, Cancelled, Defer, settle_run

    lease = uuid4()
    with tenant_tx(tenant) as db:
        db.execute(text("select pg_advisory_xact_lock(hashtextextended(:k,0))"), {"k": f"slots:{tenant}"})
        busy = db.scalar(select(func.count()).select_from(AgentTask).where(AgentTask.state == "RUNNING"))
        t = db.scalar(select(AgentTask).where(AgentTask.id == UUID(str(task_id))).with_for_update(skip_locked=True))
        if not t or t.state != "QUEUED" or t.not_before > now():
            return t.state if t else "MISSING"
        if busy >= PER_TENANT:
            return "QUEUED"  # The sweeper offers it again.
        ws = db.get_one(Workspace, t.tenant_id)
        if stopped(db) or ws.emergency_stop or ws.status != "active":
            t.state, t.error, t.finished_at = "BLOCKED", "emergency_stop", now()
            settle_run(db, t.run_id)
            return t.state
        t.state, t.lease, t.lease_until, t.attempt = "RUNNING", lease, now() + LEASE, t.attempt + 1
        job = dict(id=t.id, tenant=t.tenant_id, type=t.type, input=t.input, company=t.company_id,
                   run=t.run_id, trace=t.trace_id, attempt=t.attempt)
    state, output, error, later = "SUCCEEDED", {}, None, None
    try:
        output = HANDLERS[job["type"]].run(job) or {}
    except Defer as e:
        state, error, later = "QUEUED", str(e), e.until
    except Blocked as e:
        state, error = "BLOCKED", str(e)
    except Cancelled as e:
        state, error = "CANCELLED", str(e)
    except Problem as e:
        # A refusal is an answer. Only provider trouble is worth another try.
        state, error = ("RETRY" if e.status >= 500 else "BLOCKED"), e.code
    except Exception as e:  # noqa: BLE001
        log.exception("task %s %s failed", job["type"], job["id"])
        state, error = "RETRY", type(e).__name__
    with tenant_tx(tenant) as db:
        t = db.scalar(select(AgentTask).where(AgentTask.id == job["id"], AgentTask.lease == lease).with_for_update())
        if not t:
            return "LOST"
        t.error = error
        if state == "RETRY":
            _again(db, t, error or "failed")
        else:
            t.state, t.output, t.lease, t.lease_until = state, output, None, None
            if later:
                t.not_before, t.attempt = later, t.attempt - 1
            else:
                t.finished_at = now()
        db.flush()
        settle_run(db, t.run_id)
        return t.state


@celery.task(name="prospectra.run_task")
def run_task(tenant: str, task_id: str) -> None:
    execute(tenant, task_id)


@celery.task(name="prospectra.relay")
def relay_task() -> None:
    relay()
    with client() as redis:
        redis.set(ALIVE, "1", ex=240)  # longer than the longest task


@celery.task(name="prospectra.sweep")
def sweep_task() -> None:
    for tenant, task in ready():
        run_task.delay(tenant, task)


@celery.task(name="prospectra.clock")
def clock_task() -> None:
    from .scheduler import tick

    tick()


def drain(rounds: int = 200) -> int:
    """Runs everything that is due, in this process. For tests and the demo."""
    done = 0
    for _ in range(rounds):
        due = ready()
        if not due:
            return done
        for tenant, task in due:
            execute(tenant, task)
            done += 1
    raise RuntimeError("The queue does not become empty")


def cancel_run(db: Session, run: UUID) -> int:
    return db.execute(
        update(AgentTask).where(AgentTask.run_id == run, AgentTask.state == "QUEUED")
        .values(state="CANCELLED", finished_at=now(), error="paused")
    ).rowcount
