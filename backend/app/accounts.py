"""Accounts, sign-in with Google or Apple, workspaces and members."""

import smtplib
import ssl
from datetime import timedelta
from email.message import EmailMessage
from functools import lru_cache
from uuid import UUID, uuid4

import httpx
import jwt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .db import lock, now, system_tx, tenant_tx
from .errors import Problem, missing
from .governance import audit, rights
from .models import (
    AccountToken,
    Business,
    EmailAccount,
    Invitation,
    LoginSession,
    Membership,
    User,
    Workspace,
)
from .scheduler import install
from .security import check_password, digest, hash_password, new_token

ISSUERS = {
    "google": (("https://accounts.google.com", "accounts.google.com"), "https://www.googleapis.com/oauth2/v3/certs"),
    "apple": (("https://appleid.apple.com",), "https://appleid.apple.com/auth/keys"),
}


def send_mail(to: str, subject: str, text: str) -> None:
    """Account mail only (verification, reset, invitation)."""
    s = settings()
    if not s.mail_ready:
        raise Problem(503, "mail_unavailable", "This server cannot send account email yet.")
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = s.mail_from, to, subject
    m.set_content(text)
    with smtplib.SMTP(s.mail_host, s.mail_port, timeout=15) as server:
        server.starttls(context=ssl.create_default_context())
        if s.mail_user:
            server.login(s.mail_user, s.mail_password)
        server.send_message(m)


def hand_out(to: str, subject: str, path: str, token: str) -> dict:
    """Mails the link. Outside production, with no mail server, the token is
    returned instead so that the flow can be tried."""
    s = settings()
    if s.mail_ready:
        send_mail(to, subject, f"Open this link to continue:\n\n{s.origin}{path}{token}\n\n"
                               "If you did not ask for this, you can ignore this email.")
        return {}
    if s.env == "production":
        raise Problem(503, "mail_unavailable", "This server cannot send account email yet.")
    return {"development_token": token}


def _token(db: Session, user: UUID, purpose: str, life: timedelta) -> str:
    t = new_token()
    db.add(AccountToken(user_id=user, purpose=purpose, token_hash=digest(t), expires_at=now() + life))
    return t


def _use(db: Session, token: str, purpose: str) -> User:
    row = db.scalar(select(AccountToken).where(
        AccountToken.token_hash == digest(token), AccountToken.purpose == purpose,
        AccountToken.used_at.is_(None), AccountToken.expires_at > now()).with_for_update())
    if not row:
        raise Problem(400, "link_expired", "This link has expired or was already used. Ask for a new one.")
    row.used_at = now()
    return db.get_one(User, row.user_id)


def register(email: str, password: str, name: str, locale: str) -> dict:
    email = email.lower()
    if not settings().signup_open:
        raise Problem(403, "signup_closed", "New accounts are by invitation only.")
    with system_tx() as db:
        lock(db, "email", email)
        u = db.scalar(select(User).where(User.email == email))
        if u:
            # The same answer as for a new address; the owner is told by email.
            if settings().mail_ready:
                send_mail(email, "You already have an account", f"Sign in or reset your password: {settings().origin}")
            return {}
        u = User(id=uuid4(), email=email, name=name.strip(), password_hash=hash_password(password), locale=locale)
        db.add(u)
        db.flush()
        token = _token(db, u.id, "verify", timedelta(hours=24))
    return hand_out(email, "Confirm your email address", "/verify#", token)


def verify(token: str) -> UUID:
    with system_tx() as db:
        u = _use(db, token, "verify")
        u.verified_at = now()
        return u.id


def login(email: str, password: str) -> UUID:
    with system_tx() as db:
        u = db.scalar(select(User).where(User.email == email.lower()))
        if not check_password(u.password_hash if u else None, password) or u.disabled:
            raise Problem(401, "wrong_login", "The email address or password is not correct.")
        if not u.verified_at:
            raise Problem(403, "not_verified", "Confirm your email address first.")
        return u.id


