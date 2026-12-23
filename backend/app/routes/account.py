"""Sign-in, the current person, devices, workspaces and members."""

from typing import Literal
from uuid import UUID
from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, Request, Response
from pydantic import EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from .. import accounts, budget
from ..access import LIFE, Caller, Ctx, caller, client_ip, cookie_name, limited, need, open_session, person
from ..config import settings
from ..db import now, system_tx
from ..errors import Problem, missing
from ..governance import audit, flag, halt_outbound, rights, stopped, workspace
from ..models import Device, Invitation, LoginSession, Membership, Role, User, Workspace
from ..privacy import delete_account
from .common import Body, Text, one, view

router = APIRouter()
Password = Field(min_length=10, max_length=200)


class Client(Body):
    client: Literal["web", "mobile"] = "web"
    label: str = Field("", max_length=80)


def answer(request: Request, response: Response, user: UUID, body: Client) -> dict:
    if body.client == "web" and request.headers.get("origin") != settings().origin:
        raise Problem(403, "bad_origin", "This request did not come from the application.")
    with system_tx() as db:
        token = open_session(db, user, body.client, body.label)
    if body.client == "mobile":
        return {"token": token}
    response.set_cookie(cookie_name(), token, max_age=int(LIFE["web"].total_seconds()), httponly=True, samesite="lax",
                        secure=settings().origin.startswith("https://"), path="/")
    return {}


@router.get("/config")
def config():
    """What this server offers, so that no screen shows a dead button."""
    from ..billing import ready

    s = settings()
    return {"signup_open": s.signup_open, "google": s.google_client_ids.split(",")[0] or None,
            "apple": s.apple_client_ids.split(",")[0] or None, "billing": ready(), "live_email": s.outbound_live}


class Register(Body):
    email: EmailStr
    password: str = Password
    name: Text
    locale: str = Field("en", pattern="^(en|id|ar)$")


@router.post("/auth/register", status_code=202)
def register(body: Register, request: Request):
    limited("register", client_ip(request), 10, 3600)
    return accounts.register(body.email, body.password, body.name, body.locale)


class Token(Client):
    token: str = Field(max_length=4000)


@router.post("/auth/verify")
def verify(body: Token, request: Request, response: Response):
    limited("token", client_ip(request), 30, 3600)
    return answer(request, response, accounts.verify(body.token), body)


class Login(Client):
    email: EmailStr
    password: str = Field(max_length=200)


@router.post("/auth/login")
def login(body: Login, request: Request, response: Response):
    limited("login-ip", client_ip(request), 30, 900)
    limited("login", body.email.lower(), 10, 900)
    return answer(request, response, accounts.login(body.email, body.password), body)


class Address(Body):
    email: EmailStr


@router.post("/auth/forgot", status_code=202)
def forgot(body: Address, request: Request):
    limited("forgot", client_ip(request), 10, 3600)
    limited("forgot-to", body.email.lower(), 3, 3600)
    return accounts.forgot(body.email)


class Reset(Body):
    token: str = Field(max_length=200)
    password: str = Password


@router.post("/auth/reset")
def reset(body: Reset, request: Request):
    limited("token", client_ip(request), 30, 3600)
    accounts.reset(body.token, body.password)
    return {}


class Provider(Client):
    id_token: str = Field(max_length=6000)
    nonce: str = Field(min_length=16, max_length=200)


@router.post("/auth/{provider}/login")
def provider_login(provider: Literal["google", "apple"], body: Provider, request: Request, response: Response):
    limited("login-ip", client_ip(request), 30, 900)
    return answer(request, response, accounts.oidc_login(provider, body.id_token, body.nonce), body)


@router.post("/auth/{provider}/link")
def provider_link(provider: Literal["google", "apple"], body: Provider, c: Caller = Depends(person)):
    accounts.link(c.user, provider, body.id_token, body.nonce)
    return {}


class Join(Client):
    token: str = Field(max_length=200)
    password: str | None = Password
    name: str = Field("", max_length=200)


