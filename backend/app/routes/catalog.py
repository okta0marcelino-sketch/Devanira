"""Business profile, products, claims, taxonomy, countries and senders."""

from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter
from pydantic import EmailStr, Field, HttpUrl
from sqlalchemy import func, select

from .. import accounts, delivery
from ..access import Ctx, need
from ..config import settings
from ..db import now
from ..errors import Problem
from ..governance import audit, flag, rights, workspace
from ..models import ApprovedClaim, Business, Country, CountryPolicy, EmailAccount, Industry, Product
from ..research import normal_domain
from ..security import seal
from ..seed import SECTORS, lestari_catalog
from .common import Body, Long, Text, one, view

router = APIRouter()
Codes = Field(default_factory=list, max_length=2000)


class BusinessIn(Body):
    name: Text
    domain: str | None = Field(None, max_length=250)
    description: Long = ""
    legal_name: str = Field("", max_length=200)
    postal_address: str = Field("", max_length=400)
    country: str | None = Field(None, pattern="^[A-Z]{2}$")
    # Fills an inactive catalog with the pilot's offer families.
    template: Literal["lestari"] | None = None


@router.get("/business")
def business(x: Ctx = need("read")):
    b = x.db.scalar(select(Business))
    return view(b) if b else None


@router.post("/businesses")
@router.put("/business")
def save_business(body: BusinessIn, x: Ctx = need("catalog")):
    domain = normal_domain(body.domain)
    if body.domain and not domain:
        raise Problem(422, "bad_domain", "Enter a domain such as example.com.")
    b = x.db.scalar(select(Business))
    if not b:
        b = Business(id=uuid4(), tenant_id=x.tenant)
        x.db.add(b)
    if domain != b.domain:
        b.domain_verified_at = None
    for k, v in body.model_dump(exclude={"template", "domain"}).items():
        setattr(b, k, v)
    b.domain, b.confirmed_at = domain, now()
    if body.template == "lestari":
        lestari_catalog(x.db)
    x.db.flush()
    audit(x.db, x.user, "business_saved", b.id)
    return view(b)


class ProductIn(Body):
    sku: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9._-]+$")
    name: Text
    description: Long = ""
    deliverables: list[Text] = Codes
    exclusions: list[Text] = Codes
    industries: list[str] = Codes
    solves: list[str] = Codes
    discovery_question: str = Field("", max_length=300)
    min_price: int | None = Field(None, ge=0, le=10**13)
    currency: str | None = Field(None, pattern="^[A-Z]{3}$")
    price_approved: bool = False
    capacity: str = Field("", max_length=300)
    sla: str = Field("", max_length=300)
    portfolio_url: HttpUrl | None = None
    disclaimer: str = Field("", max_length=1000)
    active: bool = False


def check_product(x: Ctx, body: ProductIn, sku_owner: UUID | None) -> dict:
    known = set(x.db.scalars(select(Industry.code)))
    if bad := [c for c in body.industries if c not in known]:
        raise Problem(422, "unknown_industry", "An industry is not in the taxonomy.", codes=bad)
    if (body.min_price is None) != (body.currency is None) or (body.price_approved and body.min_price is None):
        raise Problem(422, "price_incomplete", "Give both a price and its currency.")
    if body.active and not (body.solves and body.description):
        raise Problem(422, "product_incomplete", "An active product needs a description and the needs it solves.")
    twin = x.db.scalar(select(Product.id).where(Product.sku == body.sku))
    if twin and twin != sku_owner:
        raise Problem(409, "duplicate", "Another product uses this SKU.")
    v = body.model_dump()
    v["portfolio_url"] = str(body.portfolio_url) if body.portfolio_url else None
    return v


@router.get("/products")
def products(x: Ctx = need("read")):
    return {"items": [view(p) for p in x.db.scalars(select(Product).order_by(Product.created_at, Product.sku))]}


@router.post("/products", status_code=201)
def add_product(body: ProductIn, x: Ctx = need("catalog")):
    p = Product(id=uuid4(), tenant_id=x.tenant, **check_product(x, body, None))
    x.db.add(p)
    x.db.flush()
    audit(x.db, x.user, "product_created", p.id)
    return view(p)


@router.put("/products/{pid}")
def edit_product(pid: UUID, body: ProductIn, x: Ctx = need("catalog")):
    p = one(x.db, Product, pid, "Product", lock=True)
    old = p.min_price, p.price_approved
    for k, v in check_product(x, body, pid).items():
        setattr(p, k, v)
    x.db.flush()
    audit(x.db, x.user, "product_changed", p.id, price_changed=old != (p.min_price, p.price_approved), active=p.active)
    return view(p)


