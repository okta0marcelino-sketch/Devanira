"""Companies, their evidence and score, and the agents that find them."""

import csv
import io
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert

from .. import agents, discovery, jobs
from ..access import Ctx, need
from ..db import lock, now
from ..errors import Problem
from ..governance import audit, rights, stopped, workspace
from ..models import (
    AgentConfig,
    AgentRun,
    AgentTask,
    Audit,
    Campaign,
    Company,
    CompanySource,
    Contact,
    ContactPermission,
    Country,
    DeadLetter,
    Draft,
    Industry,
    LeadScore,
    Meeting,
    Message,
    Note,
    Opportunity,
    Product,
    Proposal,
    Schedule,
    Signal,
)
from ..research import normal_domain
from ..security import address_hash
from .common import Body, Limit, Text, one, page, view

router = APIRouter()


def lead_row(r) -> dict:
    c = r.Company
    return {"id": c.id, "name": c.name, "domain": c.domain, "country": c.country, "industry": c.industry, "stage": c.stage,
            "website_status": c.website_status, "demo": c.demo, "saved": c.saved, "summary": c.summary,
            "created_at": c.created_at, "score": r.total, "band": r.band}


@router.get("/companies")
def companies(
    x: Ctx = need("read"), q: str = "", country: str | None = None, industry: str | None = None, stage: str | None = None,
    band: str | None = None, saved: bool | None = None, dismissed: bool = False,
    sort: Literal["new", "score"] = "score", limit: Limit = 30, cursor: str | None = None,
):
    key = Company.created_at if sort == "new" else func.coalesce(LeadScore.total, -1)
    query = select(Company, LeadScore.total, LeadScore.band, key.label("_key"), Company.id.label("_id")).outerjoin(
        LeadScore, LeadScore.company_id == Company.id)
    query = query.where(Company.dismissed_at.is_not(None) if dismissed else Company.dismissed_at.is_(None))
    if q.strip():
        like = "%" + q.strip().replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_") + "%"
        query = query.where(or_(Company.name.ilike(like), Company.domain.ilike(like)))
    for column, value in ((Company.country, country), (Company.stage, stage), (LeadScore.band, band), (Company.saved, saved)):
        if value is not None:
            query = query.where(column == value)
    if industry:
        fake = AgentConfig(industries=[industry])
        query = query.where(Company.industry.in_([i.code for i in agents.chosen_industries(x.db, fake)]))
    return page(x.db, query, key, Company.id, limit, cursor, lead_row)


class NewCompany(Body):
    name: Text
    domain: str | None = Field(None, max_length=250)
    country: str | None = Field(None, pattern="^[A-Z]{2}$")
    industry: str | None = Field(None, max_length=60)
    size: Literal["small", "medium", "large"] | None = None
    source: str = Field("", max_length=500)
    research: bool = True


def candidate(x: Ctx, c: NewCompany) -> discovery.Candidate:
    domain = normal_domain(c.domain)
    if c.domain and not domain:
        raise Problem(422, "bad_domain", f"{c.domain} is not a domain.")
    if domain in discovery.DEMO_PAGES or c.country == "ZZ":
        raise Problem(422, "demo_only", "The demo country is only for the built-in demo companies.")
    if c.country and not x.db.get(Country, c.country):
        raise Problem(422, "unknown_country", "This country is not in the list yet.")
    if c.industry and not x.db.scalar(select(Industry.code).where(Industry.code == c.industry).limit(1)):
        raise Problem(422, "unknown_industry", "This industry is not in the taxonomy.")
    return discovery.Candidate(c.name, domain, c.country, c.industry, f"https://{domain}/" if domain else "manual:entry",
                               c.source or "Added by a team member.", "Entered by the workspace", size=c.size)


@router.post("/companies", status_code=201)
def add_company(body: NewCompany, x: Ctx = need("research")):
    cid, new = agents.add_company(x.db, candidate(x, body))
    if not new:
        raise Problem(409, "duplicate", "This company is already in your list.", id=str(cid))
    if body.research:
        agents.start_research(x.db, x.db.get_one(Company, cid))
    audit(x.db, x.user, "company_added", cid)
    return {"id": cid}


class CsvIn(Body):
    text: str = Field(max_length=500_000)


