"""Approval, the policy gate and hand-over to a mail provider.

A message row is reserved with a unique key before anything leaves. The state
DISPATCHING is stored first; if the process dies there, the outcome is
UNCERTAIN and a person or a provider event settles it. It is never sent again.
"""

import re
import smtplib
import socket
import ssl
from collections.abc import Callable
from dataclasses import asdict
from datetime import timedelta
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import dns.exception
import dns.resolver
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from . import drafting, policy
from .config import settings
from .db import lock, now, system_tx, tenant_tx
from .errors import Problem, missing
from .governance import audit, flag, rights, stopped, workspace
from .jobs import enqueue
from .models import (
    Approval,
    Business,
    Campaign,
    Company,
    CompanySource,
    Contact,
    ContactPermission,
    Country,
    CountryPolicy,
    Draft,
    EmailAccount,
    EmailEvent,
    FollowUp,
    Industry,
    Message,
    PolicyDecision,
    Suppression,
)
from .netfetch import Unreachable, public_address, resolve
from .security import address_hash, read_unsubscribe, unseal, unsubscribe_token

# ---- Facts for the policy engine ----


def current_policy(db: Session, country: str | None) -> CountryPolicy | None:
    return db.scalar(
        select(CountryPolicy).where(CountryPolicy.country == country, CountryPolicy.enabled)
        .order_by(CountryPolicy.reviewed_at.desc()).limit(1)
    ) if country else None


def suppressed(db: Session, address: str) -> bool:
    return bool(db.scalar(select(Suppression.id).where(Suppression.address_hash == address_hash(address)).limit(1)))


def suppress(db: Session, address: str, reason: str, everywhere: bool = False) -> None:
    from sqlalchemy.dialects.postgresql import insert

    db.execute(
        insert(Suppression).values(
            id=uuid4(), tenant_id=None if everywhere else db.info["tenant"],
            address_hash=address_hash(address), reason=reason,
        ).on_conflict_do_nothing()
    )


def is_live(db: Session, account: EmailAccount) -> bool:
    return account.kind == "smtp"


