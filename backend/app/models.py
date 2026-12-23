"""All tables. Tenant-owned rows carry tenant_id, and every reference between
them includes it, so a row cannot point into another workspace."""

from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    MetaData,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import DeclarativeBase, Mapped, declared_attr, mapped_column

NAMING = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING)
    type_annotation_map = {
        datetime: DateTime(timezone=True),
        date: Date,
        str: Text,
        UUID: PGUUID(as_uuid=True),
        dict[str, Any]: JSONB,
        list[Any]: JSONB,
        list[str]: ARRAY(Text),
    }


class Row:
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class TenantRow(Row):
    """Rows owned by one workspace; removed with it."""

    @declared_attr
    def tenant_id(cls) -> Mapped[UUID]:
        return mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)


def own(*constraints):
    """Table arguments of a tenant-owned table."""
    return (UniqueConstraint("tenant_id", "id"), *constraints)


def ref(column: str, table: str, ondelete: str = "CASCADE"):
    # SET NULL must leave tenant_id alone.
    rule = f"SET NULL ({column})" if ondelete == "SET NULL" else ondelete
    return ForeignKeyConstraint(
        ["tenant_id", column], [f"{table}.tenant_id", f"{table}.id"], ondelete=rule
    )


def jobj():
    return mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))


def jarr():
    return mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))


def tarr():
    return mapped_column(ARRAY(Text), default=list, server_default=text("'{}'::text[]"))


# ---- Identity ----


class User(Row, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str] = mapped_column(default="")
    password_hash: Mapped[str | None]
    verified_at: Mapped[datetime | None]
    is_admin: Mapped[bool] = mapped_column(default=False)
    disabled: Mapped[bool] = mapped_column(default=False)
    locale: Mapped[str] = mapped_column(String(10), default="en")
    # Subject identifiers of linked providers. An email match never links one.
    google_sub: Mapped[str | None] = mapped_column(unique=True)
    apple_sub: Mapped[str | None] = mapped_column(unique=True)


class Workspace(Row, Base):
    __tablename__ = "workspaces"
    name: Mapped[str]
    status: Mapped[str] = mapped_column(default="active")  # active, suspended, deleting
    timezone: Mapped[str] = mapped_column(default="Asia/Jakarta")
    mode: Mapped[str] = mapped_column(default="draft")
    emergency_stop: Mapped[bool] = mapped_column(default=False)
    live_outbound: Mapped[bool] = mapped_column(default=False)
    daily_send_quota: Mapped[int] = mapped_column(default=10)
    is_demo: Mapped[bool] = mapped_column(default=False)
    __table_args__ = (
        CheckConstraint("mode in ('research_only','draft','assisted','autonomous')", name="mode"),
        CheckConstraint("status in ('active','suspended','deleting')", name="status"),
        CheckConstraint("daily_send_quota between 0 and 200", name="quota"),
    )


class Role(Base):
    __tablename__ = "roles"
    name: Mapped[str] = mapped_column(primary_key=True)
    permissions: Mapped[list[str]] = tarr()


class Membership(TenantRow, Base):
    __tablename__ = "memberships"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(ForeignKey("roles.name"))
    __table_args__ = own(UniqueConstraint("tenant_id", "user_id"))


class Invitation(TenantRow, Base):
    __tablename__ = "invitations"
    email: Mapped[str]
    role: Mapped[str] = mapped_column(ForeignKey("roles.name"))
    token_hash: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[datetime]
    accepted_at: Mapped[datetime | None]
    __table_args__ = own()


class LoginSession(Row, Base):
    __tablename__ = "sessions"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(unique=True)
    kind: Mapped[str] = mapped_column(default="web")  # web, mobile, watch
    label: Mapped[str] = mapped_column(default="")
    # A watch session belongs to one workspace and may only read and pause.
    tenant_id: Mapped[UUID | None] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]


class AccountToken(Row, Base):
    __tablename__ = "account_tokens"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    purpose: Mapped[str]
    token_hash: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]


