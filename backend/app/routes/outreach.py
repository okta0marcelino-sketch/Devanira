"""Campaigns, drafts, approval, sending and the inbox."""

from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import func, select

from .. import agents, delivery, drafting, inbox, policy
from ..access import Ctx, need
from ..db import now
from ..errors import Problem
from ..governance import audit, workspace
from ..models import (
    Approval,
    Business,
    Campaign,
    CampaignLead,
    Company,
    CompanySource,
    Contact,
    Draft,
    EmailAccount,
    Message,
    PolicyDecision,
    Product,
    Suppression,
)
from .common import Body, Limit, Text, one, page, view

router = APIRouter()


class CampaignIn(Body):
    name: Text
    language: Literal["en", "id"] = "en"
    product_id: UUID | None = None
    email_account_id: UUID | None = None
    follow_up: bool = False
    autonomous: bool = False


def campaign_view(x: Ctx, c: Campaign) -> dict:
    counts = dict(x.db.execute(select(Draft.status, func.count()).where(Draft.campaign_id == c.id).group_by(Draft.status)).all())
    return view(c) | {"drafts": counts}


@router.get("/campaigns")
def campaigns(x: Ctx = need("read")):
    return {"items": [campaign_view(x, c) for c in x.db.scalars(select(Campaign).order_by(Campaign.created_at.desc()))]}


@router.post("/campaigns", status_code=201)
def add_campaign(body: CampaignIn, x: Ctx = need("draft")):
    account = (one(x.db, EmailAccount, body.email_account_id, "Sender") if body.email_account_id
               else x.db.scalar(select(EmailAccount).where(EmailAccount.kind == "sandbox")))
    if body.product_id:
        one(x.db, Product, body.product_id, "Product")
    c = Campaign(id=uuid4(), tenant_id=x.tenant, **body.model_dump(exclude={"email_account_id"}), email_account_id=account.id)
    x.db.add(c)
    x.db.flush()
    audit(x.db, x.user, "campaign_created", c.id)
    return campaign_view(x, c)


def preflight(x: Ctx, c: Campaign) -> list[dict]:
    b = x.db.scalar(select(Business))
    account = x.db.get(EmailAccount, c.email_account_id) if c.email_account_id else None
    active = x.db.scalar(select(func.count()).select_from(Product).where(Product.active))
    return [
        {"check": "sender_identity", "ok": bool(b and b.legal_name.strip() and b.postal_address.strip())},
        {"check": "sender_verified", "ok": bool(account and account.verified_at and account.healthy)},
        {"check": "product", "ok": bool(active)},
        {"check": "mode", "ok": workspace(x.db).mode != "research_only"},
    ]


@router.get("/campaigns/{cid}")
def campaign(cid: UUID, x: Ctx = need("read")):
    c = one(x.db, Campaign, cid, "Campaign")
    return campaign_view(x, c) | {"preflight": preflight(x, c), "sender": view(x.db.get_one(EmailAccount, c.email_account_id))}


@router.post("/campaigns/{cid}/start")
def start(cid: UUID, x: Ctx = need("approve")):
    c = one(x.db, Campaign, cid, "Campaign", lock=True)
    if failed := [p["check"] for p in preflight(x, c) if not p["ok"]]:
        raise Problem(422, "preflight_failed", "Complete the open points first.", missing=failed)
    c.status, c.approved_by, c.approved_at = "running", x.user, now()
    audit(x.db, x.user, "campaign_started", cid, autonomous=c.autonomous)
    return campaign_view(x, c)


@router.post("/campaigns/{cid}/pause")
def pause(cid: UUID, x: Ctx = need("draft")):
    c = one(x.db, Campaign, cid, "Campaign", lock=True)
    c.status = "paused"
    waiting = x.db.scalars(select(Message).join(Draft, Draft.id == Message.draft_id).where(
        Draft.campaign_id == cid, Message.state == "RESERVED").with_for_update(of=Message)).all()
    for m in waiting:
        m.state, m.error = "CANCELLED", "campaign_paused"
    audit(x.db, x.user, "campaign_paused", cid, cancelled=len(waiting))
    return campaign_view(x, c) | {"cancelled": len(waiting)}


@router.get("/campaigns/{cid}/leads")
def campaign_leads(cid: UUID, x: Ctx = need("read")):
    rows = x.db.execute(select(Company.id, Company.name, Company.stage).join(CampaignLead, CampaignLead.company_id == Company.id)
                        .where(CampaignLead.campaign_id == cid).order_by(Company.name))
    return {"items": [dict(r._mapping) for r in rows]}


# ---- Drafts ----


class NewDraft(Body):
    company_id: UUID
    campaign_id: UUID