def facts_for(db: Session, draft: Draft, needs_approval: bool = True) -> tuple[policy.Facts, str]:
    ws = workspace(db)
    business = db.scalar(select(Business))
    company = db.get_one(Company, draft.company_id)
    contact = db.get_one(Contact, draft.contact_id)
    campaign = db.get_one(Campaign, draft.campaign_id)
    account = db.get_one(EmailAccount, draft.email_account_id)
    country = db.get(Country, company.country) if company.country else None
    rule = current_policy(db, company.country)
    source = db.get_one(CompanySource, contact.source_id)
    industry = db.scalar(select(Industry).where(Industry.code == company.industry).limit(1)) if company.industry else None
    approval = db.scalar(
        select(Approval).where(Approval.draft_id == draft.id, Approval.revoked_at.is_(None))
        .order_by(Approval.created_at.desc()).limit(1)
    )
    h = address_hash(contact.value)
    permission = db.scalar(
        select(ContactPermission.id).where(
            ContactPermission.address_hash == h,
            or_(ContactPermission.expires_at.is_(None), ContactPermission.expires_at > now()),
        ).limit(1)
    )
    day = now().astimezone(ZoneInfo(ws.timezone)).replace(hour=0, minute=0, second=0, microsecond=0)
    sent_today = db.scalar(
        select(func.count()).select_from(Message).where(
            Message.direction == "out", Message.sent_at >= day, Message.state.in_(["SENT", "UNCERTAIN", "DISPATCHING"])
        )
    )
    outgoing = select(Message.id).where(
        Message.company_id == company.id, Message.direction == "out",
        Message.state.in_(["SENT", "UNCERTAIN", "DISPATCHING"]), Message.draft_id != draft.id,
    )
    if draft.follow_up_of:
        outgoing = outgoing.join(Draft, Draft.id == Message.draft_id).where(Draft.follow_up_of.is_not(None))
    ours = {str(s) for s in db.scalars(select(CompanySource.id).where(CompanySource.company_id == company.id))}
    live = is_live(db, account)
    version = rule.version if rule else ""
    checks = account.checks or {}
    f = policy.Facts(
        now=now(), live=live, global_stop=stopped(db), tenant_stop=ws.emergency_stop,
        tenant_active=ws.status == "active", mode=ws.mode,
        live_platform=settings().outbound_live and bool(flag(db, "live_outbound").get("on")),
        live_tenant=ws.live_outbound, plan_live=rights(db, ws.id).plan.live_outbound,
        legal_name=business.legal_name if business else "", postal_address=business.postal_address if business else "",
        sender_verified=account.verified_at is not None, sender_healthy=account.healthy,
        domain_checks_ok=bool(checks.get("ok")) and str(checks.get("at", "")) > (now() - timedelta(days=7)).isoformat(),
        campaign_status=campaign.status, campaign_autonomous=campaign.autonomous,
        country=company.country, recipient_tz=country.timezone if country else None,
        recipient_type=contact.recipient_type,
        rule=policy.Rule(rule.version, rule.enabled, rule.recipient_types, rule.requires_permission,
                         rule.window_start, rule.window_end, rule.weekdays_only, rule.expires_at,
                         rule.sandbox_only) if rule else None,
        has_permission=bool(permission), regulated=bool(industry and industry.regulated),
        public_body=bool(industry and industry.public_body),
        regulated_reviewed=bool(db.scalar(
            select(PolicyDecision.id).where(PolicyDecision.draft_id == draft.id, PolicyDecision.moment == "regulated",
                                            PolicyDecision.outcome == "ALLOW").limit(1))),
        source_current=source.expires_at > now(),
        suppressed=suppressed(db, contact.value),
        replied=bool(db.scalar(select(Message.id).where(
            Message.company_id == company.id, Message.direction == "in",
            Message.category.is_distinct_from("out_of_office")).limit(1))),
        already_contacted=bool(db.scalar(outgoing.limit(1))),
        sent_today=sent_today or 0, daily_quota=ws.daily_send_quota,
        approval_hash=approval.content_hash if approval else None,
        approval_policy=approval.policy_version if approval else None,
        approval_automatic=bool(approval and approval.automatic),
        content_hash=policy.content_hash(contact.value, account.from_email, draft.subject, draft.body,
                                         str(campaign.id), version),
        provenance_ok=bool(draft.facts) and all(x.get("source_id") in ours for x in draft.facts),
        needs_approval=needs_approval,
    )
    return f, version


def decide(db: Session, draft: Draft, moment: str, needs_approval: bool = True) -> policy.Decision:
    f, version = facts_for(db, draft, needs_approval)
    d = policy.evaluate(f)
    db.add(PolicyDecision(tenant_id=draft.tenant_id, draft_id=draft.id, moment=moment, outcome=d.outcome,
                          reason=d.reason, checks=d.rows(), policy_version=version))
    return d


# ---- Drafts ----


def revoke(db: Session, draft: Draft) -> None:
    """Any edit ends the approval and takes back a message that has not left."""
    for a in db.scalars(select(Approval).where(Approval.draft_id == draft.id, Approval.revoked_at.is_(None))):
        a.revoked_at = now()
    for m in db.scalars(select(Message).where(Message.draft_id == draft.id, Message.state == "RESERVED").with_for_update()):
        m.state, m.error = "CANCELLED", "edited"
    draft.status = "pending"


def approve(db: Session, draft: Draft, user: UUID | None, automatic: bool = False) -> policy.Decision:
    if draft.status not in ("pending", "approved"):
        raise Problem(409, "wrong_state", "Only a pending draft can be approved.")
    d = decide(db, draft, "approve", needs_approval=False)
    if d.outcome == policy.BLOCK:
        raise Problem(422, "policy_blocked", d.detail, reason=d.reason, checks=d.rows())
    f, version = facts_for(db, draft)
    revoke(db, draft)
    db.add(Approval(tenant_id=draft.tenant_id, draft_id=draft.id, content_hash=f.content_hash,
                    policy_version=version, approved_by=user, automatic=automatic))
    draft.status = "approved"
    db.flush()
    audit(db, user or "agent:compliance", "draft_approved", draft.id, automatic=automatic, policy=version)
    from .crm import move

    move(db, db.get_one(Company, draft.company_id), "APPROVED")
    return d