class Device(Row, Base):
    __tablename__ = "devices"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    platform: Mapped[str]
    push_token: Mapped[str] = mapped_column(unique=True)


# ---- Business catalog ----


class Business(TenantRow, Base):
    __tablename__ = "businesses"
    name: Mapped[str]
    domain: Mapped[str | None]
    description: Mapped[str] = mapped_column(default="")
    legal_name: Mapped[str] = mapped_column(default="")
    postal_address: Mapped[str] = mapped_column(default="")
    country: Mapped[str | None] = mapped_column(String(2))
    confirmed_at: Mapped[datetime | None]
    domain_token: Mapped[str] = mapped_column(default="")
    domain_verified_at: Mapped[datetime | None]
    __table_args__ = own(UniqueConstraint("tenant_id"))


class Product(TenantRow, Base):
    __tablename__ = "products"
    sku: Mapped[str]
    name: Mapped[str]
    description: Mapped[str] = mapped_column(default="")
    deliverables: Mapped[list[str]] = tarr()
    exclusions: Mapped[list[str]] = tarr()
    industries: Mapped[list[str]] = tarr()
    solves: Mapped[list[str]] = tarr()
    discovery_question: Mapped[str] = mapped_column(default="")
    min_price: Mapped[int | None] = mapped_column(BigInteger)  # minor units
    currency: Mapped[str | None] = mapped_column(String(3))
    price_approved: Mapped[bool] = mapped_column(default=False)
    capacity: Mapped[str] = mapped_column(default="")
    sla: Mapped[str] = mapped_column(default="")
    portfolio_url: Mapped[str | None]
    disclaimer: Mapped[str] = mapped_column(default="")
    active: Mapped[bool] = mapped_column(default=False)
    __table_args__ = own(
        UniqueConstraint("tenant_id", "sku"),
        CheckConstraint("min_price is null or (min_price >= 0 and currency is not null)", name="price"),
        CheckConstraint("not price_approved or min_price is not null", name="approved_price"),
    )


class ApprovedClaim(TenantRow, Base):
    __tablename__ = "approved_claims"
    product_id: Mapped[UUID | None]
    text: Mapped[str]
    evidence_url: Mapped[str | None]
    approved_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    __table_args__ = own(ref("product_id", "products"))


class Industry(Base):
    """Shared, versioned taxonomy. tenant_id is set for a workspace's own entries."""

    __tablename__ = "industry_taxonomy"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID | None] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    code: Mapped[str]
    parent: Mapped[str | None]
    sector: Mapped[str]
    names: Mapped[dict[str, Any]] = jobj()
    aliases: Mapped[list[str]] = tarr()
    scheme: Mapped[str] = mapped_column(default="PROSPECTRA")
    version: Mapped[str] = mapped_column(default="1")
    source_codes: Mapped[dict[str, Any]] = jobj()
    solutions: Mapped[list[str]] = tarr()
    osm: Mapped[list[str]] = tarr()
    regulated: Mapped[bool] = mapped_column(default=False)
    public_body: Mapped[bool] = mapped_column(default=False)
    __table_args__ = (
        CheckConstraint(
            "sector in ('primary','secondary','tertiary','quaternary','quinary')", name="sector"
        ),
        Index(
            "uq_industry_code", "scheme", "version", "code", text("coalesce(tenant_id::text,'')"), unique=True
        ),
    )


class Country(Base):
    __tablename__ = "country_config"
    code: Mapped[str] = mapped_column(String(2), primary_key=True)
    name: Mapped[str]
    timezone: Mapped[str]
    language: Mapped[str] = mapped_column(String(10))
    currency: Mapped[str] = mapped_column(String(3))
    demo: Mapped[bool] = mapped_column(default=False)


# ---- Research ----


