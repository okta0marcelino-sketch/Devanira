"""Billing, privacy, provider webhooks, opt-out, administration and health."""

import json
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import AwareDatetime, Field, HttpUrl
from sqlalchemy import func, select, text

from .. import ai, billing, delivery, discovery, drafting, inbox, privacy
from ..access import Caller, Ctx, admin, client_ip, limited, need
from ..config import settings
from ..db import now, system_tx, tenant_tx
from ..errors import Problem
from ..governance import audit, flag, halt_outbound, rights, set_flag
from ..models import (
    AbuseCase,
    AgentTask,
    CountryPolicy,
    DeadLetter,
    DeletionRequest,
    EmailEvent,
    Membership,
    Message,
    Plan,
    Subscription,
    Suppression,
    User,
    Workspace,
)
from ..security import read_unsubscribe, signed
from .common import Body, Text, view

router = APIRouter()


# ---- Billing ----


@router.get("/plans")
def plans(x: Ctx = need("read")):
    return {"items": [view(p) for p in x.db.scalars(select(Plan).where(Plan.public).order_by(Plan.research_quota))]}


@router.get("/entitlements")
def entitlements(x: Ctx = need("read")):
    r = rights(x.db, x.tenant)
    subs = x.db.scalars(select(Subscription).order_by(Subscription.event_at.desc()))
    return {"plan": view(r.plan), "source": r.source, "available": billing.ready(),
            "subscriptions": [view(s, "external_id") for s in subs]}


class Checkout(Body):
    plan: str


@router.post("/billing/checkout")
def checkout(body: Checkout, x: Ctx = need("billing")):
    p = x.db.get(Plan, body.plan)
    if not p or not p.monthly_price:
        raise Problem(422, "unknown_plan", "Choose a paid plan.")
    return {"url": billing.stripe_checkout(x.tenant, p, x.db.get_one(User, x.user).email)}


class Receipt(Body):
    provider: Literal["app_store", "play"]
    receipt: str = Field(min_length=10, max_length=20_000)


@router.post("/billing/verify")
def verify(body: Receipt, x: Ctx = need("billing")):
    """Also restores a purchase: the same receipt gives the same plan again."""
    if body.provider == "app_store":
        billing.apple_transaction(body.receipt, x.tenant)
    else:
        billing.play_purchase(body.receipt, x.tenant)
    with tenant_tx(x.tenant) as db:
        r = rights(db, x.tenant)
        return {"plan": r.plan.code, "source": r.source}


# ---- Privacy ----


@router.post("/privacy/export", status_code=202)
def export(x: Ctx = need("privacy")):
    return view(privacy.request(x.db, "export", x.user), "result")


class Erase(Body):
    confirm: str


@router.post("/privacy/delete", status_code=202)
def erase(body: Erase, x: Ctx = need("privacy")):
    ws = x.db.get_one(Workspace, x.tenant)
    if body.confirm != ws.name:
        raise Problem(422, "confirm_required", "Type the name of the workspace to confirm.")
    return view(privacy.request(x.db, "delete", x.user), "result")


@router.post("/privacy/delete/cancel")
def keep(x: Ctx = need("privacy")):
    privacy.cancel_delete(x.db, x.user)
    return {}


@router.get("/privacy/requests")
def requests(x: Ctx = need("privacy")):
    return {"items": [view(r, "result") for r in x.db.scalars(select(DeletionRequest).order_by(DeletionRequest.created_at.desc()))]}


@router.get("/privacy/requests/{rid}/download")
def download(rid: UUID, x: Ctx = need("privacy")):
    r = x.db.get(DeletionRequest, rid)
    if not r or not r.result:
        raise Problem(404, "not_found", "This export is not ready or has expired.")
    audit(x.db, x.user, "export_downloaded", rid)
    return JSONResponse(r.result, headers={"Content-Disposition": 'attachment; filename="prospectra-export.json"'})


# ---- Opt-out, without signing in ----


class Token(Body):
    token: str = Field(max_length=200)


@router.post("/unsubscribe")
def unsubscribe(body: Token, request: Request):
    limited("unsubscribe", client_ip(request), 60, 60)
    if not delivery.unsubscribe(body.token):
        raise Problem(404, "link_invalid", "This link is not valid.")
    return {"ok": True}