def schedule_send(db: Session, draft: Draft, actor: str) -> tuple[Message, policy.Decision]:
    """Reserves the one message this draft version may become."""
    key = f"draft:{draft.id}:v{draft.version}"
    lock(db, "send", draft.id)
    old = db.scalar(select(Message).where(Message.idempotency_key == key))
    if old and old.state != "CANCELLED":
        d = policy.Decision("ALLOW", detail="Already accepted.")
        return old, d
    d = decide(db, draft, "schedule")
    if d.outcome == policy.BLOCK:
        raise Problem(422, "policy_blocked", d.detail, reason=d.reason, checks=d.rows())
    account = db.get_one(EmailAccount, draft.email_account_id)
    contact = db.get_one(Contact, draft.contact_id)
    if old:
        m = old
        m.state, m.error, m.not_before = "RESERVED", None, d.not_before
    else:
        m = Message(id=uuid4(), tenant_id=draft.tenant_id, company_id=draft.company_id, draft_id=draft.id,
                    email_account_id=account.id, delivery="live" if is_live(db, account) else "sandbox",
                    idempotency_key=key, address=contact.value, subject=draft.subject, body=draft.body,
                    not_before=d.not_before)
        db.add(m)
    db.flush()
    enqueue(db, "delivery", f"send:{m.id}:{uuid4().hex if old else 1}", company=draft.company_id,
            input={"message": str(m.id)}, not_before=d.not_before, max_attempts=5)
    audit(db, actor, "message_scheduled", m.id, delivery=m.delivery)
    from .crm import move

    move(db, db.get_one(Company, draft.company_id), "SCHEDULED")
    return m, d


# ---- Providers ----


class Rejected(Exception):
    """The provider said no before accepting. Nothing was delivered."""


class Sandbox:
    """Delivers to nobody. It has no network code."""

    def send(self, account, mail: EmailMessage) -> str:
        return "sandbox-" + uuid4().hex


class _PublicSmtp(smtplib.SMTP):
    """Connects only to a public address, resolved and checked once."""

    allowed = staticmethod(public_address)

    def _get_socket(self, host, port, timeout):
        found = resolve(host, port)
        if not found or not all(self.allowed(a) for a in found):
            raise OSError("not a public address")
        return socket.create_connection((found[0], port), timeout, self.source_address)


class Smtp:
    client: type[smtplib.SMTP] = _PublicSmtp
    secure = True

    def __init__(self):
        if not settings().outbound_live:
            raise Rejected("Real email is switched off on this server")

    def send(self, account: EmailAccount, mail: EmailMessage) -> str:
        password = unseal(account.sealed_password or "", f"email:{account.id}")
        try:
            server = self.client(account.host, account.port, timeout=20)
        except (OSError, Unreachable, smtplib.SMTPException) as e:
            raise Rejected(type(e).__name__) from e
        with server:
            try:
                if self.secure:
                    server.starttls(context=ssl.create_default_context())
                    server.login(account.username or "", password)
            except (smtplib.SMTPException, OSError) as e:
                raise Rejected(type(e).__name__) from e
            try:
                server.send_message(mail)
            except (smtplib.SMTPRecipientsRefused, smtplib.SMTPSenderRefused, smtplib.SMTPDataError) as e:
                raise Rejected(type(e).__name__) from e
            # Any other error here is unclear on purpose: it may have been accepted.
        return mail["Message-ID"].strip("<>")


def provider(message: Message):
    return Smtp() if message.delivery == "live" else Sandbox()


def build(message: Message, account: EmailAccount, business: Business, language: str) -> EmailMessage:
    link = f"{settings().origin}/unsubscribe/{unsubscribe_token(message.id, message.tenant_id)}"
    mail = EmailMessage()
    mail["From"] = formataddr((account.from_name, account.from_email))
    mail["To"] = message.address
    mail["Subject"] = message.subject
    if account.reply_to:
        mail["Reply-To"] = account.reply_to
    mail["Message-ID"] = make_msgid(idstring=message.id.hex, domain=account.from_email.partition("@")[2])
    mail["List-Unsubscribe"] = f"<{settings().origin}/v1/unsubscribe/{link.rsplit('/', 1)[1]}>"
    mail["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    mail.set_content(message.body + "\n\n-- \n"
                     + drafting.footer(language, business.legal_name, business.postal_address, link))
    return mail