@router.post("/companies/import")
def import_companies(body: CsvIn, x: Ctx = need("research")):
    """Columns: name, domain, country, industry. Research starts per company, when asked."""
    rows = list(csv.DictReader(io.StringIO(body.text.lstrip("\ufeff"))))
    if not rows or "name" not in rows[0] or len(rows) > 1000:
        raise Problem(422, "bad_file", "Use a CSV file with a name column and at most 1,000 rows.")
    added, duplicates, errors = 0, 0, []
    for n, r in enumerate(rows, 2):
        try:
            v = {k: (r.get(k) or "").strip() or None for k in ("name", "domain", "country", "industry")}
            v["country"] = v["country"].upper() if v["country"] else None
            _, new = agents.add_company(x.db, candidate(x, NewCompany(**v)))  # type: ignore[arg-type]
            added, duplicates = added + new, duplicates + (not new)
        except (Problem, ValueError) as e:
            errors.append({"row": n, "message": e.message if isinstance(e, Problem) else "Check the values in this row."})
    audit(x.db, x.user, "companies_imported", added=added)
    return {"added": added, "duplicates": duplicates, "errors": errors[:50]}


@router.get("/leads/{cid}")
def lead(cid: UUID, x: Ctx = need("read")):
    c = one(x.db, Company, cid, "Company")

    def rows(model, *order):
        return [view(r) for r in x.db.scalars(select(model).where(model.company_id == cid).order_by(*(order or (model.created_at.desc(),))))]

    score = x.db.scalar(select(LeadScore).where(LeadScore.company_id == cid))
    product = x.db.get(Product, c.recommended_product_id) if c.recommended_product_id else None
    industry = x.db.scalar(select(Industry).where(Industry.code == c.industry).limit(1)) if c.industry else None
    busy = x.db.scalar(select(func.count()).select_from(AgentTask).where(
        AgentTask.company_id == cid, AgentTask.state.in_(["QUEUED", "RUNNING"]), AgentTask.type != "followup"))
    return view(c) | {
        "score": view(score) if score else None, "product": view(product) if product else None,
        "regulated": bool(industry and industry.regulated), "public_body": bool(industry and industry.public_body),
        "sources": rows(CompanySource), "signals": rows(Signal, Signal.confidence.desc()), "contacts": rows(Contact),
        "audits": rows(Audit)[:3], "drafts": rows(Draft), "notes": rows(Note), "meetings": rows(Meeting),
        "messages": rows(Message, Message.created_at), "proposals": rows(Proposal), "opportunity": next(iter(rows(Opportunity)), None),
        "researching": bool(busy),
    }


class EditCompany(Body):
    saved: bool | None = None
    dismissed: bool | None = None
    country: str | None = Field(None, pattern="^[A-Z]{2}$")
    industry: str | None = Field(None, max_length=60)
    size: Literal["small", "medium", "large"] | None = None


@router.patch("/companies/{cid}")
def edit_company(cid: UUID, body: EditCompany, x: Ctx = need("crm")):
    c = one(x.db, Company, cid, "Company", lock=True)
    if c.demo and body.country:
        raise Problem(422, "demo_only", "A demo company stays in the demo country.")
    if body.country or body.industry:
        candidate(x, NewCompany(name=c.name, country=body.country, industry=body.industry))
    for k in ("saved", "country", "industry", "size"):
        if getattr(body, k) is not None:
            setattr(c, k, getattr(body, k))
    if body.dismissed is not None:
        c.dismissed_at = now() if body.dismissed else None
        if body.dismissed:
            from ..delivery import cancel_follow_ups

            cancel_follow_ups(x.db, c.id, "dismissed")
    audit(x.db, x.user, "company_changed", cid, **body.model_dump(exclude_none=True))
    return {}


@router.post("/leads/{cid}/audit", status_code=202)
def reaudit(cid: UUID, x: Ctx = need("research")):
    c = one(x.db, Company, cid, "Company", lock=True)
    if x.db.scalar(select(AgentTask.id).where(AgentTask.company_id == cid, AgentTask.state.in_(["QUEUED", "RUNNING"]),
                                              AgentTask.type == "website_audit").limit(1)):
        raise Problem(409, "in_progress", "Research is already running for this company.")
    return {"task": agents.start_research(x.db, c, draft=False)}


class PermissionIn(Body):
    contact_id: UUID
    basis: Literal["consent", "existing_customer", "request", "documented_authorization"]
    evidence: str = Field(min_length=10, max_length=1000)


