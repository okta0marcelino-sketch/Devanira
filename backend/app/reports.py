"""Numbers from stored events only. Every rate comes with its denominator."""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import budget
from .db import now
from .models import (
    AgentRun,
    Approval,
    Audit,
    Company,
    Draft,
    LeadScore,
    Meeting,
    Message,
    Opportunity,
    PolicyDecision,
    Proposal,
    Revenue,
)


def funnel(db: Session, days: int) -> dict:
    since = now() - timedelta(days=days)

    def count(what, *where):
        return db.scalar(select(func.count(func.distinct(what))).where(*where)) or 0

    real = Company.dismissed_at.is_(None)
    steps = [
        ("discovered", count(Company.id, Company.created_at >= since, real)),
        ("audited", count(Audit.company_id, Audit.created_at >= since)),
        ("qualified", count(LeadScore.company_id, LeadScore.created_at >= since, LeadScore.total >= 50)),
        ("eligible", count(Draft.company_id, Draft.id == PolicyDecision.draft_id, PolicyDecision.moment == "preview",
                           PolicyDecision.outcome != "BLOCK", PolicyDecision.created_at >= since)),
        ("approved", count(Draft.company_id, Draft.id == Approval.draft_id, Approval.created_at >= since)),
        ("sent", count(Message.company_id, Message.direction == "out", Message.state == "SENT", Message.sent_at >= since)),
        ("reply", count(Message.company_id, Message.direction == "in", Message.created_at >= since,
                        Message.category.not_in(["bounce", "out_of_office"]))),
        ("meeting", count(Meeting.company_id, Meeting.created_at >= since)),
        ("proposal", count(Proposal.company_id, Proposal.created_at >= since, Proposal.status != "draft")),
        ("won", count(Opportunity.company_id, Opportunity.stage == "WON", Opportunity.closed_at >= since)),
    ]
    split = db.execute(select(
        func.count().filter(Message.state == "SENT", Message.delivery == "live"),
        func.count().filter(Message.state == "SENT", Message.delivery == "sandbox"),
        func.count().filter(Message.category.in_(["interested", "pricing", "proposal", "meeting", "partnership", "information"])),
        func.count().filter(Message.category == "unsubscribe"),
    ).where(Message.created_at >= since)).one()
    revenue = db.execute(select(Revenue.currency, func.sum(Revenue.amount)).where(Revenue.received_on >= since.date())
                         .group_by(Revenue.currency)).all()
    pipeline = db.execute(select(Opportunity.currency, func.sum(Opportunity.amount)).where(
        Opportunity.closed_at.is_(None), Opportunity.amount.is_not(None)).group_by(Opportunity.currency)).all()
    return {
        "days": days, "steps": [{"step": s, "count": n} for s, n in steps],
        "live_sent": split[0], "sandbox_sent": split[1], "positive_replies": split[2], "opt_outs": split[3],
        "revenue_received": [{"currency": c, "amount": int(a)} for c, a in revenue],
        "open_pipeline": [{"currency": c, "amount": int(a)} for c, a in pipeline],
        "includes_demo": bool(count(Company.id, Company.demo, Company.created_at >= since)),
    }


def overview(db: Session) -> dict:
    pending = db.scalar(select(func.count()).select_from(Draft).where(Draft.status == "pending"))
    replies = db.scalar(select(func.count()).select_from(Message).where(Message.direction == "in", Message.handled_at.is_(None)))
    uncertain = db.scalar(select(func.count()).select_from(Message).where(Message.state == "UNCERTAIN"))
    counts = db.execute(select(
        func.count(), func.count().filter(LeadScore.total >= 70),
        func.count().filter(Company.created_at >= now() - timedelta(days=1)),
    ).select_from(Company).outerjoin(LeadScore, LeadScore.company_id == Company.id).where(Company.dismissed_at.is_(None))).one()
    top = db.execute(
        select(Company.id, Company.name, Company.stage, Company.industry, Company.country, Company.demo, LeadScore.total, LeadScore.band)
        .join(LeadScore, LeadScore.company_id == Company.id)
        .where(Company.dismissed_at.is_(None), Company.stage.in_(["QUALIFIED", "POLICY_CHECKED", "DRAFTED", "NEEDS_REVIEW", "POLICY_BLOCKED"]))
        .order_by(LeadScore.total.desc(), Company.created_at).limit(5)).all()
    nxt = db.scalar(select(Meeting).where(Meeting.status == "planned", Meeting.starts_at > now()).order_by(Meeting.starts_at).limit(1))
    last = db.scalar(select(func.max(AgentRun.created_at)))
    return {
        "companies": counts[0], "strong_leads": counts[1], "new_today": counts[2],
        "to_review": pending, "replies": replies, "unclear_deliveries": uncertain,
        "top": [dict(r._mapping) for r in top],
        "next_meeting": {"id": nxt.id, "title": nxt.title, "starts_at": nxt.starts_at, "company_id": nxt.company_id} if nxt else None,
        "last_run_at": last, "as_of": now(),
    }


def daily(db: Session) -> dict:
    from zoneinfo import ZoneInfo

    from .governance import workspace

    ws = workspace(db)
    f = funnel(db, 1)
    o = overview(db)
    return {
        "day": now().astimezone(ZoneInfo(ws.timezone)).date().isoformat(), "funnel": f["steps"],
        "to_review": o["to_review"], "replies": o["replies"],
        "budget": budget.summary(db, ws.id), "includes_demo": f["includes_demo"],
    }