def dispatch(tenant: UUID, message_id: UUID, get_provider: Callable = provider) -> str:
    """Rechecks everything, stores DISPATCHING, and only then hands over."""
    from .agents import Blocked, Cancelled, Defer
    from .crm import move

    with tenant_tx(tenant) as db:
        lock(db, "quota", tenant)  # Two workers must not both take the last place.
        m = db.scalar(select(Message).where(Message.id == message_id).with_for_update())
        if not m:
            raise Cancelled("missing")
        if m.state == "DISPATCHING":
            # An earlier attempt died between hand-over and answer.
            m.state, m.error = "UNCERTAIN", "worker_lost"
            audit(db, "agent:delivery", "message_uncertain", m.id)
            return m.state
        if m.state != "RESERVED":
            return m.state
        draft = db.get_one(Draft, m.draft_id)
        d = decide(db, draft, "dispatch")
        if d.outcome == policy.DEFER:
            m.not_before = d.not_before
            until = d.not_before
        elif d.outcome == policy.BLOCK:
            m.state, m.error = "BLOCKED", d.reason
            move(db, db.get_one(Company, m.company_id), "POLICY_BLOCKED")
            until = None
        else:
            account = db.get_one(EmailAccount, m.email_account_id)
            mail = build(m, account, db.scalar(select(Business)), draft.language)
            m.state, m.sent_at, m.provider_id = "DISPATCHING", now(), mail["Message-ID"].strip("<>")
            db.flush()
            db.expunge_all()
    if d.outcome == policy.DEFER:
        raise Defer("local_time", until)
    if d.outcome == policy.BLOCK:
        raise Blocked(d.reason)

    state, error, pid = "SENT", None, None
    try:
        pid = get_provider(m).send(account, mail)
    except Rejected as e:
        state, error = "FAILED", str(e)[:200]
    except Exception as e:  # noqa: BLE001
        state, error = "UNCERTAIN", type(e).__name__
    with tenant_tx(tenant) as db:
        m = db.scalar(select(Message).where(Message.id == message_id).with_for_update())
        if m.state != "DISPATCHING":  # A provider event was faster.
            return m.state
        m.state, m.error = state, error
        m.provider_id = pid or m.provider_id
        db.add(EmailEvent(tenant_id=tenant, message_id=m.id, kind=state.lower(), data={}))
        audit(db, "agent:delivery", "message_" + state.lower(), m.id, delivery=m.delivery)
        if state in ("SENT", "UNCERTAIN"):
            db.get_one(Draft, m.draft_id).status = "sent"
        if state == "SENT":
            after_sent(db, m)
        return m.state


def business_days(start, days: int):
    d = start
    while days:
        d += timedelta(days=1)
        days -= d.weekday() < 5
    return d


def after_sent(db: Session, m: Message) -> None:
    from .crm import move

    company = db.get_one(Company, m.company_id)
    move(db, company, "CONTACTED")
    draft = db.get_one(Draft, m.draft_id)
    campaign = db.get_one(Campaign, draft.campaign_id)
    # One follow-up at most, and only for a first message.
    if campaign.follow_up and not draft.follow_up_of:
        due = business_days(now(), 5)
        db.add(FollowUp(tenant_id=m.tenant_id, message_id=m.id, company_id=m.company_id, due_at=due))
        enqueue(db, "followup", f"followup:{m.id}", company=m.company_id, input={"message": str(m.id)}, not_before=due)


def cancel_follow_ups(db: Session, company: UUID, reason: str) -> None:
    for f in db.scalars(select(FollowUp).where(FollowUp.company_id == company, FollowUp.state == "WAITING")):
        f.state, f.reason = "CANCELLED", reason
    for m in db.scalars(select(Message).where(Message.company_id == company, Message.state == "RESERVED").with_for_update()):
        m.state, m.error = "CANCELLED", reason


def reconcile(db: Session, m: Message, delivered: bool, actor: str) -> None:
    if m.state != "UNCERTAIN":
        raise Problem(409, "wrong_state", "Only a message with an unclear outcome can be settled.")
    m.state, m.error = ("SENT", None) if delivered else ("FAILED", "not_delivered")
    audit(db, actor, "message_reconciled", m.id, delivered=delivered)
    if delivered:
        after_sent(db, m)