@router.post("/unsubscribe/{token}")
def one_click(token: str, request: Request):
    """RFC 8058, called by the recipient's mail program."""
    return unsubscribe(Token(token=token), request)


@router.get("/unsubscribe/{token}")
def unsubscribe_info(token: str):
    # Mail scanners open links, so reading must not change anything.
    return {"valid": read_unsubscribe(token) is not None}


# ---- Webhooks ----


@router.post("/webhooks/{provider}")
@router.post("/billing/webhooks/{provider}")
async def webhook(provider: Literal["stripe", "app_store", "play", "email"], request: Request):
    from starlette.concurrency import run_in_threadpool

    body = await request.body()
    if len(body) > 1_000_000:
        raise Problem(413, "too_large", "Too large.")
    try:
        if provider == "stripe":
            event = billing.stripe_event(body, request.headers.get("stripe-signature", ""))
            await run_in_threadpool(billing.stripe_apply, event)
        elif provider == "app_store":
            await run_in_threadpool(billing.apple_notification, json.loads(body))
        elif provider == "play":
            await run_in_threadpool(billing.play_notification, request.headers.get("authorization", ""), json.loads(body))
        else:
            if not signed(settings().webhook_email_secret, body, request.headers.get("x-signature", "")):
                raise Problem(400, "bad_signature", "The signature is not valid.")
            await run_in_threadpool(email_webhook, json.loads(body))
    except (ValueError, KeyError, TypeError, IndexError) as e:
        raise Problem(400, "bad_event", "This event could not be read.") from e
    return {"ok": True}


def email_webhook(e: dict) -> None:
    kind = e["type"]
    if kind not in ("delivered", "bounce", "complaint", "reply"):
        raise ValueError("type")
    with system_tx() as db:
        m = db.scalar(select(Message).where(Message.provider_id == str(e["message_id"]).strip("<>"), Message.direction == "out"))
        found = (m.tenant_id, m.id) if m else None
    if not found:
        return
    with tenant_tx(found[0]) as db:
        if not billing.first_time(db, "email", str(e["id"])):
            return
        m = db.get_one(Message, found[1], with_for_update=True)
        if kind == "reply":
            inbox.receive(db, m, str(e.get("subject", "")), str(e.get("text", "")), str(e.get("from", "")), str(e["id"]))
        else:
            delivery.email_event(db, m, kind, {"code": str(e.get("code", ""))[:80]})


# ---- Platform administration ----


@router.get("/admin/overview")
def admin_overview(c: Caller = Depends(admin)):
    with system_tx() as db:
        spaces = db.execute(
            select(Workspace.id, Workspace.name, Workspace.status, Workspace.mode, Workspace.live_outbound, Workspace.emergency_stop,
                   Workspace.created_at, func.count(Membership.id).label("members"))
            .outerjoin(Membership, Membership.tenant_id == Workspace.id).group_by(Workspace.id).order_by(Workspace.created_at.desc()).limit(200))
        items = [dict(r._mapping) | {"plan": rights(db, r.id).plan.code} for r in spaces]
        q = dict(db.execute(select(AgentTask.state, func.count()).group_by(AgentTask.state)).all())
        oldest = db.scalar(select(func.min(AgentTask.not_before)).where(AgentTask.state == "QUEUED", AgentTask.not_before <= now()))
        spent = db.scalar(text("select platform_usage('ai_usd_micro', date_trunc('month', now() at time zone 'utc')::date)"))
        return {
            "workspaces": items, "queue": q, "oldest_waiting": oldest,
            "dead_letters": db.scalar(select(func.count()).select_from(DeadLetter).where(DeadLetter.resolved_at.is_(None))),
            "ai": {"used": spent, "limit": settings().ai_global_monthly},
            "emergency_stop": bool(flag(db, "emergency_stop").get("on")),
            "live_outbound": bool(flag(db, "live_outbound").get("on")), "server_live": settings().outbound_live,
            "abuse": [view(a, tenant=a.tenant_id) for a in db.scalars(select(AbuseCase).where(AbuseCase.status == "open"))],
            "suppressions": db.scalar(select(func.count()).select_from(Suppression)),
            "events": dict(db.execute(select(EmailEvent.kind, func.count()).group_by(EmailEvent.kind)).all()),
        }


