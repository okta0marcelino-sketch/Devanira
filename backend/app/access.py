"""Who is calling, for which workspace, and what they may do there."""

import logging
import time
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import timedelta
from uuid import UUID, uuid4

import redis
from fastapi import Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import now, system_tx, tenant_tx
from .errors import Problem
from .models import LoginSession, Membership, Role, User, Workspace
from .security import digest, new_token

log = logging.getLogger("prospectra.access")
LIFE = {"web": timedelta(days=30), "mobile": timedelta(days=90), "watch": timedelta(days=30)}


def cookie_name() -> str:
    # The __Host- prefix binds the cookie to this host over https.
    return "__Host-session" if settings().origin.startswith("https://") else "session"


@dataclass
class Caller:
    user: UUID
    session: UUID
    kind: str
    is_admin: bool
    bound: UUID | None  # the only workspace of a watch session


@dataclass
class Ctx:
    db: Session
    user: UUID
    tenant: UUID
    role: str
    permissions: list[str]
    kind: str
    name: str = ""
    extra: dict = field(default_factory=dict)


# ---- Rate limits ----

_redis = None
_local: dict[str, tuple[int, int]] = {}


def limited(name: str, who: str, count: int, seconds: int) -> None:
    """Fixed window in Redis. Without Redis each process counts for itself, so
    an outage weakens the limit but does not remove it."""
    global _redis
    window = int(time.time()) // seconds
    key = f"rl:{name}:{digest(who)[:24]}:{window}"
    try:
        _redis = _redis or redis.Redis.from_url(settings().redis_url, socket_timeout=0.5, socket_connect_timeout=0.5)
        n = _redis.incr(key)
        if n == 1:
            _redis.expire(key, seconds + 5)
    except redis.RedisError:
        if len(_local) > 10_000:
            _local.clear()
        old = _local.get(key, (window, 0))
        n = old[1] + 1
        _local[key] = (window, n)
    if n > count:
        raise Problem(429, "rate_limited", "Too many requests. Please wait a moment.",
                      retry_after=(window + 1) * seconds - int(time.time()))


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


# ---- Sessions ----


def open_session(db: Session, user: UUID, kind: str, label: str = "", tenant: UUID | None = None) -> str:
    token = new_token()
    db.add(LoginSession(id=uuid4(), user_id=user, token_hash=digest(token), kind=kind, label=label[:80],
                        tenant_id=tenant, expires_at=now() + LIFE[kind]))
    return token


def caller(request: Request) -> Caller:
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        token, web = header[7:].strip(), False
    else:
        token, web = request.cookies.get(cookie_name(), ""), True
        # A browser sends Origin with every unsafe request; a foreign or absent
        # one means the request was not made by our page.
        if token and request.method not in ("GET", "HEAD") and request.headers.get("origin") != settings().origin:
            raise Problem(403, "bad_origin", "This request did not come from the application.")
    if not token:
        raise Problem(401, "signed_out", "Please sign in.")
    with system_tx() as db:
        row = db.execute(
            select(LoginSession, User).join(User, User.id == LoginSession.user_id)
            .where(LoginSession.token_hash == digest(token), LoginSession.expires_at > now())
        ).first()
        if not row or row[1].disabled or (row[0].kind == "web") != web:
            raise Problem(401, "signed_out", "Please sign in.")
        s, u = row
        if s.seen_at < now() - timedelta(hours=1):
            s.seen_at = now()
        c = Caller(u.id, s.id, s.kind, u.is_admin, s.tenant_id)
    limited("api", str(c.user), 600, 60)
    return c


def person(c: Caller = Depends(caller)) -> Caller:
    """Account pages are for people, not for a watch."""
    if c.kind == "watch":
        raise Problem(403, "not_on_watch", "Open the phone or web application for this.")
    return c


def admin(c: Caller = Depends(person)) -> Caller:
    if not c.is_admin:
        raise Problem(404, "not_found", "Not found.")
    return c


def need(permission: str, watch: bool = False):
    """A transaction in the caller's workspace, if their role allows it. It
    commits before the answer is sent."""

    def dependency(c: Caller = Depends(caller), x_workspace: UUID | None = Header(None)) -> Iterator[Ctx]:
        if c.kind == "watch" and not watch:
            raise Problem(403, "not_on_watch", "Open the phone or web application for this.")
        tenant = c.bound or x_workspace
        if not tenant:
            raise Problem(400, "workspace_required", "Choose a workspace first.")
        with tenant_tx(tenant) as db:
            row = db.execute(
                select(Membership.role, Role.permissions, Workspace.status, User.name)
                .join(Role, Role.name == Membership.role)
                .join(Workspace, Workspace.id == Membership.tenant_id)
                .join(User, User.id == Membership.user_id)
                .where(Membership.user_id == c.user, Membership.tenant_id == tenant)
            ).first()
            if not row:
                raise Problem(404, "not_found", "Workspace not found.")
            if permission not in row[1]:
                raise Problem(403, "permission_denied", "Your role does not allow this.", needs=permission)
            if row[2] != "active" and permission not in ("read", "privacy", "billing"):
                raise Problem(403, "workspace_inactive", "This workspace is not active.")
            yield Ctx(db, c.user, tenant, row[0], row[1], c.kind, row[3])

    return Depends(dependency, scope="function")