@router.post("/leads/{cid}/permissions", status_code=201)
def permission(cid: UUID, body: PermissionIn, x: Ctx = need("crm")):
    contact = one(x.db, Contact, body.contact_id, "Contact")
    if contact.company_id != cid:
        raise Problem(404, "not_found", "Contact not found.")
    p = ContactPermission(id=uuid4(), tenant_id=x.tenant, company_id=cid, address_hash=address_hash(contact.value),
                          basis=body.basis, evidence=body.evidence, granted_at=now(), recorded_by=x.user)
    x.db.add(p)
    x.db.flush()
    audit(x.db, x.user, "permission_recorded", p.id, basis=body.basis)
    return view(p)


# ---- Agents ----


class AgentIn(Body):
    name: Text
    goal: str = Field("", max_length=500)
    countries: list[str] = Field(min_length=1, max_length=20)
    industries: list[str] = Field(default_factory=list, max_length=2000)
    keywords: list[Text] = Field(default_factory=list, max_length=10)
    source: Literal["demo", "brave", "openstreetmap"] = "demo"
    language: Literal["en", "id"] = "en"
    campaign_id: UUID | None = None
    daily_companies: int = Field(10, ge=1, le=100)
    at: str = Field("01:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


def check_agent(x: Ctx, body: AgentIn) -> dict:
    known = set(x.db.scalars(select(Country.code)))
    if set(body.countries) - known:
        raise Problem(422, "unknown_country", "A country is not in the list yet.")
    if set(body.industries) - set(x.db.scalars(select(Industry.code))):
        raise Problem(422, "unknown_industry", "An industry is not in the taxonomy.")
    if (body.source == "demo") != (body.countries == ["ZZ"]):
        raise Problem(422, "demo_only", "The demo source works with the demo country, and only with it.")
    if not discovery.available()[body.source]:
        raise Problem(409, "source_unavailable", "This source is not connected on this server.")
    if body.campaign_id:
        one(x.db, Campaign, body.campaign_id, "Campaign")
    return body.model_dump(exclude={"at"})


def agent_view(x: Ctx, a: AgentConfig) -> dict:
    last = x.db.scalar(select(AgentRun).where(AgentRun.agent_id == a.id).order_by(AgentRun.created_at.desc()).limit(1))
    s = x.db.scalar(select(Schedule).where(Schedule.agent_id == a.id))
    return view(a) | {"last_run": view(last) if last else None, "at": s.at if s else None}


@router.get("/agents")
def list_agents(x: Ctx = need("read")):
    return {"items": [agent_view(x, a) for a in x.db.scalars(select(AgentConfig).order_by(AgentConfig.created_at))],
            "limit": rights(x.db, x.tenant).plan.agents, "sources": discovery.available(),
            "roles": [{"number": h.number, "name": h.name, "purpose": h.purpose}
                      for h in sorted(agents.HANDLERS.values(), key=lambda h: h.number)]}


def save_schedule(x: Ctx, a: AgentConfig, at: str) -> None:
    x.db.execute(insert(Schedule).values(id=uuid4(), tenant_id=x.tenant, agent_id=a.id, job="run_agent", at=at)
                 .on_conflict_do_update(index_elements=["tenant_id", "agent_id", "job"], set_={"at": at}))


@router.post("/agents", status_code=201)
def add_agent(body: AgentIn, x: Ctx = need("agents")):
    lock(x.db, "agents", x.tenant)
    n = x.db.scalar(select(func.count()).select_from(AgentConfig)) or 0
    top = rights(x.db, x.tenant).plan.agents
    if n >= top:
        raise Problem(402, "agents_used", f"Your plan includes {top} agent(s).")
    a = AgentConfig(id=uuid4(), tenant_id=x.tenant, **check_agent(x, body))
    x.db.add(a)
    x.db.flush()
    save_schedule(x, a, body.at)
    audit(x.db, x.user, "agent_created", a.id)
    return agent_view(x, a)


@router.get("/agents/{aid}")
def get_agent(aid: UUID, x: Ctx = need("read")):
    a = one(x.db, AgentConfig, aid, "Agent")
    runs = x.db.scalars(select(AgentRun).where(AgentRun.agent_id == aid).order_by(AgentRun.created_at.desc()).limit(20))
    return agent_view(x, a) | {"runs": [view(r) for r in runs]}


@router.put("/agents/{aid}")
def edit_agent(aid: UUID, body: AgentIn, x: Ctx = need("agents")):
    a = one(x.db, AgentConfig, aid, "Agent", lock=True)
    for k, v in check_agent(x, body).items():
        setattr(a, k, v)
    a.version += 1
    save_schedule(x, a, body.at)
    x.db.flush()
    audit(x.db, x.user, "agent_changed", a.id, version=a.version)
    return agent_view(x, a)


@router.delete("/agents/{aid}")
def delete_agent(aid: UUID, x: Ctx = need("agents")):
    x.db.delete(one(x.db, AgentConfig, aid, "Agent", lock=True))
    audit(x.db, x.user, "agent_deleted", aid)
    return {}


class RunIn(Body):
    test: bool = False


@router.post("/agents/{aid}/run", status_code=202)
def run_agent(aid: UUID, body: RunIn, x: Ctx = need("agents")):
    a = one(x.db, AgentConfig, aid, "Agent", lock=True)
    if stopped(x.db) or workspace(x.db).emergency_stop:
        raise Problem(409, "emergency_stop", "Work is stopped. Lift the emergency stop first.")
    if a.status != "active" and not body.test:
        raise Problem(409, "agent_paused", "Activate this agent first.")
    if x.db.scalar(select(AgentRun.id).where(AgentRun.agent_id == aid, AgentRun.state.in_(["QUEUED", "RUNNING"])).limit(1)):
        raise Problem(409, "in_progress", "This agent is already running.")
    run = agents.start_run(x.db, a, f"manual:{uuid4()}", body.test, str(x.user))
    return {"run_id": run.id}


@router.post("/agents/{aid}/activate")
def activate(aid: UUID, x: Ctx = need("agents")):
    a = one(x.db, AgentConfig, aid, "Agent", lock=True)
    a.status = "active"
    audit(x.db, x.user, "agent_activated", aid)
    return agent_view(x, a)


@router.post("/agents/{aid}/pause")
def pause(aid: UUID, x: Ctx = need("agents")):
    """Queued work is cancelled. Work that runs now finishes its current step."""
    a = one(x.db, AgentConfig, aid, "Agent", lock=True)
    a.status = "paused"
    n = 0
    for run in x.db.scalars(select(AgentRun).where(AgentRun.agent_id == aid, AgentRun.state.in_(["QUEUED", "RUNNING"])).with_for_update()):
        n += jobs.cancel_run(x.db, run.id)
        running = x.db.scalar(select(func.count()).select_from(AgentTask).where(AgentTask.run_id == run.id, AgentTask.state == "RUNNING"))
        if not running:
            run.state, run.finished_at = "CANCELLED", now()
    audit(x.db, x.user, "agent_paused", aid, cancelled=n)
    return agent_view(x, a) | {"cancelled": n}


@router.get("/runs/{rid}")
def run_detail(rid: UUID, x: Ctx = need("read")):
    r = one(x.db, AgentRun, rid, "Run")
    rows = x.db.execute(select(AgentTask, Company.name).outerjoin(Company, Company.id == AgentTask.company_id)
                        .where(AgentTask.run_id == rid).order_by(AgentTask.created_at).limit(500))
    return view(r) | {"tasks": [view(t, "input", company=name) for t, name in rows]}


@router.get("/dead-letters")
def dead_letters(x: Ctx = need("agents")):
    rows = x.db.scalars(select(DeadLetter).where(DeadLetter.resolved_at.is_(None)).order_by(DeadLetter.created_at.desc()).limit(100))
    return {"items": [view(d) for d in rows]}


@router.post("/dead-letters/{did}/retry")
def retry(did: UUID, x: Ctx = need("agents")):
    """Never for a delivery: a message is settled in the inbox, not sent again."""
    d = one(x.db, DeadLetter, did, "Job", lock=True)
    t = x.db.get(AgentTask, d.task_id, with_for_update=True)
    if d.resolved_at or not t or t.state != "FAILED" or t.type == "delivery":
        raise Problem(409, "wrong_state", "This job cannot be repeated.")
    t.state, t.attempt, t.not_before, t.error, t.finished_at = "QUEUED", 0, now(), None, None
    d.resolved_at = now()
    audit(x.db, x.user, "job_retried", t.id)
    return {}