class Stop(Body):
    on: bool
    reason: str = Field(min_length=3, max_length=300)


@router.post("/admin/emergency-stop")
def platform_stop(body: Stop, c: Caller = Depends(admin)):
    with system_tx() as db:
        set_flag(db, "emergency_stop", {"on": body.on})
        n = halt_outbound(db, None, "platform_stop") if body.on else 0
        audit(db, c.user, "platform_stop" if body.on else "platform_stop_lifted", reason=body.reason, cancelled=n)
        return {"on": body.on, "cancelled": n}


class LiveFlag(Stop):
    confirm: str = ""


@router.post("/admin/live-outbound")
def platform_live(body: LiveFlag, c: Caller = Depends(admin)):
    if body.on and (not settings().outbound_live or body.confirm != "SEND REAL EMAIL"):
        raise Problem(409, "not_ready", "The server setting must be on, and you must type SEND REAL EMAIL.")
    with system_tx() as db:
        set_flag(db, "live_outbound", {"on": body.on})
        audit(db, c.user, "platform_live_on" if body.on else "platform_live_off", reason=body.reason)
    return {"on": body.on}


class AiIn(Body):
    on: bool
    key: str = Field("", max_length=300, pattern=r"^[\x21-\x7e]*$")
    model: str = Field("", max_length=200)


@router.get("/admin/ai")
def ai_setup(c: Caller = Depends(admin)):
    """Never returns the key, only its last characters."""
    s = settings()
    with system_tx() as db:
        v = dict(flag(db, "ai"))
    if s.ai_key:
        return {"on": s.ai_enabled, "on_server": True, "ends": s.ai_key[-4:], "model": s.ai_model, "models": []}
    try:
        models = ai.catalog()
    except Problem:
        models = []  # turning it off must work without the price list
    return {"on": bool(v.get("on")), "on_server": False, "ends": v.get("ends"), "model": v.get("model"),
            "priced_at": v.get("priced_at"), "models": models}


@router.put("/admin/ai")
def ai_save(body: AiIn, c: Caller = Depends(admin)):
    with system_tx() as db:
        ai.save(db, body.on, body.key, body.model)
        audit(db, c.user, "ai_on" if body.on else "ai_off", model=body.model, new_key=bool(body.key))
    return {}


@router.post("/admin/ai/test")
def ai_test(c: Caller = Depends(admin), x: Ctx = need("read")):
    return drafting.trial(x.tenant)


class BraveIn(Body):
    key: str = Field("", max_length=300, pattern=r"^[\x21-\x7e]*$")
    limit: int = Field(discovery.SEARCHES, ge=0, le=100_000)
    remove: bool = False


@router.get("/admin/brave")
def brave_setup(c: Caller = Depends(admin)):
    with system_tx() as db:
        return discovery.brave_state(db)


@router.put("/admin/brave")
def brave_save(body: BraveIn, c: Caller = Depends(admin)):
    with system_tx() as db:
        discovery.brave_save(db, body.key, body.limit, body.remove)
        audit(db, c.user, "search_saved", limit=body.limit, new_key=bool(body.key), removed=body.remove)
        return discovery.brave_state(db)


@router.post("/admin/brave/test")
def brave_test(c: Caller = Depends(admin)):
    return discovery.brave_trial()


class SpaceState(Body):
    status: Literal["active", "suspended"]
    reason: str = Field(min_length=3, max_length=300)


@router.patch("/admin/workspaces/{tid}")
def space_state(tid: UUID, body: SpaceState, c: Caller = Depends(admin)):
    with system_tx() as db:
        w = db.get(Workspace, tid)
        if not w or w.status == "deleting":
            raise Problem(404, "not_found", "Workspace not found.")
        w.status = body.status
        if body.status == "suspended":
            halt_outbound(db, tid, "suspended")
        audit(db, c.user, "workspace_" + body.status, tid, tenant=tid, reason=body.reason)
    return {}


class Grant(Body):
    plan: str
    days: int = Field(ge=1, le=3660)
    reason: str = Field(min_length=3, max_length=300)