def forgot(email: str) -> dict:
    with system_tx() as db:
        u = db.scalar(select(User).where(User.email == email.lower()))
        if not u or u.disabled:
            return {}
        token = _token(db, u.id, "reset", timedelta(hours=1))
    return hand_out(u.email, "Choose a new password", "/reset#", token)


def reset(token: str, password: str) -> None:
    with system_tx() as db:
        u = _use(db, token, "reset")
        u.password_hash = hash_password(password)
        u.verified_at = u.verified_at or now()
        # Whoever knew the old password is signed out everywhere.
        for s in db.scalars(select(LoginSession).where(LoginSession.user_id == u.id)):
            db.delete(s)


# ---- Google and Apple ----


@lru_cache
def _keys(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True, timeout=8)


def signing_key(provider: str, token: str):
    try:
        return _keys(ISSUERS[provider][1]).get_signing_key_from_jwt(token).key
    except (jwt.PyJWTError, httpx.HTTPError) as e:
        raise Problem(401, "wrong_login", "This sign-in could not be checked.") from e


def identity(provider: str, token: str, nonce: str) -> tuple[str, str | None, str]:
    """(subject, verified email, name) from a provider's ID token."""
    ids = getattr(settings(), f"{provider}_client_ids", "") if provider in ISSUERS else ""
    audience = [x.strip() for x in ids.split(",") if x.strip()]
    if not audience:
        raise Problem(404, "provider_off", "This sign-in method is not configured.")
    try:
        c = jwt.decode(token, signing_key(provider, token), algorithms=["RS256"], audience=audience,
                       options={"require": ["exp", "iat", "aud", "iss", "sub"]})
    except jwt.PyJWTError as e:
        raise Problem(401, "wrong_login", "This sign-in could not be checked.") from e
    if c["iss"] not in ISSUERS[provider][0] or not nonce or c.get("nonce") != nonce:
        raise Problem(401, "wrong_login", "This sign-in could not be checked.")
    ok = c.get("email_verified") in (True, "true")
    return c["sub"], (c.get("email") or "").lower() if ok else None, str(c.get("name") or "")


def oidc_login(provider: str, token: str, nonce: str) -> UUID:
    sub, email, name = identity(provider, token, nonce)
    column = getattr(User, provider + "_sub")
    with system_tx() as db:
        u = db.scalar(select(User).where(column == sub))
        if not u:
            if not email:
                raise Problem(422, "email_missing", "The provider did not share a verified email address.")
            lock(db, "email", email)
            if db.scalar(select(User.id).where(User.email == email)):
                # Joining accounts by address alone would let one take over the other.
                raise Problem(409, "link_first", "Sign in with your password, then connect this method in Settings.")
            invited = db.scalar(select(Invitation.id).where(
                Invitation.email == email, Invitation.accepted_at.is_(None), Invitation.expires_at > now()).limit(1))
            if not settings().signup_open and not invited:
                raise Problem(403, "signup_closed", "New accounts are by invitation only.")
            u = User(id=uuid4(), email=email, name=name, verified_at=now(), **{provider + "_sub": sub})
            db.add(u)
        if u.disabled:
            raise Problem(401, "wrong_login", "This account is disabled.")
        return u.id


def link(user: UUID, provider: str, token: str, nonce: str) -> None:
    sub, _, _ = identity(provider, token, nonce)
    with system_tx() as db:
        other = db.scalar(select(User.id).where(getattr(User, provider + "_sub") == sub))
        if other and other != user:
            raise Problem(409, "already_linked", "This sign-in belongs to another account.")
        setattr(db.get_one(User, user), provider + "_sub", sub)


# ---- Workspaces and members ----


