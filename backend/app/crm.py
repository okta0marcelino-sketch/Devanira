"""Lead and opportunity stages, proposals, customers and revenue."""

from datetime import date
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import lock, now
from .errors import Problem, missing
from .governance import audit
from .models import Company, Customer, Meeting, Opportunity, Product, Proposal, Revenue

FLOW = ["DISCOVERED", "RESEARCHING", "AUDITED", "QUALIFIED", "POLICY_CHECKED", "DRAFTED", "APPROVED", "SCHEDULED",
        "CONTACTED", "REPLIED", "MEETING", "PROPOSAL", "NEGOTIATION", "WON", "LOST"]
EXCEPTIONS = ["REJECTED", "DUPLICATE", "OPTED_OUT", "BOUNCED", "POLICY_BLOCKED", "NEEDS_REVIEW", "BUDGET_PAUSED"]
# A person works with these. The earlier ones follow from what agents did.
BY_HAND = ["REPLIED", "MEETING", "PROPOSAL", "NEGOTIATION", "WON", "LOST"]
FINAL = {"OPTED_OUT", "WON", "LOST"}


def move(db: Session, company: Company, stage: str) -> bool:
    """Automatic moves go forward only and never leave a final stage."""
    here = company.stage
    if here == stage or here == "OPTED_OUT" or (here in FINAL and stage != "OPTED_OUT"):
        return False
    if stage in FLOW and here in FLOW and FLOW.index(stage) < FLOW.index(here):
        return False
    if stage in EXCEPTIONS and stage not in ("OPTED_OUT", "BOUNCED") and here in FLOW[8:]:
        return False
    company.stage, company.stage_at = stage, now()
    return True


def opportunity(db: Session, company: Company, stage: str, campaign: UUID | None = None) -> Opportunity:
    lock(db, "opportunity", company.id)
    o = db.scalar(select(Opportunity).where(Opportunity.company_id == company.id))
    if not o:
        o = Opportunity(tenant_id=company.tenant_id, company_id=company.id, title=company.name, stage=stage,
                        campaign_id=campaign)
        db.add(o)
    elif o.stage in BY_HAND and BY_HAND.index(stage) > BY_HAND.index(o.stage) and o.stage not in FINAL:
        o.stage, o.version = stage, o.version + 1
    db.flush()
    return o


def set_stage(db: Session, o: Opportunity, stage: str, version: int, actor: str) -> None:
    if stage not in BY_HAND:
        raise Problem(422, "invalid_stage", "Choose one of the pipeline stages.", allowed=BY_HAND)
    if version != o.version:
        raise Problem(409, "changed", "Somebody else changed this opportunity. Reload it.")
    company = db.get_one(Company, o.company_id)
    old, o.stage, o.version = o.stage, stage, o.version + 1
    o.closed_at = now() if stage in ("WON", "LOST") else None
    if company.stage != "OPTED_OUT":
        company.stage, company.stage_at = stage, now()
    if stage == "WON" and not db.scalar(select(Customer.id).where(Customer.company_id == company.id)):
        db.add(Customer(tenant_id=o.tenant_id, company_id=company.id, since=now().date()))
    audit(db, actor, "opportunity_moved", o.id, old=old, new=stage)


def add_meeting(db: Session, company: Company, actor: str, **values) -> Meeting:
    m = Meeting(tenant_id=company.tenant_id, company_id=company.id, **values)
    db.add(m)
    db.flush()
    opportunity(db, company, "MEETING")
    move(db, company, "MEETING")
    audit(db, actor, "meeting_planned", m.id)
    return m


def add_proposal(db: Session, company: Company, lines: list[dict], title: str, terms: str, valid_until: date, actor: str) -> Proposal:
    """Prices come from the catalog. A price the owner has not approved, or one
    below the approved minimum, cannot be offered."""
    if valid_until < now().date():
        raise Problem(422, "expired", "Choose a date in the future.")
    out, total, currency = [], 0, None
    for line in lines:
        p = db.get(Product, line["product_id"])
        if not p or not p.active:
            raise Problem(422, "product_inactive", "Choose an active product from your catalog.")
        if not p.price_approved:
            raise Problem(422, "price_not_approved", f"The price of {p.name} is not approved yet.")
        price = line.get("unit_price") or p.min_price
        if price < p.min_price:
            raise Problem(422, "below_minimum", f"{p.name} is below its approved minimum price.")
        if currency and p.currency != currency:
            raise Problem(422, "mixed_currency", "One proposal uses one currency.")
        currency = p.currency
        total += price * line["quantity"]
        out.append({"product_id": str(p.id), "name": p.name, "quantity": line["quantity"], "unit_price": price,
                    "deliverables": p.deliverables, "exclusions": p.exclusions})
    lock(db, "proposal", company.tenant_id)
    n = db.scalar(select(func.count()).select_from(Proposal)) or 0
    p = Proposal(tenant_id=company.tenant_id, company_id=company.id, number=f"{now():%Y}-{n + 1:04}", title=title,
                 lines=out, total=total, currency=currency, terms=terms, valid_until=valid_until)
    db.add(p)
    db.flush()
    audit(db, actor, "proposal_created", p.id)
    return p


def decide_proposal(db: Session, p: Proposal, status: str, user: UUID) -> None:
    allowed = {"draft": ["approved"], "approved": ["accepted", "declined"]}
    if status not in allowed.get(p.status, []):
        raise Problem(409, "wrong_state", f"A proposal that is {p.status} cannot become {status}.")
    p.status = status
    company = db.get_one(Company, p.company_id)
    if status == "approved":
        p.approved_by = user
        o = opportunity(db, company, "PROPOSAL")
        o.amount, o.currency = p.total, p.currency
        move(db, company, "PROPOSAL")
    audit(db, user, "proposal_" + status, p.id)


def add_revenue(db: Session, customer_id: UUID, amount: int, currency: str, received_on: date, note: str, actor: str):
    c = db.get(Customer, customer_id)
    if not c:
        raise missing("Customer")
    o = db.scalar(select(Opportunity).where(Opportunity.company_id == c.company_id))
    r = Revenue(tenant_id=c.tenant_id, customer_id=c.id, amount=amount, currency=currency, received_on=received_on,
                campaign_id=o.campaign_id if o else None, note=note)
    db.add(r)
    db.flush()
    audit(db, actor, "revenue_recorded", r.id)
    return r