class Company(TenantRow, Base):
    __tablename__ = "companies"
    name: Mapped[str]
    domain: Mapped[str | None]
    country: Mapped[str | None] = mapped_column(ForeignKey("country_config.code"))
    industry: Mapped[str | None]
    size: Mapped[str | None]
    summary: Mapped[str] = mapped_column(default="")
    website_status: Mapped[str] = mapped_column(default="UNKNOWN")
    stage: Mapped[str] = mapped_column(default="DISCOVERED")
    demo: Mapped[bool] = mapped_column(default=False)
    recommended_product_id: Mapped[UUID | None]
    saved: Mapped[bool] = mapped_column(default=False)
    dismissed_at: Mapped[datetime | None]
    stage_at: Mapped[datetime] = mapped_column(server_default=func.now())
    __table_args__ = own(
        ref("recommended_product_id", "products", "SET NULL"),
        Index(
            "uq_company_identity",
            "tenant_id",
            text("coalesce(domain, lower(name))"),
            text("coalesce(country,'')"),
            unique=True,
        ),
        Index("ix_companies_feed", "tenant_id", "created_at", "id"),
    )


class CompanySource(TenantRow, Base):
    __tablename__ = "company_sources"
    company_id: Mapped[UUID]
    url: Mapped[str]
    kind: Mapped[str]
    excerpt: Mapped[str] = mapped_column(default="")
    evidence_hash: Mapped[str]
    confidence: Mapped[float] = mapped_column(Numeric(3, 2, asdecimal=False))
    terms: Mapped[str] = mapped_column(default="")
    fetched_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    __table_args__ = own(
        ref("company_id", "companies"), UniqueConstraint("company_id", "url", "evidence_hash")
    )


class Audit(TenantRow, Base):
    __tablename__ = "audits"
    company_id: Mapped[UUID]
    status: Mapped[str]
    findings: Mapped[dict[str, Any]] = jobj()
    __table_args__ = own(ref("company_id", "companies"))


class Signal(TenantRow, Base):
    __tablename__ = "technology_signals"
    company_id: Mapped[UUID]
    source_id: Mapped[UUID | None]
    code: Mapped[str]
    level: Mapped[str]
    detail: Mapped[str] = mapped_column(default="")
    confidence: Mapped[float] = mapped_column(Numeric(3, 2, asdecimal=False))
    __table_args__ = own(
        ref("company_id", "companies"),
        ref("source_id", "company_sources"),
        UniqueConstraint("company_id", "code"),
        CheckConstraint("level in ('CONFIRMED','OBSERVED','INFERRED','UNKNOWN')", name="level"),
        # A finding needs something a person can open and check.
        CheckConstraint("level not in ('CONFIRMED','OBSERVED') or source_id is not null", name="evidence"),
    )


class Contact(TenantRow, Base):
    __tablename__ = "business_contacts"
    company_id: Mapped[UUID]
    source_id: Mapped[UUID]
    channel: Mapped[str]
    value: Mapped[str]
    recipient_type: Mapped[str] = mapped_column(default="business_role")
    __table_args__ = own(
        ref("company_id", "companies"),
        ref("source_id", "company_sources"),
        UniqueConstraint("company_id", "channel", "value"),
    )


class LeadScore(TenantRow, Base):
    __tablename__ = "lead_scores"
    company_id: Mapped[UUID]
    total: Mapped[int]
    band: Mapped[str]
    parts: Mapped[list[Any]] = jarr()
    version: Mapped[int] = mapped_column(default=1)
    __table_args__ = own(
        ref("company_id", "companies"),
        UniqueConstraint("company_id"),
        CheckConstraint("total between 0 and 100", name="total"),
    )


# ---- Outreach ----


class EmailAccount(TenantRow, Base):
    __tablename__ = "email_accounts"
    kind: Mapped[str] = mapped_column(default="sandbox")  # sandbox, smtp
    from_name: Mapped[str]
    from_email: Mapped[str]
    reply_to: Mapped[str | None]
    host: Mapped[str | None]
    port: Mapped[int | None]
    username: Mapped[str | None]
    sealed_password: Mapped[str | None]
    dkim_selector: Mapped[str | None]
    checks: Mapped[dict[str, Any]] = jobj()
    verified_at: Mapped[datetime | None]
    healthy: Mapped[bool] = mapped_column(default=True)
    __table_args__ = own(
        UniqueConstraint("tenant_id", "kind", "from_email"),
        CheckConstraint("kind in ('sandbox','smtp')", name="kind"),
    )