@router.post("/auth/invite")
def join(body: Join, request: Request, response: Response):
    limited("token", client_ip(request), 30, 3600)
    try:
        me = caller(request).user
    except Problem:
        me = None
    user, tenant = accounts.accept_invite(body.token, body.password, body.name, me)
    return answer(request, response, user, body) | {"workspace": tenant}


@router.post("/auth/logout")
def logout(response: Response, c: Caller = Depends(caller)):
    with system_tx() as db:
        db.delete(db.get_one(LoginSession, c.session))
    response.delete_cookie(cookie_name(), path="/", secure=settings().origin.startswith("https://"), httponly=True)
    return {}


# ---- The current person ----


@router.get("/me")
def me(c: Caller = Depends(caller)):
    with system_tx() as db:
        u = db.get_one(User, c.user)
        q = (select(Workspace, Membership.role, Role.permissions).join(Membership, Membership.tenant_id == Workspace.id)
             .join(Role, Role.name == Membership.role).where(Membership.user_id == c.user).order_by(Workspace.created_at))
        if c.bound:
            q = q.where(Workspace.id == c.bound)
        spaces = [
            {"id": w.id, "name": w.name, "status": w.status, "mode": w.mode, "timezone": w.timezone,
             "emergency_stop": w.emergency_stop, "role": role, "permissions": permissions, "plan": rights(db, w.id).plan.code}
            for w, role, permissions in db.execute(q)
        ]
        return {"id": u.id, "name": u.name, "email": u.email, "locale": u.locale, "is_admin": u.is_admin and c.kind == "web",
                "google": bool(u.google_sub), "apple": bool(u.apple_sub), "password": bool(u.password_hash), "workspaces": spaces}


class Me(Body):
    name: Text | None = None
    locale: str | None = Field(None, pattern="^(en|id|ar)$")


@router.patch("/me")
def edit_me(body: Me, c: Caller = Depends(person)):
    with system_tx() as db:
        u = db.get_one(User, c.user)
        for k, v in body.model_dump(exclude_none=True).items():
            setattr(u, k, v)
    return {}


class Confirm(Body):
    confirm: Literal["DELETE"]


@router.delete("/me")
def delete_me(body: Confirm, c: Caller = Depends(person)):
    delete_account(c.user)
    return {}


@router.get("/sessions")
def sessions(c: Caller = Depends(person)):
    with system_tx() as db:
        rows = db.scalars(select(LoginSession).where(LoginSession.user_id == c.user, LoginSession.expires_at > now())
                          .order_by(LoginSession.seen_at.desc()))
        return {"items": [view(s, "user_id", current=s.id == c.session) for s in rows]}


@router.delete("/sessions/{sid}")
def end_session(sid: UUID, c: Caller = Depends(person)):
    with system_tx() as db:
        s = db.scalar(select(LoginSession).where(LoginSession.id == sid, LoginSession.user_id == c.user))
        if not s:
            raise missing("Device")
        db.delete(s)
    return {}


class PushToken(Body):
    platform: Literal["android", "ios"]
    token: str = Field(min_length=20, max_length=4000)


@router.post("/devices")
def device(body: PushToken, c: Caller = Depends(person)):
    with system_tx() as db:
        values = dict(user_id=c.user, session_id=c.session, platform=body.platform)
        db.execute(insert(Device).values(push_token=body.token, **values)
                   .on_conflict_do_update(index_elements=["push_token"], set_=values))
    return {}


# ---- Watch: a separate, narrow session made by the phone ----


class Watch(Body):
    label: str = Field("Watch", max_length=80)


@router.post("/watch/session")
def watch_session(body: Watch, x: Ctx = need("read")):
    with system_tx() as db:
        token = open_session(db, x.user, "watch", body.label, x.tenant)
    audit(x.db, x.user, "watch_paired")
    return {"token": token}


@router.get("/watch/summary")
def watch_summary(x: Ctx = need("read", watch=True)):
    from ..reports import overview

    o = overview(x.db)
    ws = workspace(x.db)
    return {k: o[k] for k in ("new_today", "strong_leads", "to_review", "replies", "next_meeting", "last_run_at", "as_of")} | {
        "workspace": ws.name, "paused": ws.emergency_stop, "can_pause": "agents" in x.permissions}