@router.post("/admin/workspaces/{tid}/plan")
def grant(tid: UUID, body: Grant, c: Caller = Depends(admin)):
    from datetime import timedelta

    with system_tx() as db:
        if not db.get(Plan, body.plan):
            raise Problem(422, "unknown_plan", "Unknown plan.")
        billing.record(db, tid, "manual", f"manual:{tid}", body.plan, "active", now() + timedelta(days=body.days), now())
        audit(db, c.user, "plan_granted", tid, tenant=tid, plan=body.plan, reason=body.reason)
    return {}


class PolicyIn(Body):
    country: str = Field(pattern="^[A-Z]{2}$")
    version: Text
    enabled: bool = False
    recipient_types: list[Literal["business_role"]] = Field(default_factory=lambda: ["business_role"], min_length=1)
    requires_permission: bool = True
    window_start: int = Field(9, ge=0, le=23)
    window_end: int = Field(17, ge=1, le=24)
    weekdays_only: bool = True
    source_url: HttpUrl
    reviewer: Text
    expires_at: AwareDatetime
    sandbox_only: bool = True


@router.get("/admin/policies")
def policies(c: Caller = Depends(admin)):
    with system_tx() as db:
        return {"items": [view(p) for p in db.scalars(select(CountryPolicy).order_by(CountryPolicy.country, CountryPolicy.reviewed_at.desc()))]}


@router.post("/admin/policies", status_code=201)
def add_policy(body: PolicyIn, c: Caller = Depends(admin)):
    """A new version per review. Turning one on turns the country's others off."""
    if body.window_start >= body.window_end or body.expires_at <= now():
        raise Problem(422, "bad_policy", "Check the hours and the expiry date.")
    with system_tx() as db:
        if body.country == "ZZ" and not body.sandbox_only:
            raise Problem(422, "demo_only", "The demo country can never allow real email.")
        if db.scalar(select(CountryPolicy.id).where(CountryPolicy.country == body.country, CountryPolicy.version == body.version)):
            raise Problem(409, "duplicate", "This version exists already.")
        if body.enabled:
            for old in db.scalars(select(CountryPolicy).where(CountryPolicy.country == body.country, CountryPolicy.enabled)):
                old.enabled = False
        v = body.model_dump()
        v["source_url"] = str(body.source_url)
        p = CountryPolicy(id=uuid4(), reviewed_at=now(), **v)
        db.add(p)
        db.flush()
        audit(db, c.user, "policy_added", p.id, country=p.country, version=p.version, enabled=p.enabled)
        return view(p)


@router.post("/admin/policies/{pid}/disable")
def disable_policy(pid: UUID, c: Caller = Depends(admin)):
    with system_tx() as db:
        p = db.get(CountryPolicy, pid)
        if not p:
            raise Problem(404, "not_found", "Policy not found.")
        p.enabled = False
        audit(db, c.user, "policy_disabled", pid, country=p.country)
    return {}


# ---- Health ----


@router.get("/health/live")
def alive():
    return {"ok": True}


@router.get("/health/ready")
def ready():
    from datetime import timedelta

    from redis.exceptions import RedisError

    from ..jobs import ALIVE, client

    checks = {}
    try:
        with system_tx() as db:
            late = db.scalar(select(func.count()).select_from(AgentTask).where(
                AgentTask.state == "QUEUED", AgentTask.not_before < now() - timedelta(minutes=10)))
            checks["database"], checks["queue"] = True, not late
    except Exception:  # noqa: BLE001
        checks["database"] = False
    try:
        with client() as redis:
            checks["worker"] = bool(redis.exists(ALIVE))
        checks["broker"] = True
    except RedisError:
        checks["broker"] = checks["worker"] = False
    ok = all(checks.values())
    return JSONResponse({"ok": ok, "checks": checks}, 200 if ok else 503)


@router.get("/metrics", response_class=PlainTextResponse)
def metrics(c: Caller = Depends(admin)):
    o = admin_overview(c)
    lines = [f'prospectra_tasks{{state="{k}"}} {v}' for k, v in sorted(o["queue"].items())]
    lines += [f"prospectra_ai_micro_usd {o['ai']['used']}", f"prospectra_dead_letters {o['dead_letters']}"]
    return "\n".join(lines) + "\n"