class Campaign(TenantRow, Base):
    __tablename__ = "campaigns"
    name: Mapped[str]
    status: Mapped[str] = mapped_column(default="draft")  # draft, approved, running, paused, done
    language: Mapped[str] = mapped_column(String(10), default="en")
    product_id: Mapped[UUID | None]
    email_account_id: Mapped[UUID | None]
    follow_up: Mapped[bool] = mapped_column(default=False)
    autonomous: Mapped[bool] = mapped_column(default=False)
    approved_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    approved_at: Mapped[datetime | None]
    __table_args__ = own(
        ref("product_id", "products", "SET NULL"),
        ref("email_account_id", "email_accounts", "SET NULL"),
        CheckConstraint("status in ('draft','approved','running','paused','done')", name="status"),
    )


class CampaignLead(TenantRow, Base):
    __tablename__ = "campaign_leads"
    campaign_id: Mapped[UUID]
    company_id: Mapped[UUID]
    __table_args__ = own(
        ref("campaign_id", "campaigns"),
        ref("company_id", "companies"),
        UniqueConstraint("campaign_id", "company_id"),
    )


class ContactPermission(TenantRow, Base):
    __tablename__ = "contact_permissions"
    company_id: Mapped[UUID]
    address_hash: Mapped[str]
    basis: Mapped[str]  # consent, existing_customer, request, documented_authorization
    evidence: Mapped[str]
    granted_at: Mapped[datetime]
    expires_at: Mapped[datetime | None]
    recorded_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    __table_args__ = own(ref("company_id", "companies"))


class Draft(TenantRow, Base):
    __tablename__ = "drafts"
    campaign_id: Mapped[UUID]
    company_id: Mapped[UUID]
    contact_id: Mapped[UUID]
    product_id: Mapped[UUID | None]
    email_account_id: Mapped[UUID]
    subject: Mapped[str]
    body: Mapped[str]
    language: Mapped[str] = mapped_column(String(10))
    # Each statement about the company with the source it came from.
    facts: Mapped[list[Any]] = jarr()
    origin: Mapped[str] = mapped_column(default="template")  # template, ai, person
    status: Mapped[str] = mapped_column(default="pending")  # pending, approved, rejected, sent
    follow_up_of: Mapped[UUID | None]
    version: Mapped[int] = mapped_column(default=1)
    __table_args__ = own(
        ref("campaign_id", "campaigns"),
        ref("company_id", "companies"),
        ref("contact_id", "business_contacts"),
        ref("product_id", "products", "SET NULL"),
        ref("email_account_id", "email_accounts"),
        Index(
            "uq_draft_first", "campaign_id", "company_id", unique=True,
            postgresql_where=text("follow_up_of is null and status <> 'rejected'"),
        ),
        CheckConstraint("status in ('pending','approved','rejected','sent')", name="status"),
    )


class Approval(TenantRow, Base):
    __tablename__ = "approvals"
    draft_id: Mapped[UUID]
    # Hash over recipient, sender, content, campaign and policy version.
    content_hash: Mapped[str]
    policy_version: Mapped[str]
    approved_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    automatic: Mapped[bool] = mapped_column(default=False)
    revoked_at: Mapped[datetime | None]
    __table_args__ = own(ref("draft_id", "drafts"))