@router.post("/drafts", status_code=201)
def new_draft(body: NewDraft, x: Ctx = need("draft")):
    if workspace(x.db).mode == "research_only":
        raise Problem(409, "research_only", "Research Only mode does not write drafts.")
    c = one(x.db, Company, body.company_id, "Company", lock=True)
    d = agents.write_draft(x.db, c, one(x.db, Campaign, body.campaign_id, "Campaign"))
    if not d:
        raise Problem(422, "not_enough_evidence",
                      "A draft needs a public business address, an active product and an observation that matches it.")
    from ..crm import move

    move(x.db, c, "DRAFTED")
    audit(x.db, x.user, "draft_created", d.id)
    return {"id": d.id}


@router.get("/drafts")
def drafts(x: Ctx = need("read"), status: str | None = None, limit: Limit = 30, cursor: str | None = None):
    q = select(Draft, Company.name, Company.demo, Draft.created_at.label("_key"), Draft.id.label("_id")).join(Company, Company.id == Draft.company_id)
    if status:
        q = q.where(Draft.status == status)
    return page(x.db, q, Draft.created_at, Draft.id, limit, cursor, lambda r: view(r.Draft, company=r.name, demo=r.demo))


def draft_detail(x: Ctx, d: Draft) -> dict:
    contact = x.db.get_one(Contact, d.contact_id)
    company = x.db.get_one(Company, d.company_id)
    account = x.db.get_one(EmailAccount, d.email_account_id)
    f, version = delivery.facts_for(x.db, d, needs_approval=d.status == "approved")
    ids = [UUID(i["source_id"]) for i in d.facts if i.get("source_id")]
    message = x.db.scalar(select(Message).where(Message.draft_id == d.id, Message.direction == "out").order_by(Message.created_at.desc()).limit(1))
    approval = x.db.scalar(select(Approval).where(Approval.draft_id == d.id, Approval.revoked_at.is_(None)).limit(1))
    b = x.db.scalar(select(Business))
    return view(d) | {
        "company": {"id": company.id, "name": company.name, "country": company.country, "demo": company.demo},
        "recipient": contact.value, "sender": f"{account.from_name} <{account.from_email}>",
        "delivery": "live" if account.kind == "smtp" else "sandbox",
        "policy": delivery.decision_view(policy.evaluate(f)) | {"version": version},
        "footer": drafting.footer(d.language, b.legal_name or "—", b.postal_address or "—", "https://…") if b else "",
        "sources": [view(s) for s in x.db.scalars(select(CompanySource).where(CompanySource.id.in_(ids)))],
        "warnings": drafting.problems(d.subject, d.body, d.subject + d.body), "words": drafting.words(d.body),
        "message": view(message, "body") if message else None, "approval": view(approval) if approval else None,
    }


@router.get("/drafts/{did}")
def draft(did: UUID, x: Ctx = need("read")):
    return draft_detail(x, delivery.draft_or_404(x.db, did))


class EditDraft(Body):
    subject: str = Field(min_length=3, max_length=150, pattern=r"^[^\r\n]+$")
    body: str = Field(min_length=20, max_length=5000)
    version: int


@router.put("/drafts/{did}")
def edit_draft(did: UUID, body: EditDraft, x: Ctx = need("draft")):
    d = delivery.draft_or_404(x.db, did, for_update=True)
    if d.status not in ("pending", "approved"):
        raise Problem(409, "wrong_state", "This draft can no longer be changed.")
    if d.version != body.version:
        raise Problem(409, "changed", "This draft changed in the meantime. Reload it.")
    delivery.revoke(x.db, d)
    d.subject, d.body, d.version, d.origin = body.subject.strip(), body.body.strip(), d.version + 1, "person"
    x.db.flush()
    audit(x.db, x.user, "draft_edited", did, version=d.version)
    return draft_detail(x, d)


class ApproveIn(Body):
    version: int


@router.post("/drafts/{did}/approve")
def approve(did: UUID, body: ApproveIn, x: Ctx = need("approve")):
    d = delivery.draft_or_404(x.db, did, for_update=True)
    if d.version != body.version:
        raise Problem(409, "changed", "This draft changed in the meantime. Read it again before you approve.")
    delivery.approve(x.db, d, x.user)
    return draft_detail(x, d)


@router.post("/drafts/{did}/reject")
def reject(did: UUID, x: Ctx = need("approve")):
    d = delivery.draft_or_404(x.db, did, for_update=True)
    if d.status == "sent":
        raise Problem(409, "wrong_state", "This email has already been sent.")
    delivery.revoke(x.db, d)
    d.status = "rejected"
    audit(x.db, x.user, "draft_rejected", did)
    return {}


@router.post("/drafts/{did}/regulated-review")
def regulated_review(did: UUID, x: Ctx = need("compliance")):
    """A compliance reviewer accepts this one draft to a regulated industry."""
    d = delivery.draft_or_404(x.db, did)
    x.db.add(PolicyDecision(tenant_id=x.tenant, draft_id=d.id, moment="regulated", outcome="ALLOW", reason=str(x.user)))
    audit(x.db, x.user, "regulated_review", did)
    return {}


