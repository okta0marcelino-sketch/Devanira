"""Reference data and the pilot catalog. Safe to run again: existing rows that
an administrator may have changed are left alone."""

from datetime import timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .db import now
from .models import Country, CountryPolicy, Industry, Plan, Product, Role

DATA = Path(__file__).parent / "data"
SECTORS = ("primary", "secondary", "tertiary", "quaternary", "quinary")

ROLES = {
    "owner": ["read", "research", "draft", "approve", "crm", "agents", "catalog", "settings",
              "members", "billing", "compliance", "privacy"],
    "manager": ["read", "research", "draft", "approve", "crm", "agents", "catalog"],
    "operator": ["read", "research", "draft", "crm"],
    "compliance": ["read", "compliance"],
    "viewer": ["read"],
}
# Hypotheses from the blueprint. Edit them in the plans table, not here.
PLANS = [
    # code, name, minor units, research, agents, seats, AI micro-USD, live email
    ("free", "Free", 0, 10, 1, 1, 100_000, False),
    ("starter", "Starter", 900, 100, 1, 1, 1_000_000, True),
    ("growth", "Growth", 2900, 500, 3, 2, 3_000_000, True),
    ("team", "Team", 7900, 1500, 10, 5, 5_000_000, True),
    ("enterprise", "Enterprise", None, 10000, 50, 100, 20_000_000, True),
]


def _rows(name: str, width: int):
    for line in (DATA / name).read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            cells = [c.strip() for c in line.split("|")]
            yield (cells + [""] * width)[:max(width, len(cells))]


def _list(cell: str) -> list[str]:
    return [x.strip() for x in cell.split(",") if x.strip()]


def taxonomy_rows():
    for c in _rows("taxonomy.txt", 10):
        # Rows without tags may carry extra separators; the last cell is ISIC.
        isic = c[-1] if len(c) > 10 else c[9]
        yield dict(
            code=c[0], parent=c[1] or None, sector=c[2], names={"en": c[3], "id": c[4]},
            aliases=_list(c[5]), solutions=_list(c[6]), osm=_list(c[7]),
            regulated="R" in c[8], public_body="P" in c[8],
            source_codes={"ISIC4": _list(isic)} if isic else {},
        )


def reference(db: Session) -> None:
    for name, permissions in ROLES.items():
        stmt = insert(Role).values(name=name, permissions=permissions)
        db.execute(stmt.on_conflict_do_update(index_elements=["name"], set_={"permissions": permissions}))
    for code, name, price, research, agents, seats, ai, live in PLANS:
        db.execute(
            insert(Plan).values(
                code=code, name=name, monthly_price=price, research_quota=research, agents=agents,
                seats=seats, ai_monthly=ai, live_outbound=live, public=True, currency="USD",
            ).on_conflict_do_nothing()
        )
    for code, name, tz, lang, cur in _rows("countries.txt", 5):
        db.execute(
            insert(Country).values(code=code, name=name, timezone=tz, language=lang, currency=cur, demo=False)
            .on_conflict_do_nothing()
        )
    db.execute(
        insert(Country).values(
            code="ZZ", name="Demo country", timezone="Asia/Jakarta", language="en", currency="USD", demo=True
        ).on_conflict_do_nothing()
    )
    have = set(db.scalars(select(Industry.code).where(Industry.tenant_id.is_(None))))
    db.add_all(Industry(**row) for row in taxonomy_rows() if row["code"] not in have)
    # The only policy that ships enabled covers the invented demo country and
    # can never be used for live email. Real countries stay blocked until a
    # reviewer records a policy.
    if not db.scalar(select(CountryPolicy).where(CountryPolicy.country == "ZZ")):
        db.add(
            CountryPolicy(
                country="ZZ", version="demo-1", enabled=True, sandbox_only=True,
                recipient_types=["business_role"], requires_permission=False,
                window_start=0, window_end=24, weekdays_only=False,
                source_url="https://example.com/demo-policy", reviewer="Built-in demo",
                reviewed_at=now(), expires_at=now() + timedelta(days=3650),
            )
        )


# The offer families from the blueprint. They start inactive: the owner turns
# on what the team can really deliver, and adds prices and portfolio.
LESTARI = [
    ("WEB", "Website and redesign", "Company profile, catalog or landing page.",
     ["website", "catalog", "multilingual", "ordering"], "What should the website achieve, and for whom?"),
    ("APP", "Mobile and web applications", "Customer application, PWA or internal portal.",
     ["booking", "ordering", "website"], "Which process needs to become simpler?"),
    ("SOFT", "Custom software", "ERP, CRM or inventory within an agreed scope.",
     ["inventory", "crm", "dashboard"], "Which systems do you use today?"),
    ("AI", "AI and automation", "Assistant, API integration or workflow automation.",
     ["automation"], "Which repetitive tasks are worth automating?"),
    ("DATA", "Data and reporting", "Dashboards, data pipelines and analytics.",
     ["dashboard"], "Which data is available and may be processed?"),
    ("QA", "IT consulting and QA", "Needs assessment, testing and test automation.",
     ["qa"], "How does your delivery process work today?"),
    ("CARE", "Maintenance and hosting", "Support, monitoring and updates.",
     ["maintenance"], "What service level and environment do you have?"),
    ("PARTNER", "White-label partnership", "Development capacity for agencies.",
     ["partner", "procurement"], "Which contract model do you prefer?"),
]


def lestari_catalog(db: Session) -> None:
    tenant = db.info["tenant"]
    have = set(db.scalars(select(Product.sku)))
    for sku, name, description, solves, question in LESTARI:
        if sku not in have:
            db.add(Product(tenant_id=tenant, sku=sku, name=name, description=description,
                           solves=solves, discovery_question=question))