class Message(TenantRow, Base):
    __tablename__ = "messages"
    direction: Mapped[str] = mapped_column(default="out")
    company_id: Mapped[UUID]
    draft_id: Mapped[UUID | None]
    email_account_id: Mapped[UUID | None]
    delivery: Mapped[str] = mapped_column(default="sandbox")  # sandbox, live
    state: Mapped[str] = mapped_column(default="RESERVED")
    not_before: Mapped[datetime | None]
    idempotency_key: Mapped[str | None]
    provider_id: Mapped[str | None]
    address: Mapped[str]
    subject: Mapped[str] = mapped_column(default="")
    body: Mapped[str] = mapped_column(default="")
    category: Mapped[str | None]
    suggestion: Mapped[str | None]
    handled_at: Mapped[datetime | None]
    sent_at: Mapped[datetime | None]
    error: Mapped[str | None]
    __table_args__ = own(
        ref("company_id", "companies"),
        ref("draft_id", "drafts"),
        ref("email_account_id", "email_accounts"),
        UniqueConstraint("tenant_id", "idempotency_key"),
        CheckConstraint("direction in ('in','out')", name="direction"),
        CheckConstraint(
            "state in ('RESERVED','DISPATCHING','SENT','FAILED','UNCERTAIN','CANCELLED','BLOCKED','RECEIVED')",
            name="state",
        ),
        Index("ix_messages_provider", "provider_id"),
    )


class EmailEvent(TenantRow, Base):
    __tablename__ = "email_events"
    message_id: Mapped[UUID]
    kind: Mapped[str]
    data: Mapped[dict[str, Any]] = jobj()
    __table_args__ = own(ref("message_id", "messages"))


class Suppression(Row, Base):
    """Kept after a workspace is deleted, as a keyed hash only, so that an
    opt-out survives. tenant_id is empty for a platform-wide entry."""

    __tablename__ = "suppression_list"
    tenant_id: Mapped[UUID | None]
    address_hash: Mapped[str] = mapped_column(index=True)
    reason: Mapped[str]
    __table_args__ = (
        Index("uq_suppression", text("coalesce(tenant_id::text,'')"), "address_hash", unique=True),
    )


class FollowUp(TenantRow, Base):
    __tablename__ = "followup_tasks"
    message_id: Mapped[UUID]
    company_id: Mapped[UUID]
    due_at: Mapped[datetime]
    state: Mapped[str] = mapped_column(default="WAITING")  # WAITING, DRAFTED, CANCELLED
    reason: Mapped[str] = mapped_column(default="")
    __table_args__ = own(
        ref("message_id", "messages"), ref("company_id", "companies"), UniqueConstraint("message_id")
    )


# ---- CRM ----


class Opportunity(TenantRow, Base):
    __tablename__ = "opportunities"
    company_id: Mapped[UUID]
    title: Mapped[str]
    stage: Mapped[str]
    amount: Mapped[int | None] = mapped_column(BigInteger)
    currency: Mapped[str | None] = mapped_column(String(3))
    owner_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    campaign_id: Mapped[UUID | None]
    closed_at: Mapped[datetime | None]
    version: Mapped[int] = mapped_column(default=1)
    __table_args__ = own(
        ref("company_id", "companies"),
        ref("campaign_id", "campaigns", "SET NULL"),
        UniqueConstraint("company_id"),
        CheckConstraint("amount is null or (amount >= 0 and currency is not null)", name="amount"),
    )


class Note(TenantRow, Base):
    __tablename__ = "notes"
    company_id: Mapped[UUID]
    author_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    text: Mapped[str]
    __table_args__ = own(ref("company_id", "companies"))


class Todo(TenantRow, Base):
    __tablename__ = "tasks"
    company_id: Mapped[UUID | None]
    title: Mapped[str]
    due_at: Mapped[datetime | None]
    done_at: Mapped[datetime | None]
    __table_args__ = own(ref("company_id", "companies"))


class Meeting(TenantRow, Base):
    __tablename__ = "meetings"
    company_id: Mapped[UUID]
    title: Mapped[str]
    starts_at: Mapped[datetime]
    minutes: Mapped[int] = mapped_column(default=30)
    timezone: Mapped[str]
    place: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="planned")
    __table_args__ = own(ref("company_id", "companies"))


