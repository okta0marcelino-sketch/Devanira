"""Small helpers for lists and answers."""

import base64
import json
from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import Query
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import tuple_
from sqlalchemy.orm import Session

from ..errors import Problem, missing

HIDDEN = {"tenant_id", "sealed_password", "token_hash", "password_hash", "domain_token", "lease", "lease_until",
          "address_hash", "idempotency_key"}
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
Limit = Annotated[int, Query(ge=1, le=100)]


class Body(BaseModel):
    """Unknown fields are refused, so a typo cannot pass silently."""

    model_config = ConfigDict(extra="forbid")


def view(row, *skip: str, **extra) -> dict[str, Any]:
    return {c.key: getattr(row, c.key) for c in row.__table__.c if c.key not in HIDDEN and c.key not in skip} | extra


def one(db: Session, model, id_: UUID, what: str, lock: bool = False):
    row = db.get(model, id_, with_for_update=lock)
    if not row:
        raise missing(what)
    return row


def after(cursor: str | None) -> tuple[Any, UUID] | None:
    if not cursor:
        return None
    try:
        a, b = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
        return (a if isinstance(a, int) else datetime.fromisoformat(a)), UUID(b)
    except (ValueError, TypeError) as e:
        raise Problem(400, "bad_cursor", "This page link is not valid.") from e


def page(db: Session, query, key, id_, limit: int, cursor: str | None, build) -> dict:
    """Newest or highest first, stable while rows are added."""
    if c := after(cursor):
        query = query.where(tuple_(key, id_) < c)
    rows = db.execute(query.order_by(key.desc(), id_.desc()).limit(limit + 1)).all()
    items = [build(r) for r in rows[:limit]]
    nxt = None
    if len(rows) > limit:
        last = rows[limit - 1]
        value = last._mapping["_key"]
        raw = json.dumps([value if isinstance(value, int) else value.isoformat(), str(last._mapping["_id"])])
        nxt = base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")
    return {"items": items, "next_cursor": nxt}