# ---- What comes back ----


def email_event(db: Session, m: Message, kind: str, data: dict) -> None:
    from .crm import move

    db.add(EmailEvent(tenant_id=m.tenant_id, message_id=m.id, kind=kind, data=data))
    company = db.get_one(Company, m.company_id)
    if kind == "delivered" and m.state in ("DISPATCHING", "UNCERTAIN"):
        m.state, m.error = "SENT", None
        after_sent(db, m)
    if kind in ("bounce", "complaint"):
        suppress(db, m.address, kind)
        cancel_follow_ups(db, m.company_id, kind)
        move(db, company, "BOUNCED" if kind == "bounce" else "OPTED_OUT")
        audit(db, "provider", "email_" + kind, m.id)
        since = now() - timedelta(days=30)
        sent = db.scalar(select(func.count()).select_from(Message).where(
            Message.email_account_id == m.email_account_id, Message.sent_at >= since)) or 0
        db.flush()
        bad = db.scalar(select(func.count()).select_from(EmailEvent).join(Message, Message.id == EmailEvent.message_id)
                        .where(Message.email_account_id == m.email_account_id, EmailEvent.kind == kind,
                               EmailEvent.created_at >= since)) or 0
        # Stop early: one complaint in a small sender's life is already a lot.
        if (kind == "complaint" and bad >= 2) or (kind == "bounce" and bad >= 3 and bad / max(sent, 1) > 0.05):
            db.get_one(EmailAccount, m.email_account_id).healthy = False
            audit(db, "policy", "sender_paused", m.email_account_id, kind=kind)


def unsubscribe(token: str) -> bool:
    ids = read_unsubscribe(token)
    if not ids:
        return False
    message_id, tenant = ids
    with system_tx() as db:
        exists = db.scalar(select(Message.id).where(Message.id == message_id, Message.tenant_id == tenant))
    if not exists:
        return False
    with tenant_tx(tenant) as db:
        from .crm import move

        m = db.get_one(Message, message_id)
        suppress(db, m.address, "unsubscribe")
        cancel_follow_ups(db, m.company_id, "opted_out")
        move(db, db.get_one(Company, m.company_id), "OPTED_OUT")
        audit(db, "recipient", "unsubscribed", m.id)
    return True


# ---- Sender verification ----


def txt(name: str) -> list[str]:
    try:
        answers = dns.resolver.resolve(name, "TXT", lifetime=6)
        return [b"".join(r.strings).decode("utf-8", "replace") for r in answers]
    except dns.exception.DNSException:
        return []


def owns_domain(domain: str, token: str) -> bool:
    """The owner of the domain has published our token."""
    return bool(token) and f"prospectra-verify={token}" in txt(domain)


def domain_checks(domain: str, selector: str | None) -> dict:
    """SPF, DKIM and DMARC as published in DNS right now."""
    get = txt
    spf = [r for r in get(domain) if r.lower().startswith("v=spf1")]
    dmarc = [r for r in get("_dmarc." + domain) if r.lower().startswith("v=dmarc1")]
    dkim = [r for r in get(f"{selector}._domainkey.{domain}")] if selector and re.fullmatch(r"[\w-]{1,63}", selector) else []
    out = {
        "spf": len(spf) == 1 and "+all" not in spf[0].lower(),
        "dkim": any(re.search(r"\bp=[A-Za-z0-9+/]{20,}", r) for r in dkim),
        "dmarc": len(dmarc) == 1 and bool(re.search(r"\bp=(none|quarantine|reject)", dmarc[0], re.I)),
    }
    return {**out, "ok": all(out.values()), "at": now().isoformat()}


def decision_view(d: policy.Decision) -> dict:
    return {"outcome": d.outcome, "reason": d.reason, "detail": d.detail,
            "not_before": d.not_before, "checks": [asdict(c) for c in d.checks]}


def draft_or_404(db: Session, draft_id: UUID, for_update: bool = False) -> Draft:
    q = select(Draft).where(Draft.id == draft_id)
    d = db.scalar(q.with_for_update() if for_update else q)
    if not d:
        raise missing("Draft")
    return d