class Proposal(TenantRow, Base):
    __tablename__ = "proposals"
    company_id: Mapped[UUID]
    number: Mapped[str]
    title: Mapped[str]
    lines: Mapped[list[Any]] = jarr()
    total: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3))
    terms: Mapped[str] = mapped_column(default="")
    valid_until: Mapped[date]
    status: Mapped[str] = mapped_column(default="draft")  # draft, approved, accepted, declined
    approved_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    __table_args__ = own(ref("company_id", "companies"), UniqueConstraint("tenant_id", "number"))


class Customer(TenantRow, Base):
    __tablename__ = "customers"
    company_id: Mapped[UUID]
    since: Mapped[date]
    renewal_on: Mapped[date | None]
    __table_args__ = own(ref("company_id", "companies"), UniqueConstraint("company_id"))


class Revenue(TenantRow, Base):
    __tablename__ = "revenue_records"
    customer_id: Mapped[UUID]
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3))
    received_on: Mapped[date]
    campaign_id: Mapped[UUID | None]
    note: Mapped[str] = mapped_column(default="")
    __table_args__ = own(
        ref("customer_id", "customers"),
        ref("campaign_id", "campaigns", "SET NULL"),
        CheckConstraint("amount > 0", name="amount"),
    )


# ---- Agents and jobs ----


class AgentConfig(TenantRow, Base):
    __tablename__ = "agent_configs"
    name: Mapped[str]
    goal: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="draft")  # draft, active, paused
    countries: Mapped[list[str]] = tarr()
    industries: Mapped[list[str]] = tarr()
    keywords: Mapped[list[str]] = tarr()
    source: Mapped[str] = mapped_column(default="demo")
    language: Mapped[str] = mapped_column(String(10), default="en")
    campaign_id: Mapped[UUID | None]
    daily_companies: Mapped[int] = mapped_column(default=10)
    version: Mapped[int] = mapped_column(default=1)
    __table_args__ = own(
        ref("campaign_id", "campaigns", "SET NULL"),
        CheckConstraint("status in ('draft','active','paused')", name="status"),
        CheckConstraint("daily_companies between 1 and 100", name="daily"),
    )


class AgentRun(TenantRow, Base):
    __tablename__ = "agent_runs"
    agent_id: Mapped[UUID]
    # manual:<uuid> or daily:<date>; the unique key stops a second daily run.
    run_key: Mapped[str]
    state: Mapped[str] = mapped_column(default="QUEUED")
    test: Mapped[bool] = mapped_column(default=False)
    counts: Mapped[dict[str, Any]] = jobj()
    finished_at: Mapped[datetime | None]
    __table_args__ = own(ref("agent_id", "agent_configs"), UniqueConstraint("agent_id", "run_key"))


class AgentTask(TenantRow, Base):
    __tablename__ = "agent_tasks"
    run_id: Mapped[UUID | None]
    company_id: Mapped[UUID | None]
    type: Mapped[str]
    input: Mapped[dict[str, Any]] = jobj()
    output: Mapped[dict[str, Any]] = jobj()
    state: Mapped[str] = mapped_column(default="QUEUED")
    idempotency_key: Mapped[str]
    attempt: Mapped[int] = mapped_column(default=0)
    max_attempts: Mapped[int] = mapped_column(default=3)
    not_before: Mapped[datetime] = mapped_column(server_default=func.now())
    lease_until: Mapped[datetime | None]
    lease: Mapped[UUID | None]
    trace_id: Mapped[str] = mapped_column(default="")
    error: Mapped[str | None]
    finished_at: Mapped[datetime | None]
    __table_args__ = own(
        ref("run_id", "agent_runs"),
        ref("company_id", "companies"),
        UniqueConstraint("tenant_id", "idempotency_key"),
        CheckConstraint(
            "state in ('QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED','BLOCKED')", name="state"
        ),
        Index("ix_agent_tasks_ready", "state", "not_before"),
    )