@router.post("/watch/pause")
def watch_pause(x: Ctx = need("agents", watch=True)):
    """Pausing is allowed from a watch; resuming and sending are not. The
    answer is the server's confirmation."""
    return stop(x, True)


# ---- Workspaces ----


def zone(v: str | None) -> str | None:
    if v is not None and v not in available_timezones():
        raise ValueError("Unknown time zone")
    return v


class NewWorkspace(Body):
    name: Text
    timezone: str = "Asia/Jakarta"
    _tz = field_validator("timezone")(zone)


@router.post("/workspaces", status_code=201)
def new_workspace(body: NewWorkspace, c: Caller = Depends(person)):
    return {"id": accounts.create_workspace(c.user, body.name, body.timezone)}


@router.get("/workspace")
def get_workspace(x: Ctx = need("read")):
    ws = workspace(x.db)
    r = rights(x.db, ws.id)
    return view(ws) | {"platform_stop": stopped(x.db), "plan": r.plan.code, "plan_live": r.plan.live_outbound,
                       "platform_live": settings().outbound_live and bool(flag(x.db, "live_outbound").get("on"))}


class EditWorkspace(Body):
    name: Text | None = None
    timezone: str | None = None
    mode: Literal["research_only", "draft", "assisted", "autonomous"] | None = None
    daily_send_quota: int | None = Field(None, ge=0, le=50)
    confirm: str | None = None
    _tz = field_validator("timezone")(zone)


@router.patch("/workspace")
def edit_workspace(body: EditWorkspace, x: Ctx = need("settings")):
    ws = workspace(x.db)
    if body.mode == "autonomous" and body.confirm != "AUTONOMOUS":
        raise Problem(422, "confirm_required", "Type AUTONOMOUS to allow campaigns to approve drafts on their own.")
    changes = body.model_dump(exclude_none=True, exclude={"confirm"})
    for k, v in changes.items():
        setattr(ws, k, v)
    audit(x.db, x.user, "workspace_changed", **changes)
    return view(ws)


def stop(x: Ctx, on: bool) -> dict:
    ws = workspace(x.db)
    ws.emergency_stop = on
    cancelled = halt_outbound(x.db, x.tenant, "emergency_stop") if on else 0
    audit(x.db, x.user, "emergency_stop" if on else "emergency_stop_lifted", cancelled=cancelled, by=x.kind)
    return {"paused": on, "cancelled": cancelled, "acknowledged_at": now()}


class Switch(Body):
    on: bool


@router.post("/workspace/emergency-stop")
def emergency_stop(body: Switch, x: Ctx = need("agents")):
    return stop(x, body.on)


@router.get("/members")
def members(x: Ctx = need("read")):
    rows = x.db.execute(select(User.id, User.name, User.email, Membership.role)
                        .join(Membership, Membership.user_id == User.id).order_by(Membership.created_at))
    waiting = x.db.scalars(select(Invitation).where(Invitation.accepted_at.is_(None), Invitation.expires_at > now()))
    used, top = accounts.seats(x.db, x.tenant)
    return {"items": [dict(r._mapping) for r in rows], "invitations": [view(i) for i in waiting],
            "seats": {"used": used, "limit": top}}


RoleName = Literal["owner", "manager", "operator", "compliance", "viewer"]


class Invite(Body):
    email: EmailStr
    role: RoleName


@router.post("/members/invite", status_code=201)
def invite(body: Invite, x: Ctx = need("members")):
    return accounts.invite(x.db, body.email, body.role, x.user)


@router.delete("/invitations/{iid}")
def uninvite(iid: UUID, x: Ctx = need("members")):
    x.db.delete(one(x.db, Invitation, iid, "Invitation"))
    return {}


class ChangeRole(Body):
    role: RoleName


@router.patch("/members/{user}")
def member_role(user: UUID, body: ChangeRole, x: Ctx = need("members")):
    accounts.change_role(x.db, user, body.role, x.user)
    return {}


@router.delete("/members/{user}")
def member_remove(user: UUID, x: Ctx = need("members")):
    accounts.change_role(x.db, user, None, x.user)
    return {}


@router.get("/usage")
def usage(x: Ctx = need("read")):
    return budget.summary(x.db, x.tenant)