@router.post("/drafts/{did}/send", status_code=202)
def send(did: UUID, x: Ctx = need("approve")):
    d = delivery.draft_or_404(x.db, did, for_update=True)
    m, decision = delivery.schedule_send(x.db, d, str(x.user))
    return {"message": view(m, "body"), "policy": delivery.decision_view(decision)}


# ---- Messages and inbox ----


@router.post("/messages/{mid}/send", status_code=202)
def resend(mid: UUID, x: Ctx = need("approve")):
    """Idempotent: asks again for the same message and never makes a second one."""
    m = one(x.db, Message, mid, "Message")
    if m.direction != "out" or m.state in ("FAILED", "UNCERTAIN", "BLOCKED"):
        raise Problem(409, "wrong_state", "Settle this message first.", state=m.state)
    m, decision = delivery.schedule_send(x.db, delivery.draft_or_404(x.db, m.draft_id, for_update=True), str(x.user))
    return {"message": view(m, "body"), "policy": delivery.decision_view(decision)}


class Outcome(Body):
    delivered: bool


@router.post("/messages/{mid}/reconcile")
def reconcile(mid: UUID, body: Outcome, x: Ctx = need("approve")):
    m = one(x.db, Message, mid, "Message", lock=True)
    delivery.reconcile(x.db, m, body.delivered, str(x.user))
    return view(m, "body")


class Reply(Body):
    subject: str = Field("", max_length=300)
    body: str = Field(min_length=1, max_length=20_000)


@router.post("/messages/{mid}/simulate-reply", status_code=201)
def simulate(mid: UUID, body: Reply, x: Ctx = need("crm")):
    m = one(x.db, Message, mid, "Message")
    if m.delivery != "sandbox" or m.direction != "out" or m.state != "SENT":
        raise Problem(409, "sandbox_only", "Replies can be simulated for delivered sandbox messages only.")
    return view(inbox.receive(x.db, m, body.subject or "Re: " + m.subject, body.body, m.address))


@router.get("/inbox")
def list_inbox(x: Ctx = need("read"), waiting: bool | None = None, category: str | None = None, limit: Limit = 30, cursor: str | None = None):
    q = select(Message, Company.name, Company.demo, Message.created_at.label("_key"), Message.id.label("_id")).join(
        Company, Company.id == Message.company_id).where(Message.direction == "in")
    if waiting is not None:
        q = q.where(Message.handled_at.is_(None) if waiting else Message.handled_at.is_not(None))
    if category:
        q = q.where(Message.category == category)
    return page(x.db, q, Message.created_at, Message.id, limit, cursor, lambda r: view(r.Message, company=r.name, demo=r.demo))


@router.get("/inbox/{mid}")
def conversation(mid: UUID, x: Ctx = need("read")):
    m = one(x.db, Message, mid, "Message")
    c = x.db.get_one(Company, m.company_id)
    return {"message": view(m), "company": view(c), "thread": [view(t) for t in inbox.thread(x.db, c.id)]}


@router.post("/inbox/{mid}/handled")
def handled(mid: UUID, x: Ctx = need("crm")):
    inbox.handled(x.db, one(x.db, Message, mid, "Message"), str(x.user))
    return {}


class Reclassify(Body):
    category: Literal["interested", "pricing", "proposal", "meeting", "partnership", "information", "not_interested",
                      "unsubscribe", "out_of_office"]


@router.patch("/inbox/{mid}")
def reclassify(mid: UUID, body: Reclassify, x: Ctx = need("crm")):
    m = one(x.db, Message, mid, "Message", lock=True)
    if m.direction != "in" or m.category in ("unsubscribe", "bounce"):
        raise Problem(409, "wrong_state", "An opt-out or bounce cannot be changed.")
    m.category = body.category
    if body.category == "unsubscribe":
        c = x.db.get_one(Company, m.company_id)
        for a in {m.address, *x.db.scalars(select(Message.address).where(Message.company_id == c.id, Message.direction == "out"))}:
            delivery.suppress(x.db, a, "unsubscribe")
        delivery.cancel_follow_ups(x.db, c.id, "opted_out")
        from ..crm import move

        move(x.db, c, "OPTED_OUT")
    audit(x.db, x.user, "reply_reclassified", mid, category=body.category)
    return view(m)


class SuppressIn(Body):
    address: str = Field(min_length=5, max_length=250, pattern=r"^[^@\s]+@[^@\s]+$")


@router.get("/suppressions")
def suppressions(x: Ctx = need("read")):
    rows = x.db.execute(select(Suppression.reason, func.count()).where(Suppression.tenant_id == x.tenant).group_by(Suppression.reason))
    return {"counts": {r: n for r, n in rows}}


@router.post("/suppressions", status_code=201)
def add_suppression(body: SuppressIn, x: Ctx = need("compliance")):
    """One way: an address can be added, never quietly removed."""
    delivery.suppress(x.db, body.address, "manual")
    audit(x.db, x.user, "address_suppressed")
    return {}