class Schedule(TenantRow, Base):
    __tablename__ = "schedules"
    agent_id: Mapped[UUID | None]
    job: Mapped[str]
    at: Mapped[str] = mapped_column(String(5))  # HH:MM in the workspace's time zone
    enabled: Mapped[bool] = mapped_column(default=True)
    last_on: Mapped[date | None]
    __table_args__ = own(ref("agent_id", "agent_configs"), UniqueConstraint("tenant_id", "agent_id", "job"))


class Outbox(Row, Base):
    __tablename__ = "outbox"
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    topic: Mapped[str]
    payload: Mapped[dict[str, Any]] = jobj()
    published_at: Mapped[datetime | None] = mapped_column(index=True)


class DeadLetter(TenantRow, Base):
    __tablename__ = "dead_letter_jobs"
    task_id: Mapped[UUID]
    type: Mapped[str]
    error: Mapped[str]
    resolved_at: Mapped[datetime | None]
    __table_args__ = own()


class Report(TenantRow, Base):
    __tablename__ = "reports"
    day: Mapped[date]
    data: Mapped[dict[str, Any]] = jobj()
    __table_args__ = own(UniqueConstraint("tenant_id", "day"))


class Notification(TenantRow, Base):
    __tablename__ = "notifications"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str]
    data: Mapped[dict[str, Any]] = jobj()
    read_at: Mapped[datetime | None]
    pushed_at: Mapped[datetime | None]
    __table_args__ = own()


# ---- Billing ----


class Plan(Base):
    __tablename__ = "plans"
    code: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    monthly_price: Mapped[int | None] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    research_quota: Mapped[int]
    agents: Mapped[int]
    seats: Mapped[int]
    ai_monthly: Mapped[int] = mapped_column(BigInteger)
    live_outbound: Mapped[bool] = mapped_column(default=False)
    # Product identifiers per store, set by the platform owner.
    store_products: Mapped[dict[str, Any]] = jobj()
    public: Mapped[bool] = mapped_column(default=True)


class Subscription(TenantRow, Base):
    __tablename__ = "subscriptions"
    provider: Mapped[str]
    external_id: Mapped[str]
    plan: Mapped[str] = mapped_column(ForeignKey("plans.code"))
    status: Mapped[str]  # active, grace, cancelled, expired, refunded
    period_end: Mapped[datetime | None]
    event_at: Mapped[datetime]
    __table_args__ = own(UniqueConstraint("provider", "external_id"))


class StoreTransaction(TenantRow, Base):
    __tablename__ = "store_transactions"
    provider: Mapped[str]
    external_id: Mapped[str]
    data: Mapped[dict[str, Any]] = jobj()
    __table_args__ = own(UniqueConstraint("provider", "external_id"))


class Entitlement(TenantRow, Base):
    __tablename__ = "entitlements"
    plan: Mapped[str] = mapped_column(ForeignKey("plans.code"))
    source: Mapped[str]
    valid_until: Mapped[datetime | None]
    __table_args__ = own(UniqueConstraint("tenant_id"))


class CreditEntry(Row, Base):
    """Append-only. A hold is `reserve`; `commit` and `release` close it."""

    __tablename__ = "credit_ledger"
    tenant_id: Mapped[UUID] = mapped_column(index=True)
    unit: Mapped[str]  # ai_usd_micro, research
    entry: Mapped[str]
    amount: Mapped[int] = mapped_column(BigInteger)
    reservation: Mapped[UUID] = mapped_column(index=True)
    month: Mapped[date]
    reference: Mapped[str] = mapped_column(default="")
    __table_args__ = (
        UniqueConstraint("reservation", "entry"),
        CheckConstraint("entry in ('reserve','commit','release','grant')", name="entry"),
        CheckConstraint("amount >= 0", name="amount"),
        Index("ix_ledger_month", "tenant_id", "unit", "month"),
    )


