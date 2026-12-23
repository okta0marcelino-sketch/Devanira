"""Pipeline, meetings, notes, proposals, customers, revenue and reports."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, available_timezones

from fastapi import APIRouter, Response
from pydantic import AwareDatetime, Field
from sqlalchemy import select

from .. import crm, reports
from ..access import Ctx, need
from ..db import now
from ..errors import Problem
from ..governance import audit
from ..models import (
    AuditLog,
    Company,
    Customer,
    LeadScore,
    Meeting,
    Note,
    Notification,
    Opportunity,
    Proposal,
    Report,
    Revenue,
    Todo,
    User,
)
from .common import Body, Limit, Text, one, page, view

router = APIRouter()


@router.get("/overview")
def overview(x: Ctx = need("read")):
    return reports.overview(x.db)


@router.get("/reports/funnel")
def funnel(x: Ctx = need("read"), days: Literal["7", "30", "90"] = "30"):
    return reports.funnel(x.db, int(days))


@router.get("/reports/daily")
def daily(x: Ctx = need("read")):
    return {"items": [view(r) for r in x.db.scalars(select(Report).order_by(Report.day.desc()).limit(31))]}


# ---- Pipeline ----


@router.get("/opportunities")
def opportunities(x: Ctx = need("read")):
    rows = x.db.execute(select(Opportunity, Company.name, Company.demo, Company.stage, LeadScore.total)
                        .join(Company, Company.id == Opportunity.company_id).outerjoin(LeadScore, LeadScore.company_id == Company.id)
                        .order_by(Opportunity.created_at.desc()).limit(500))
    return {"stages": crm.BY_HAND, "items": [view(r.Opportunity, company=r.name, demo=r.demo, score=r.total, company_stage=r.stage) for r in rows]}


class NewOpportunity(Body):
    company_id: UUID


@router.post("/opportunities", status_code=201)
def new_opportunity(body: NewOpportunity, x: Ctx = need("crm")):
    c = one(x.db, Company, body.company_id, "Company")
    o = crm.opportunity(x.db, c, "REPLIED")
    audit(x.db, x.user, "opportunity_created", o.id)
    return view(o)


class EditOpportunity(Body):
    version: int
    stage: str | None = None
    amount: int | None = Field(None, ge=0, le=10**13)
    currency: str | None = Field(None, pattern="^[A-Z]{3}$")


@router.patch("/opportunities/{oid}")
def edit_opportunity(oid: UUID, body: EditOpportunity, x: Ctx = need("crm")):
    o = one(x.db, Opportunity, oid, "Opportunity", lock=True)
    if body.version != o.version:
        raise Problem(409, "changed", "Somebody else changed this opportunity. Reload it.")
    if body.amount is not None:
        if not body.currency:
            raise Problem(422, "price_incomplete", "Give both an amount and its currency.")
        o.amount, o.currency = body.amount, body.currency
    if body.stage and body.stage != o.stage:
        crm.set_stage(x.db, o, body.stage, o.version, str(x.user))
    else:
        o.version += 1
    x.db.flush()
    return view(o)


# ---- Notes, tasks, meetings ----


class NoteIn(Body):
    text: str = Field(min_length=1, max_length=5000)


@router.post("/leads/{cid}/notes", status_code=201)
def note(cid: UUID, body: NoteIn, x: Ctx = need("crm")):
    one(x.db, Company, cid, "Company")
    n = Note(id=uuid4(), tenant_id=x.tenant, company_id=cid, author_id=x.user, text=body.text)
    x.db.add(n)
    x.db.flush()
    return view(n)


class TaskIn(Body):
    title: Text
    company_id: UUID | None = None
    due_at: AwareDatetime | None = None


@router.get("/tasks")
def tasks(x: Ctx = need("read")):
    return {"items": [view(t) for t in x.db.scalars(select(Todo).order_by(Todo.done_at.desc().nulls_first(), Todo.due_at.nulls_last()).limit(200))]}


@router.post("/tasks", status_code=201)
def add_task(body: TaskIn, x: Ctx = need("crm")):
    if body.company_id:
        one(x.db, Company, body.company_id, "Company")
    t = Todo(id=uuid4(), tenant_id=x.tenant, **body.model_dump())
    x.db.add(t)
    x.db.flush()
    return view(t)


@router.post("/tasks/{tid}/done")
def task_done(tid: UUID, x: Ctx = need("crm")):
    t = one(x.db, Todo, tid, "Task")
    t.done_at = None if t.done_at else now()
    return view(t)


class MeetingIn(Body):
    company_id: UUID
    title: Text
    starts_at: AwareDatetime
    minutes: int = Field(30, ge=10, le=480)
    timezone: str
    place: str = Field("", max_length=300)


@router.get("/meetings")
def meetings(x: Ctx = need("read")):
    rows = x.db.execute(select(Meeting, Company.name).join(Company, Company.id == Meeting.company_id).order_by(Meeting.starts_at.desc()).limit(200))
    return {"items": [view(m, company=n) for m, n in rows]}


@router.post("/meetings", status_code=201)
def add_meeting(body: MeetingIn, x: Ctx = need("crm")):
    if body.timezone not in available_timezones():
        raise Problem(422, "bad_timezone", "Unknown time zone.")
    if body.starts_at < now():
        raise Problem(422, "expired", "Choose a time in the future.")
    c = one(x.db, Company, body.company_id, "Company")
    return view(crm.add_meeting(x.db, c, str(x.user), **body.model_dump(exclude={"company_id"})))


class MeetingState(Body):
    status: Literal["planned", "held", "cancelled"]


@router.patch("/meetings/{mid}")
def meeting_state(mid: UUID, body: MeetingState, x: Ctx = need("crm")):
    m = one(x.db, Meeting, mid, "Meeting")
    m.status = body.status
    return view(m)


def ics_text(s: str) -> str:
    return s.replace("\\", "\\\\").replace(";", r"\;").replace(",", r"\,").replace("\r", "").replace("\n", r"\n")


@router.get("/meetings/{mid}/calendar.ics")
def calendar(mid: UUID, x: Ctx = need("read")):
    from datetime import timedelta

    m = one(x.db, Meeting, mid, "Meeting")

    def stamp(d: datetime) -> str:
        return d.astimezone(ZoneInfo("UTC")).strftime("%Y%m%dT%H%M%SZ")

    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Prospectra//EN", "BEGIN:VEVENT", f"UID:{m.id}@prospectra",
             f"DTSTAMP:{stamp(now())}", f"DTSTART:{stamp(m.starts_at)}", f"DTEND:{stamp(m.starts_at + timedelta(minutes=m.minutes))}",
             f"SUMMARY:{ics_text(m.title)}", f"LOCATION:{ics_text(m.place)}", "END:VEVENT", "END:VCALENDAR", ""]
    return Response("\r\n".join(lines), media_type="text/calendar",
                    headers={"Content-Disposition": 'attachment; filename="meeting.ics"'})


# ---- Proposals, customers, revenue ----


class Line(Body):
    product_id: UUID
    quantity: int = Field(1, ge=1, le=10_000)
    unit_price: int | None = Field(None, ge=0, le=10**13)


class ProposalIn(Body):
    company_id: UUID
    title: Text
    lines: list[Line] = Field(min_length=1, max_length=50)
    terms: str = Field("", max_length=5000)
    valid_until: date


@router.get("/proposals")
def proposals(x: Ctx = need("read")):
    rows = x.db.execute(select(Proposal, Company.name).join(Company, Company.id == Proposal.company_id).order_by(Proposal.created_at.desc()).limit(200))
    return {"items": [view(p, company=n) for p, n in rows]}


@router.post("/proposals", status_code=201)
def add_proposal(body: ProposalIn, x: Ctx = need("crm")):
    c = one(x.db, Company, body.company_id, "Company")
    return view(crm.add_proposal(x.db, c, [v.model_dump() for v in body.lines], body.title, body.terms, body.valid_until, str(x.user)))


class ProposalState(Body):
    status: Literal["approved", "accepted", "declined"]


@router.patch("/proposals/{pid}")
def proposal_state(pid: UUID, body: ProposalState, x: Ctx = need("approve")):
    p = one(x.db, Proposal, pid, "Proposal", lock=True)
    crm.decide_proposal(x.db, p, body.status, x.user)
    return view(p)


@router.get("/customers")
def customers(x: Ctx = need("read")):
    rows = x.db.execute(select(Customer, Company.name, Company.demo).join(Company, Company.id == Customer.company_id).order_by(Customer.since.desc())).all()
    paid: dict = {}
    for r in x.db.scalars(select(Revenue).order_by(Revenue.received_on.desc())):
        paid.setdefault(r.customer_id, []).append(view(r))
    return {"items": [view(c, company=n, demo=d, revenue=paid.get(c.id, [])) for c, n, d in rows]}


class CustomerIn(Body):
    renewal_on: date | None


@router.patch("/customers/{cid}")
def customer(cid: UUID, body: CustomerIn, x: Ctx = need("crm")):
    c = one(x.db, Customer, cid, "Customer")
    c.renewal_on = body.renewal_on
    return view(c)


class RevenueIn(Body):
    amount: int = Field(gt=0, le=10**13)
    currency: str = Field(pattern="^[A-Z]{3}$")
    received_on: date
    note: str = Field("", max_length=500)


@router.post("/customers/{cid}/revenue", status_code=201)
def revenue(cid: UUID, body: RevenueIn, x: Ctx = need("crm")):
    if body.received_on > now().date():
        raise Problem(422, "future_date", "Record money after it has arrived.")
    return view(crm.add_revenue(x.db, cid, body.amount, body.currency, body.received_on, body.note, str(x.user)))


# ---- Notifications and audit trail ----


@router.get("/notifications")
def notifications(x: Ctx = need("read")):
    rows = x.db.scalars(select(Notification).where(Notification.user_id == x.user).order_by(Notification.created_at.desc()).limit(50)).all()
    return {"items": [view(n, "user_id", "pushed_at") for n in rows], "unread": sum(n.read_at is None for n in rows)}


@router.post("/notifications/read")
def read_all(x: Ctx = need("read")):
    for n in x.db.scalars(select(Notification).where(Notification.user_id == x.user, Notification.read_at.is_(None))):
        n.read_at = now()
    return {}


@router.get("/audit")
def audit_trail(x: Ctx = need("compliance"), limit: Limit = 50, cursor: str | None = None):
    q = select(AuditLog, AuditLog.created_at.label("_key"), AuditLog.id.label("_id"))
    out = page(x.db, q, AuditLog.created_at, AuditLog.id, limit, cursor, lambda r: view(r.AuditLog))
    names = {str(i): n for i, n in x.db.execute(select(User.id, User.name))} if out["items"] else {}
    for i in out["items"]:
        i["actor"] = names.get(i["actor"], i["actor"])
    return out
