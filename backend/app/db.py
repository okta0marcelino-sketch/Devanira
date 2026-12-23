"""Database access. Every transaction states whose data it may touch.

PostgreSQL enforces this with row level security: without `app.tenant` a
tenant-owned table looks empty, even when a query forgets its filter.
"""

from contextlib import contextmanager
from datetime import UTC, datetime
from functools import lru_cache
from uuid import UUID

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from .config import settings


def now() -> datetime:
    return datetime.now(UTC)


@lru_cache
def engine():
    return create_engine(
        settings().database_url, pool_size=8, max_overflow=8, pool_pre_ping=True, pool_recycle=1800
    )


@contextmanager
def tenant_tx(tenant: UUID | str):
    """One transaction limited to one workspace."""
    with Session(engine(), expire_on_commit=False) as db, db.begin():
        db.execute(text("select set_config('app.tenant', :t, true)"), {"t": str(tenant)})
        db.info["tenant"] = UUID(str(tenant))
        yield db


@contextmanager
def system_tx():
    """For work that is not on behalf of one workspace: sign-in, the job
    dispatcher, provider webhooks and platform administration."""
    with Session(engine(), expire_on_commit=False) as db, db.begin():
        db.execute(text("select set_config('app.system', 'on', true)"))
        yield db


def lock(db: Session, *parts) -> None:
    db.execute(
        text("select pg_advisory_xact_lock(hashtextextended(:k, 0))"),
        {"k": ":".join(map(str, parts))},
    )