class ClaimIn(Body):
    text: str = Field(min_length=3, max_length=500)
    product_id: UUID | None = None
    evidence_url: HttpUrl


@router.get("/claims")
def claims(x: Ctx = need("read")):
    return {"items": [view(c) for c in x.db.scalars(select(ApprovedClaim).order_by(ApprovedClaim.created_at))]}


@router.post("/claims", status_code=201)
def add_claim(body: ClaimIn, x: Ctx = need("catalog")):
    if body.product_id:
        one(x.db, Product, body.product_id, "Product")
    c = ApprovedClaim(id=uuid4(), tenant_id=x.tenant, text=body.text, product_id=body.product_id,
                      evidence_url=str(body.evidence_url), approved_by=x.user)
    x.db.add(c)
    x.db.flush()
    audit(x.db, x.user, "claim_approved", c.id)
    return view(c)


@router.delete("/claims/{cid}")
def delete_claim(cid: UUID, x: Ctx = need("catalog")):
    x.db.delete(one(x.db, ApprovedClaim, cid, "Statement"))
    audit(x.db, x.user, "claim_removed", cid)
    return {}


# ---- Taxonomy and countries ----


def industry_view(i: Industry) -> dict:
    return {"code": i.code, "parent": i.parent, "sector": i.sector, "names": i.names, "aliases": i.aliases,
            "solutions": i.solutions, "regulated": i.regulated, "public_body": i.public_body, "scheme": i.scheme,
            "version": i.version, "source_codes": i.source_codes, "custom": i.tenant_id is not None}


@router.get("/taxonomy")
def taxonomy(x: Ctx = need("read"), q: str = "", sector: str | None = None):
    rows = x.db.scalars(select(Industry).order_by(Industry.code)).all()
    if sector:
        rows = [r for r in rows if r.sector == sector]
    if q := q.strip().lower():
        rows = [r for r in rows if any(q in str(t).lower() for t in [r.code, *r.names.values(), *r.aliases])]
    return {"sectors": SECTORS, "items": [industry_view(r) for r in rows]}


class IndustryIn(Body):
    code: str = Field(pattern=r"^[a-z][a-z0-9_]{1,59}$")
    parent: str
    names: dict[str, Text]
    aliases: list[Text] = Codes
    solutions: list[str] = Codes
    regulated: bool = False
    source_codes: dict[str, list[str]] = Field(default_factory=dict)


class Import(Body):
    items: list[IndustryIn] = Field(min_length=1, max_length=2000)


@router.post("/taxonomy", status_code=201)
def import_taxonomy(body: Import, x: Ctx = need("catalog")):
    """All or nothing. A parent may be in the shared list or earlier in this one."""
    known = {i.code: (i.sector, i.tenant_id, i.regulated or i.public_body) for i in x.db.scalars(select(Industry))}
    for i in body.items:
        if "en" not in i.names and "id" not in i.names:
            raise Problem(422, "name_missing", f"{i.code} needs an English or Indonesian name.")
        if i.code in known:
            raise Problem(409, "duplicate", f"{i.code} already exists.")
        if i.parent not in known:
            raise Problem(422, "unknown_parent", f"The parent of {i.code} does not exist.")
        sector, _, careful = known[i.parent]
        names = {**i.names, "en": i.names.get("en") or i.names["id"]}
        # An entry below a regulated one stays regulated.
        x.db.add(Industry(tenant_id=x.tenant, code=i.code, parent=i.parent, sector=sector, names=names, aliases=i.aliases,
                          solutions=i.solutions, regulated=i.regulated or careful, scheme="CUSTOM", source_codes=i.source_codes))
        known[i.code] = (sector, x.tenant, i.regulated or careful)
    audit(x.db, x.user, "taxonomy_imported", count=len(body.items))
    return {"added": len(body.items)}


@router.get("/countries")
def countries(x: Ctx = need("read")):
    current = {}
    for p in x.db.scalars(select(CountryPolicy).where(CountryPolicy.enabled).order_by(CountryPolicy.reviewed_at)):
        current[p.country] = p
    out = []
    for c in x.db.scalars(select(Country).order_by(Country.name)):
        p = current.get(c.code)
        state = "research_only" if not p else "expired" if p.expires_at <= now() else "sandbox_only" if p.sandbox_only else "reviewed"
        out.append(view(c) | {"policy": state, "policy_version": p.version if p else None,
                              "policy_expires_at": p.expires_at if p else None})
    return {"items": out}


# ---- Senders ----


