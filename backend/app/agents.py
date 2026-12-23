"""The twenty logical agents: small, typed, durable jobs.

Each one does a single step, stores its result and names the next step. None
keeps a model running. Only `delivery` can send, and it goes through the
policy gate.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from . import budget, delivery, discovery, drafting, policy, research
from .crm import move
from .db import now, tenant_tx
from .errors import Problem
from .governance import audit, workspace
from .jobs import enqueue
from .models import (
    AgentConfig,
    AgentRun,
    AgentTask,
    Audit,
    Business,
    Campaign,
    CampaignLead,
    Company,
    CompanySource,
    Contact,
    Customer,
    Draft,
    EmailAccount,
    FollowUp,
    Industry,
    LeadScore,
    Meeting,
    Membership,
    Message,
    Notification,
    Opportunity,
    Product,
    Report,
    Signal,
    User,
)
from .netfetch import Fetcher, Page, Refused, Unreachable

KEEP = timedelta(days=90)  # How long evidence counts as current.


class Blocked(Exception):
    pass


class Cancelled(Exception):
    pass


class Defer(Exception):
    def __init__(self, why: str, until):
        super().__init__(why)
        self.until = until


@dataclass
class Agent:
    number: int
    name: str
    purpose: str
    run: Callable[[dict], dict | None]
    next: str | None = None


HANDLERS: dict[str, Agent] = {}


def agent(number: int, name: str, purpose: str, then: str | None = None):
    def wrap(fn):
        def run(job: dict) -> dict | None:
            out = fn(job) or {}
            if then and not out.pop("stop", False):
                with tenant_tx(job["tenant"]) as db:
                    enqueue(db, then, f"{job['input'].get('chain', job['id'])}:{then}", company=job["company"],
                            run=job["run"], trace=job["trace"],
                            input={**job["input"], "chain": job["input"].get("chain", str(job["id"]))})
            return out

        HANDLERS[name] = Agent(number, name, purpose, run, then)
        return fn

    return wrap


def make_fetcher() -> Fetcher:
    return Fetcher()


# ---- Helpers ----


def levels_of(db: Session, company: UUID) -> dict[str, str]:
    return dict(db.execute(select(Signal.code, Signal.level).where(Signal.company_id == company)).all())


def industry_of(db: Session, company: Company) -> Industry | None:
    return db.scalar(select(Industry).where(Industry.code == company.industry).limit(1)) if company.industry else None


def add_source(db: Session, company: UUID, url: str, kind: str, excerpt: str, confidence: float, terms: str) -> UUID:
    h = research.evidence_hash(url, excerpt)
    tenant = db.info["tenant"]
    db.execute(
        insert(CompanySource).values(
            id=uuid4(), tenant_id=tenant, company_id=company, url=url, kind=kind, excerpt=excerpt[:500],
            evidence_hash=h, confidence=confidence, terms=terms, fetched_at=now(), expires_at=now() + KEEP,
        ).on_conflict_do_update(index_elements=["company_id", "url", "evidence_hash"],
                                set_={"fetched_at": now(), "expires_at": now() + KEEP})
    )
    return db.scalar(select(CompanySource.id).where(
        CompanySource.company_id == company, CompanySource.url == url, CompanySource.evidence_hash == h))


def add_company(db: Session, c: discovery.Candidate) -> tuple[UUID, bool]:
    """Saves a candidate once per domain and country."""
    row = Company(id=uuid4(), tenant_id=db.info["tenant"], name=c.name, domain=c.domain, country=c.country,
                  industry=c.industry, size=c.size, demo=c.demo)
    new = db.scalar(
        insert(Company).values(id=row.id, tenant_id=row.tenant_id, name=c.name, domain=c.domain, country=c.country,
                               industry=c.industry, size=c.size, demo=c.demo)
        .on_conflict_do_nothing().returning(Company.id)
    )
    if not new:
        key = c.domain or c.name.lower()
        new_id = db.scalar(select(Company.id).where(
            func.coalesce(Company.domain, func.lower(Company.name)) == key,
            func.coalesce(Company.country, "") == (c.country or "")))
    else:
        new_id = new
    add_source(db, new_id, c.source_url, "discovery", c.excerpt, 0.6, c.terms)
    return new_id, bool(new)


def start_research(db: Session, company: Company, *, run: UUID | None = None, campaign: UUID | None = None,
                   key: str | None = None, draft: bool = True) -> UUID:
    """Reserves one research credit and starts the chain for one company."""
    key = key or f"research:{company.id}:{uuid4().hex}"
    existing = db.scalar(select(AgentTask.id).where(AgentTask.idempotency_key == key))
    if existing:
        return existing
    hold = budget.reserve(db, company.tenant_id, budget.RESEARCH, 1, f"company:{company.id}")
    budget.close(db, company.tenant_id, hold, 1)
    move(db, company, "RESEARCHING")
    return enqueue(db, "website_audit", key, company=company.id, run=run,
                   input={"campaign": str(campaign) if campaign else None, "draft": draft, "chain": key})


def notify(db: Session, kind: str, permission: str | None = None, **data) -> None:
    from .seed import ROLES

    for user, role in db.execute(select(Membership.user_id, Membership.role)):
        if not permission or permission in ROLES[role]:
            db.add(Notification(tenant_id=db.info["tenant"], user_id=user, kind=kind, data=data))


def settle_run(db: Session, run_id: UUID | None) -> None:
    """Closes a run once nothing in it is waiting, and counts what it did."""
    if not run_id:
        return
    run = db.scalar(select(AgentRun).where(AgentRun.id == run_id).with_for_update())
    states = dict(db.execute(select(AgentTask.state, func.count()).where(AgentTask.run_id == run_id)
                             .group_by(AgentTask.state)).all())
    run.counts = {**run.counts, "tasks": states}
    if states.get("QUEUED") or states.get("RUNNING"):
        run.state = "RUNNING"
    elif run.state not in ("CANCELLED",):
        run.state = "FAILED" if states.get("FAILED") else "BLOCKED" if states.get("BLOCKED") and not states.get("SUCCEEDED") else "SUCCEEDED"
        run.finished_at = now()


# ---- 01 to 03: plan, market, discovery ----


@agent(1, "orchestrator", "Checks mode, budget and schedule, then starts a run", then="market")
def orchestrator(job):
    with tenant_tx(job["tenant"]) as db:
        a = db.get(AgentConfig, UUID(job["input"]["agent"]))
        if not a or (a.status != "active" and not job["input"].get("test")):
            raise Cancelled("agent_paused")
        left = budget.summary(db, job["tenant"])[budget.RESEARCH]
        if left["used"] >= left["limit"]:
            notify(db, "budget_exceeded", unit="research")
            raise Blocked("budget_exceeded")
        return {"research_left": left["limit"] - left["used"]}


@agent(2, "market", "Turns the agent's targets into industries to search", then="discovery")
def market(job):
    with tenant_tx(job["tenant"]) as db:
        a = db.get_one(AgentConfig, UUID(job["input"]["agent"]))
        return {"industries": [i.code for i in chosen_industries(db, a)], "countries": a.countries}


def chosen_industries(db: Session, a: AgentConfig) -> list[Industry]:
    """The chosen codes with everything below them."""
    rows = list(db.scalars(select(Industry)))
    want = set(a.industries)
    while True:
        more = {r.code for r in rows if r.parent in want} - want
        if not more:
            return [r for r in rows if r.code in want]
        want |= more


@agent(3, "discovery", "Finds companies through the configured source")
def discover(job):
    with tenant_tx(job["tenant"]) as db:
        a = db.get_one(AgentConfig, UUID(job["input"]["agent"]))
        industries = chosen_industries(db, a)
        if a.source != "demo":
            if not a.industries and (a.source == "openstreetmap" or not a.keywords):
                industries = list(db.scalars(select(Industry)))  # none chosen means every industry
            # A group is a heading, not something to search for. Public bodies get no outreach.
            groups = {i.parent for i in industries}
            industries = sorted((i for i in industries if i.code not in groups and not i.public_body), key=lambda i: i.code)
        db.expunge_all()
    found = discovery.SOURCES[a.source](a, industries)
    new = 0
    with tenant_tx(job["tenant"]) as db:
        top = min(a.daily_companies, 3) if job["input"].get("test") else a.daily_companies
        for c in found:
            if new >= top:
                break
            company_id, fresh = add_company(db, c)
            if not fresh:
                continue
            company = db.get_one(Company, company_id)
            try:
                start_research(db, company, run=job["run"], campaign=a.campaign_id, key=f"research:{company_id}:first",
                               draft=not job["input"].get("test"))
            except Problem as e:
                move(db, company, "BUDGET_PAUSED")
                return {"found": len(found), "new": new, "stopped": e.code}
            new += 1
        return {"found": len(found), "new": new}


# ---- 04 to 08: read, understand, score ----


@agent(4, "website_audit", "Reads the public website like a visitor", then="technology")
def website_audit(job):
    with tenant_tx(job["tenant"]) as db:
        c = db.get_one(Company, job["company"])
        domain, demo = c.domain, c.demo
    status, readings, reason = "UNKNOWN", [], ""
    if not domain:
        # Not found by us. That says nothing about whether one exists.
        status, reason = "WEBSITE_NOT_FOUND", "No website address is known."
    elif demo:
        html = discovery.DEMO_PAGES[domain]
        page = Page(f"https://{domain}/", 200, html.encode(), "text/html", 0.4)
        status, readings = "READ", [(page, research.read_page(page, domain))]
    else:
        fetcher = make_fetcher()
        try:
            page = fetcher.get(f"https://{domain}/")
        except Unreachable:
            try:
                page = fetcher.get(f"http://{domain}/")
            except (Refused, Unreachable) as e:
                page, status, reason = None, "NOT_READABLE", str(e)
        except Refused as e:
            page, status, reason = None, "NOT_READABLE", str(e)
        if page and page.status < 400 and "html" in page.content_type:
            status = "READ"
            first = research.read_page(page, domain)
            readings = [(page, first)]
            for link in first.links[:2]:
                try:
                    more = fetcher.get(link)
                    if more.status < 400 and "html" in more.content_type:
                        readings.append((more, research.read_page(more, domain)))
                except (Refused, Unreachable):
                    continue
        elif page:
            status, reason = "NOT_READABLE", f"The site answered HTTP {page.status}."
    with tenant_tx(job["tenant"]) as db:
        c = db.scalar(select(Company).where(Company.id == job["company"]).with_for_update())
        c.website_status = status
        for old in db.scalars(select(Signal).where(Signal.company_id == c.id)):
            db.delete(old)
        db.flush()
        for f, page in research.merge(readings):
            source = None
            if f.level in (research.CONFIRMED, research.OBSERVED):
                source = add_source(db, c.id, page.url, "website", f.excerpt or f.detail, f.confidence,
                                    "Built-in demo data" if demo else "Public page, robots.txt respected")
            db.add(Signal(tenant_id=c.tenant_id, company_id=c.id, source_id=source, code=f.code, level=f.level,
                          detail=f.detail[:500], confidence=f.confidence))
        if status != "READ":
            db.add(Signal(tenant_id=c.tenant_id, company_id=c.id, code=status, level="UNKNOWN", detail=reason, confidence=0.2))
        if readings and readings[0][1].description:
            c.summary = readings[0][1].description
        db.add(Audit(tenant_id=c.tenant_id, company_id=c.id, status=status,
                     findings={"pages": [p.url for p, _ in readings], "reason": reason}))
        move(db, c, "AUDITED")
        contacts = [(ch, v, x, p.url) for p, r in readings for ch, v, x in r.contacts]
        # Kept with the task until agent 07 stores them.
        db.get_one(AgentTask, job["id"]).input = {**job["input"], "contacts": contacts[:5]}
        job["input"]["contacts"] = contacts[:5]
    return {"status": status, "pages": len(readings)}


@agent(5, "technology", "Lists what was seen, with its certainty", then="opportunity")
def technology(job):
    with tenant_tx(job["tenant"]) as db:
        levels = levels_of(db, job["company"])
        return {"seen": sorted(c for c, v in levels.items() if v in ("CONFIRMED", "OBSERVED")),
                "unknown": sorted(c for c, v in levels.items() if v == "UNKNOWN")}


@agent(6, "opportunity", "Turns observations into needs that may exist", then="contact")
def opportunity_agent(job):
    with tenant_tx(job["tenant"]) as db:
        c = db.get_one(Company, job["company"])
        ind = industry_of(db, c)
        needs = research.hypotheses(levels_of(db, c.id), ind.solutions if ind else [])
        for need, (strength, code) in needs.items():
            db.add(Signal(tenant_id=c.tenant_id, company_id=c.id, code=f"MAY_NEED_{need.upper()}", level="INFERRED",
                          detail=f"Possible need, inferred from {code}.", confidence=round(strength * 0.6, 2)))
        return {"needs": {k: v[0] for k, v in needs.items()}}


@agent(7, "contact", "Keeps public business addresses from the company's own site", then="qualification")
def contact(job):
    with tenant_tx(job["tenant"]) as db:
        n = 0
        for channel, value, excerpt, url in job["input"].get("contacts") or []:
            source = add_source(db, job["company"], url, "contact", excerpt, 0.9, "Published by the company")
            db.execute(
                insert(Contact).values(id=uuid4(), tenant_id=job["tenant"], company_id=job["company"], source_id=source,
                                       channel=channel, value=value, recipient_type="business_role")
                .on_conflict_do_update(index_elements=["company_id", "channel", "value"], set_={"source_id": source})
            )
            n += 1
        return {"contacts": n}


def match_product(db: Session, needs: dict, industry: str | None) -> tuple[Product | None, bool]:
    best, best_rank, match = None, (0.0, False), False
    for p in db.scalars(select(Product).where(Product.active).order_by(Product.created_at, Product.sku)):
        strength = max((needs[n][0] for n in p.solves if n in needs), default=0.0)
        fits = not p.industries or (industry in p.industries)
        if strength and fits and (strength, bool(p.industries)) > best_rank:
            best, best_rank, match = p, (strength, bool(p.industries)), fits
    return best, match


@agent(8, "qualification", "Scores the lead with six explained parts", then="product")
def qualification(job):
    with tenant_tx(job["tenant"]) as db:
        c = db.get_one(Company, job["company"])
        ind = industry_of(db, c)
        levels = levels_of(db, c.id)
        needs = research.hypotheses(levels, ind.solutions if ind else [])
        p, match = match_product(db, needs, c.industry)
        sources = db.scalar(select(func.count(func.distinct(CompanySource.url))).where(CompanySource.company_id == c.id))
        email = db.scalar(select(Contact.id).where(Contact.company_id == c.id, Contact.channel == "email").limit(1))
        total, parts = research.score(needs, p.solves if p else None, match, sources or 0, levels, bool(email), c.size)
        db.execute(
            insert(LeadScore).values(id=uuid4(), tenant_id=c.tenant_id, company_id=c.id, total=total,
                                     band=research.band(total), parts=parts)
            .on_conflict_do_update(index_elements=["company_id"],
                                   set_={"total": total, "band": research.band(total), "parts": parts,
                                         "version": LeadScore.version + 1}))
        return {"total": total, "band": research.band(total)}


@agent(10, "product", "Matches an active product from the catalog", then="pricing")
def product(job):
    with tenant_tx(job["tenant"]) as db:
        c = db.get_one(Company, job["company"])
        ind = industry_of(db, c)
        needs = research.hypotheses(levels_of(db, c.id), ind.solutions if ind else [])
        p, _ = match_product(db, needs, c.industry)
        c.recommended_product_id = p.id if p else None
        total = db.scalar(select(LeadScore.total).where(LeadScore.company_id == c.id)) or 0
        if p and total >= 50 and c.website_status == "READ":
            move(db, c, "QUALIFIED")
        elif not p:
            move(db, c, "NEEDS_REVIEW")
        return {"product": p.sku if p else None, "stop": not p or total < 50}


@agent(11, "pricing", "States the approved price, or that there is none", then="copywriting")
def pricing(job):
    with tenant_tx(job["tenant"]) as db:
        c = db.get_one(Company, job["company"])
        p = db.get(Product, c.recommended_product_id) if c.recommended_product_id else None
        if not p:
            return {"stop": True}
        # Prices stay out of first emails. An unapproved one goes nowhere.
        ws = workspace(db)
        stop = ws.mode == "research_only" or not job["input"].get("draft") or not job["input"].get("campaign")
        return {"price": p.min_price if p.price_approved else None, "currency": p.currency, "stop": stop}


# ---- 12, 13, 09: write, translate, check ----


def write_draft(db: Session, company: Company, campaign: Campaign) -> Draft | None:
    """Builds a draft from stored evidence, or returns None with no evidence."""
    old = db.scalar(select(Draft).where(Draft.campaign_id == campaign.id, Draft.company_id == company.id,
                                        Draft.follow_up_of.is_(None), Draft.status != "rejected"))
    if old:
        return old
    contact_ = db.scalar(select(Contact).where(Contact.company_id == company.id, Contact.channel == "email")
                         .order_by(Contact.created_at).limit(1))
    p = db.get(Product, campaign.product_id or company.recommended_product_id or uuid4())
    account = db.get(EmailAccount, campaign.email_account_id) if campaign.email_account_id else None
    business = db.scalar(select(Business))
    if not (contact_ and p and p.active and account and business):
        return None
    ind = industry_of(db, company)
    needs = research.hypotheses(levels_of(db, company.id), ind.solutions if ind else [])
    usable = sorted(((s, code) for n, (s, code) in needs.items() if n in p.solves), reverse=True)
    if not usable:
        return None
    code = usable[0][1]
    signal = db.scalar(select(Signal).where(Signal.company_id == company.id, Signal.code == code))
    # "Not found" has no excerpt; its evidence is the page that was read.
    source_id = signal.source_id or db.scalar(
        select(Signal.source_id).where(Signal.company_id == company.id, Signal.code == "SITE_READ"))
    language = campaign.language if campaign.language in drafting.SAY else "en"
    subject, body = drafting.compose(language, company.name, account.from_name, business.name, p.name, p.description,
                                     p.discovery_question, code, signal.detail)
    d = Draft(id=uuid4(), tenant_id=company.tenant_id, campaign_id=campaign.id, company_id=company.id,
              contact_id=contact_.id, product_id=p.id, email_account_id=account.id, subject=subject, body=body,
              language=language, facts=[{"code": code, "level": signal.level, "text": signal.detail,
                                        "source_id": str(source_id)}])
    db.add(d)
    db.execute(insert(CampaignLead).values(id=uuid4(), tenant_id=company.tenant_id, campaign_id=campaign.id,
                                           company_id=company.id).on_conflict_do_nothing())
    db.flush()
    return d


@agent(12, "copywriting", "Writes a short email from stored evidence", then="translation")
def copywriting(job):
    with tenant_tx(job["tenant"]) as db:
        c = db.get_one(Company, job["company"])
        campaign = db.get(Campaign, UUID(job["input"]["campaign"]))
        if not campaign or campaign.status in ("paused", "done"):
            raise Cancelled("campaign_paused")
        ind = industry_of(db, c)
        if ind and ind.public_body:
            # Email is never the channel here, so there is nothing to review.
            move(db, c, "POLICY_BLOCKED")
            return {"draft": None, "stop": True, "reason": "official_channel"}
        d = write_draft(db, c, campaign)
        if not d:
            move(db, c, "NEEDS_REVIEW")
            return {"draft": None, "stop": True}
        job["input"]["draft_id"] = str(d.id)
        return {"draft": str(d.id)}


@agent(13, "translation", "Checks the language and improves wording when AI is on", then="compliance")
def translation(job):
    with tenant_tx(job["tenant"]) as db:
        d = db.get_one(Draft, UUID(job["input"]["draft_id"]))
        subject, body, version = d.subject, d.body, d.version
        if d.status != "pending" or d.origin != "template":
            return {"origin": d.origin}
    s, b, origin = drafting.polish(job["tenant"], subject, body)
    with tenant_tx(job["tenant"]) as db:
        d = delivery.draft_or_404(db, UUID(job["input"]["draft_id"]), for_update=True)
        # A person may have edited it meanwhile. Their text wins.
        if origin == "ai" and d.version == version and d.status == "pending":
            d.subject, d.body, d.origin, d.version = s, b, origin, d.version + 1
        return {"origin": d.origin}


@agent(9, "compliance", "Runs the policy gate and explains the result")
def compliance(job):
    with tenant_tx(job["tenant"]) as db:
        d = delivery.draft_or_404(db, UUID(job["input"]["draft_id"]), for_update=True)
        c = db.get_one(Company, job["company"])
        campaign = db.get_one(Campaign, d.campaign_id)
        ws = workspace(db)
        r = delivery.decide(db, d, "preview", needs_approval=False)
        if r.outcome == policy.BLOCK:
            # The campaign's own approval is still to come; that is no fault of the lead.
            move(db, c, "DRAFTED" if r.reason == "campaign" else "POLICY_BLOCKED")
            notify(db, "draft_ready" if r.reason == "campaign" else "lead_blocked", "approve", company=str(c.id), reason=r.reason)
            return {"outcome": r.outcome, "reason": r.reason}
        move(db, c, "POLICY_CHECKED")
        move(db, c, "DRAFTED")
        if ws.mode == "autonomous" and campaign.autonomous and campaign.status == "running" and d.status == "pending":
            delivery.approve(db, d, None, automatic=True)
            delivery.schedule_send(db, d, "agent:orchestrator")
        else:
            notify(db, "draft_ready", "approve", company=str(c.id), draft=str(d.id))
        return {"outcome": r.outcome}


# ---- 14 to 16: send, follow up, read replies ----


@agent(14, "delivery", "Hands one approved message to the provider, once")
def deliver(job):
    return {"state": delivery.dispatch(job["tenant"], UUID(job["input"]["message"]))}


@agent(15, "followup", "Prepares one follow-up if it is still welcome")
def followup(job):
    with tenant_tx(job["tenant"]) as db:
        f = db.scalar(select(FollowUp).where(FollowUp.message_id == UUID(job["input"]["message"])).with_for_update())
        if not f or f.state != "WAITING":
            return {"state": f.state if f else "GONE"}
        m = db.get_one(Message, f.message_id)
        first = db.get_one(Draft, m.draft_id)
        c = db.get_one(Company, m.company_id)
        if c.stage != "CONTACTED" or m.state != "SENT":
            f.state, f.reason = "CANCELLED", c.stage
            return {"state": f.state}
        account, business = db.get_one(EmailAccount, first.email_account_id), db.scalar(select(Business))
        p = db.get(Product, first.product_id) if first.product_id else None
        subject, body = drafting.follow_up(first.language, c.name, account.from_name, business.name,
                                           p.name if p else first.subject, first.subject)
        d = Draft(id=uuid4(), tenant_id=c.tenant_id, campaign_id=first.campaign_id, company_id=c.id,
                  contact_id=first.contact_id, product_id=first.product_id, email_account_id=account.id,
                  subject=subject, body=body, language=first.language, facts=first.facts, follow_up_of=first.id)
        db.add(d)
        db.flush()
        r = delivery.decide(db, d, "preview", needs_approval=False)
        if r.outcome == policy.BLOCK:
            d.status, f.state, f.reason = "rejected", "CANCELLED", r.reason
            return {"state": f.state, "reason": r.reason}
        f.state = "DRAFTED"
        notify(db, "draft_ready", "approve", company=str(c.id), draft=str(d.id))
        return {"state": f.state}


@agent(16, "inbox", "Raises replies that wait for a person")
def inbox_agent(job):
    with tenant_tx(job["tenant"]) as db:
        n = db.scalar(select(func.count()).select_from(Message).where(
            Message.direction == "in", Message.handled_at.is_(None), Message.category != "out_of_office",
            Message.created_at < now() - timedelta(hours=24)))
        if n:
            notify(db, "replies_waiting", "crm", count=n)
        return {"waiting": n}


# ---- 17 to 20: meetings, proposals, CRM, growth ----


@agent(17, "meeting", "Reminds the team of meetings in the next day")
def meeting(job):
    with tenant_tx(job["tenant"]) as db:
        rows = db.scalars(select(Meeting).where(Meeting.status == "planned", Meeting.starts_at > now(),
                                                Meeting.starts_at < now() + timedelta(days=1))).all()
        for m in rows:
            notify(db, "meeting_soon", "crm", meeting=str(m.id))
        return {"meetings": len(rows)}


@agent(18, "proposal", "Flags approved proposals that will expire")
def proposal(job):
    from .models import Proposal

    with tenant_tx(job["tenant"]) as db:
        rows = db.scalars(select(Proposal).where(Proposal.status == "approved",
                                                 Proposal.valid_until <= (now() + timedelta(days=3)).date())).all()
        for p in rows:
            notify(db, "proposal_expiring", "crm", proposal=str(p.id))
        return {"expiring": len(rows)}


@agent(19, "crm", "Finds renewals and opportunities nobody moved for two weeks")
def crm_agent(job):
    with tenant_tx(job["tenant"]) as db:
        renewals = db.scalars(select(Customer).where(Customer.renewal_on == (now() + timedelta(days=30)).date())).all()
        for c in renewals:
            notify(db, "renewal_soon", "crm", customer=str(c.id))
        stale = db.scalar(select(func.count()).select_from(Opportunity).join(Company, Company.id == Opportunity.company_id)
                          .where(Opportunity.closed_at.is_(None), Company.stage_at < now() - timedelta(days=14)))
        return {"renewals": len(renewals), "stale": stale}


@agent(20, "growth", "Writes the daily report from stored events")
def growth(job):
    from .reports import daily

    with tenant_tx(job["tenant"]) as db:
        data = daily(db)
        day = data["day"]
        db.execute(insert(Report).values(id=uuid4(), tenant_id=job["tenant"], day=day, data=data)
                   .on_conflict_do_update(index_elements=["tenant_id", "day"], set_={"data": data}))
        notify(db, "daily_report", day=str(day))
        return {"day": str(day)}


def start_run(db: Session, a: AgentConfig, key: str, test: bool, actor: str) -> AgentRun:
    run = db.scalar(select(AgentRun).where(AgentRun.agent_id == a.id, AgentRun.run_key == key))
    if run:
        return run
    run = AgentRun(id=uuid4(), tenant_id=a.tenant_id, agent_id=a.id, run_key=key, test=test, counts={})
    db.add(run)
    db.flush()
    enqueue(db, "orchestrator", f"run:{run.id}", run=run.id, input={"agent": str(a.id), "test": test})
    audit(db, actor, "agent_run_started", a.id, run=str(run.id), test=test)
    return run


def user_name(db: Session, user: UUID) -> str:
    return db.get_one(User, user).name