class UsageLog(TenantRow, Base):
    __tablename__ = "usage_logs"
    provider: Mapped[str]
    model: Mapped[str] = mapped_column(default="")
    purpose: Mapped[str]
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_micro: Mapped[int] = mapped_column(BigInteger, default=0)
    estimated: Mapped[bool] = mapped_column(default=False)
    __table_args__ = own()


class BudgetLimit(TenantRow, Base):
    __tablename__ = "budget_limits"
    unit: Mapped[str]
    monthly: Mapped[int] = mapped_column(BigInteger)
    __table_args__ = own(UniqueConstraint("tenant_id", "unit"))


# ---- Governance ----


class CountryPolicy(Row, Base):
    """What may be sent to whom, in one country. Nothing is allowed without a
    reviewed row that has not expired."""

    __tablename__ = "country_policies"
    country: Mapped[str] = mapped_column(ForeignKey("country_config.code"), index=True)
    version: Mapped[str]
    enabled: Mapped[bool] = mapped_column(default=False)
    recipient_types: Mapped[list[str]] = tarr()
    requires_permission: Mapped[bool] = mapped_column(default=True)
    window_start: Mapped[int] = mapped_column(default=9)
    window_end: Mapped[int] = mapped_column(default=17)
    weekdays_only: Mapped[bool] = mapped_column(default=True)
    source_url: Mapped[str]
    reviewer: Mapped[str]
    reviewed_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    sandbox_only: Mapped[bool] = mapped_column(default=True)
    __table_args__ = (UniqueConstraint("country", "version"),)


class PolicyDecision(TenantRow, Base):
    __tablename__ = "policy_decisions"
    draft_id: Mapped[UUID]
    moment: Mapped[str]  # preview, approve, dispatch
    outcome: Mapped[str]
    reason: Mapped[str] = mapped_column(default="")
    checks: Mapped[list[Any]] = jarr()
    policy_version: Mapped[str] = mapped_column(default="")
    __table_args__ = own(ref("draft_id", "drafts"))


class AuditLog(Row, Base):
    """Append-only. Holds identifiers, never message text or addresses."""

    __tablename__ = "audit_logs"
    tenant_id: Mapped[UUID | None] = mapped_column(index=True)
    actor: Mapped[str]
    action: Mapped[str]
    subject: Mapped[str] = mapped_column(default="")
    data: Mapped[dict[str, Any]] = jobj()


class AbuseCase(Row, Base):
    __tablename__ = "abuse_cases"
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    signal: Mapped[str]
    detail: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="open")
    __table_args__ = (UniqueConstraint("tenant_id", "signal", "detail"),)


class DeletionRequest(Row, Base):
    """Kept after the erase as proof that it happened; holds no content."""

    __tablename__ = "deletion_requests"
    tenant_id: Mapped[UUID]
    kind: Mapped[str]  # export, delete
    status: Mapped[str] = mapped_column(default="pending")
    due_at: Mapped[datetime]
    done_at: Mapped[datetime | None]
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class PlatformFlag(Base):
    __tablename__ = "platform_flags"
    name: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[dict[str, Any]] = jobj()


class WebhookEvent(Row, Base):
    __tablename__ = "webhook_events"
    provider: Mapped[str]
    external_id: Mapped[str]
    __table_args__ = (UniqueConstraint("provider", "external_id"),)


class IdempotentReply(Row, Base):
    __tablename__ = "idempotent_replies"
    scope: Mapped[str]
    key: Mapped[str]
    fingerprint: Mapped[str]
    status: Mapped[int | None]
    body: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    __table_args__ = (UniqueConstraint("scope", "key"),)


# Tables with tenant_id that a workspace may see only for itself.
TENANT_TABLES = sorted(
    t.name for t in Base.metadata.tables.values() if "tenant_id" in t.c and t.name != "sessions"
)
# Rows with an empty tenant_id are shared and readable by every workspace.
SHARED_READ = {"industry_taxonomy", "suppression_list"}
APPEND_ONLY = ["audit_logs", "credit_ledger"]