class SenderIn(Body):
    kind: Literal["smtp"] = "smtp"
    from_name: Text
    from_email: EmailStr
    reply_to: EmailStr | None = None
    host: str = Field(min_length=3, max_length=250, pattern=r"^[A-Za-z0-9.-]+$")
    port: Literal[587, 2525] = 587
    username: str = Field(max_length=250)
    password: str = Field(min_length=1, max_length=500)
    dkim_selector: str = Field(min_length=1, max_length=63, pattern=r"^[\w-]+$")


def sender_view(a: EmailAccount) -> dict:
    return view(a) | {"has_password": bool(a.sealed_password)}


@router.get("/senders")
def senders(x: Ctx = need("read")):
    return {"items": [sender_view(a) for a in x.db.scalars(select(EmailAccount).order_by(EmailAccount.created_at))]}


@router.post("/senders", status_code=201)
def add_sender(body: SenderIn, x: Ctx = need("settings")):
    if x.db.scalar(select(EmailAccount.id).where(EmailAccount.from_email == body.from_email.lower())):
        raise Problem(409, "duplicate", "This sender exists already.")
    a = EmailAccount(id=uuid4(), tenant_id=x.tenant, **body.model_dump(exclude={"password", "from_email"}),
                     from_email=body.from_email.lower(), checks={})
    a.sealed_password = seal(body.password, f"email:{a.id}")
    x.db.add(a)
    token = accounts.business_token(x.db)
    x.db.flush()
    audit(x.db, x.user, "sender_added", a.id)
    return sender_view(a) | {"dns_record": f"prospectra-verify={token}"}


@router.post("/senders/{sid}/verify")
def verify_sender(sid: UUID, x: Ctx = need("settings")):
    """Reads DNS now: our token proves ownership, and SPF, DKIM and DMARC must be there."""
    a = one(x.db, EmailAccount, sid, "Sender", lock=True)
    if a.kind == "sandbox":
        raise Problem(409, "wrong_state", "The sandbox sender needs no verification.")
    domain, token = a.from_email.partition("@")[2], accounts.business_token(x.db)
    owned = delivery.owns_domain(domain, token)
    a.checks = delivery.domain_checks(domain, a.dkim_selector) | {"owned": owned}
    a.verified_at = (a.verified_at or now()) if owned else None
    audit(x.db, x.user, "sender_checked", a.id, ok=a.checks["ok"], owned=owned)
    return sender_view(a) | {"dns_record": f"prospectra-verify={token}"}


@router.delete("/senders/{sid}")
def remove_sender(sid: UUID, x: Ctx = need("settings")):
    a = one(x.db, EmailAccount, sid, "Sender", lock=True)
    if a.kind == "sandbox":
        raise Problem(409, "wrong_state", "The sandbox sender stays.")
    a.sealed_password, a.verified_at, a.healthy = None, None, False
    audit(x.db, x.user, "sender_disconnected", a.id)
    return {}


class Live(Body):
    on: bool
    confirm: str = ""


def live_steps(x: Ctx) -> list[dict]:
    b = x.db.scalar(select(Business))
    ready = x.db.scalar(select(func.count()).select_from(EmailAccount).where(
        EmailAccount.kind == "smtp", EmailAccount.verified_at.is_not(None), EmailAccount.healthy,
        EmailAccount.checks["ok"].as_boolean()))
    reviewed = x.db.scalar(select(func.count()).select_from(CountryPolicy).where(
        CountryPolicy.enabled, CountryPolicy.sandbox_only.is_(False), CountryPolicy.expires_at > now()))
    return [
        {"step": "server", "done": settings().outbound_live},
        {"step": "platform", "done": bool(flag(x.db, "live_outbound").get("on"))},
        {"step": "plan", "done": rights(x.db, x.tenant).plan.live_outbound},
        {"step": "identity", "done": bool(b and b.legal_name.strip() and b.postal_address.strip())},
        {"step": "sender", "done": bool(ready)},
        {"step": "country_policy", "done": bool(reviewed)},
    ]


@router.get("/workspace/live-email")
def live_state(x: Ctx = need("read")):
    return {"on": workspace(x.db).live_outbound, "steps": live_steps(x)}


@router.post("/workspace/live-email")
def live_email(body: Live, x: Ctx = need("settings")):
    if body.on:
        if x.role != "owner":
            raise Problem(403, "permission_denied", "Only an owner can activate real email.")
        if missing := [s["step"] for s in live_steps(x) if not s["done"]]:
            raise Problem(409, "not_ready", "Real email cannot be activated yet.", missing=missing)
        if body.confirm != "SEND REAL EMAIL":
            raise Problem(422, "confirm_required", "Type SEND REAL EMAIL to confirm.")
    workspace(x.db).live_outbound = body.on
    audit(x.db, x.user, "live_email_on" if body.on else "live_email_off")
    return {"on": body.on}