def create_workspace(user: UUID, name: str, timezone: str) -> UUID:
    tenant = uuid4()
    with system_tx() as db:
        lock(db, "workspaces", user)
        owned = db.scalar(select(func.count()).select_from(Membership).where(
            Membership.user_id == user, Membership.role == "owner"))
        if owned >= 5:
            raise Problem(409, "too_many_workspaces", "One account can own five workspaces.")
        db.add(Workspace(id=tenant, name=name, timezone=timezone))
        db.flush()
        db.add(Membership(tenant_id=tenant, user_id=user, role="owner"))
    with tenant_tx(tenant) as db:
        u = db.get_one(User, user)
        # Every workspace can try the flow at once. This sender reaches nobody.
        db.add(EmailAccount(tenant_id=tenant, kind="sandbox", from_name=u.name or name,
                            from_email=f"sandbox@{tenant.hex[:12]}.example", verified_at=now(), checks={}))
        install(db, tenant)
        audit(db, user, "workspace_created", tenant)
    return tenant


def seats(db: Session, tenant: UUID) -> tuple[int, int]:
    used = db.scalar(select(func.count()).select_from(Membership)) or 0
    open_ = db.scalar(select(func.count()).select_from(Invitation).where(
        Invitation.accepted_at.is_(None), Invitation.expires_at > now())) or 0
    return used + open_, rights(db, tenant).plan.seats


def invite(db: Session, email: str, role: str, actor: UUID) -> dict:
    tenant = db.info["tenant"]
    lock(db, "seats", tenant)
    taken, top = seats(db, tenant)
    if taken >= top:
        raise Problem(402, "seats_used", f"Your plan includes {top} seat(s).")
    t = new_token()
    db.add(Invitation(tenant_id=tenant, email=email.lower(), role=role, token_hash=digest(t),
                      expires_at=now() + timedelta(days=7)))
    audit(db, actor, "member_invited", role=role)
    return hand_out(email, "You are invited to Prospectra", "/invite#", t)


def accept_invite(token: str, password: str | None, name: str, user: UUID | None) -> tuple[UUID, UUID]:
    """Joins the workspace. The link proves the address, so a new person gets
    a verified account; a known one must already be signed in."""
    with system_tx() as db:
        inv = db.scalar(select(Invitation).where(Invitation.token_hash == digest(token), Invitation.accepted_at.is_(None),
                                                 Invitation.expires_at > now()).with_for_update())
        if not inv:
            raise Problem(400, "link_expired", "This invitation has expired or was already used.")
        lock(db, "email", inv.email)
        u = db.scalar(select(User).where(User.email == inv.email))
        if u and u.id != user:
            raise Problem(409, "sign_in_first", "Sign in with this email address, then open the invitation again.")
        if not u:
            if not password:
                raise Problem(422, "password_required", "Choose a password.")
            u = User(id=uuid4(), email=inv.email, name=name.strip(), password_hash=hash_password(password), verified_at=now())
            db.add(u)
            db.flush()
        if not db.scalar(select(Membership.id).where(Membership.tenant_id == inv.tenant_id, Membership.user_id == u.id)):
            db.add(Membership(tenant_id=inv.tenant_id, user_id=u.id, role=inv.role))
        inv.accepted_at = now()
        audit(db, u.id, "member_joined", u.id, tenant=inv.tenant_id)
        return u.id, inv.tenant_id


def change_role(db: Session, member: UUID, role: str | None, actor: UUID) -> None:
    """role None removes the member. A workspace always keeps an owner."""
    lock(db, "owners", db.info["tenant"])
    m = db.scalar(select(Membership).where(Membership.user_id == member))
    if not m:
        raise missing("Member")
    if m.role == "owner" and role != "owner":
        others = db.scalar(select(func.count()).select_from(Membership).where(
            Membership.role == "owner", Membership.user_id != member))
        if not others:
            raise Problem(409, "last_owner", "Give another person the owner role first.")
    if role:
        m.role = role
    else:
        db.delete(m)
    audit(db, actor, "member_changed" if role else "member_removed", member, role=role)


def business_token(db: Session) -> str:
    b = db.scalar(select(Business))
    if not b:
        raise Problem(409, "business_missing", "Describe your business first.")
    b.domain_token = b.domain_token or new_token()[:24]
    return b.domain_token
