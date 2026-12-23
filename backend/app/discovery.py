"""Where company names come from. Each source states its terms, and each
candidate keeps the address of the page that shows it."""

import re
from dataclasses import dataclass
from datetime import UTC, date, datetime

import httpx
from sqlalchemy import select, text

from .config import settings
from .db import now, system_tx
from .errors import Problem
from .governance import flag, set_flag
from .models import AgentConfig, Country, Industry
from .research import normal_domain
from .security import seal, unseal


@dataclass
class Candidate:
    name: str
    domain: str | None
    country: str | None
    industry: str | None
    source_url: str
    excerpt: str
    terms: str
    demo: bool = False
    size: str | None = None


# Invented companies for the demo country. Their pages are part of this file,
# so the whole flow can be tried without touching anybody's website.
_HEAD = '<!doctype html><html lang="en"><head><title>{t}</title><meta name="description" content="{d}">{v}</head><body>'
_V = '<meta name="viewport" content="width=device-width">'
DEMO: list[tuple[str, str, str, str, str]] = [
    ("Nusa Pixel Studio (demo)", "nusa-pixel.example", "agency", "small",
     _HEAD.format(t="Nusa Pixel Studio", d="Branding and web design studio.", v=_V)
     + "<h1>Our services</h1><p>We design brands and websites. We are looking for a white-label development partner for 2027 projects.</p>"
       '<a href="mailto:partners@nusa-pixel.example">Write to us</a></body></html>'),
    ("Rimba Boutique Hotel (demo)", "rimba-hotel.example", "hotel", "medium",
     _HEAD.format(t="Rimba Boutique Hotel", d="Twenty rooms by the forest.", v="")
     + "<h1>Rooms by the forest</h1><p>Call us to ask about rooms and dates. Breakfast is included.</p>"
       '<a href="mailto:info@rimba-hotel.example">Contact</a></body></html>'),
    ("Kopi Lintang Roastery (demo)", "kopi-lintang.example", "roastery", "small",
     _HEAD.format(t="Kopi Lintang", d="Small batch coffee roaster.", v="")
     + "<h1>Fresh coffee every week</h1><p>We roast on Tuesdays and Fridays. Visit the roastery to buy beans.</p>"
       '<a href="mailto:hello@kopi-lintang.example">Say hello</a></body></html>'),
    ("Sehat Bersama Clinic (demo)", "sehat-bersama.example", "clinic", "medium",
     _HEAD.format(t="Sehat Bersama Clinic", d="Neighbourhood clinic.", v=_V)
     + "<h1>Family clinic</h1><p>Open from Monday to Saturday. Please call to make a visit.</p>"
       '<a href="mailto:admin@sehat-bersama.example">Office</a></body></html>'),
    ("Kota Contoh Public Works (demo)", "publicworks.example", "government", "large",
     _HEAD.format(t="Kota Contoh Public Works", d="City department.", v=_V)
     + "<h1>Notices</h1><p>Call for tenders: maintenance of the city information portal. See the procurement page.</p>"
       '<a href="mailto:procurement@publicworks.example">Procurement</a></body></html>'),
    ("Tanpa Kontak Logistics (demo)", "tanpa-kontak.example", "freight", "medium",
     _HEAD.format(t="Tanpa Kontak Logistics", d="Freight forwarding.", v="")
     + "<h1>Freight forwarding</h1><p>We move goods between islands.</p></body></html>"),
]
DEMO_PAGES = {domain: html for _, domain, _, _, html in DEMO}


def demo(agent: AgentConfig, industries: list[Industry]) -> list[Candidate]:
    wanted = {i.code for i in industries}
    return [
        Candidate(name, domain, "ZZ", industry, f"https://{domain}/", "Invented demo company.",
                  "Built-in demo data", True, size)
        for name, domain, industry, size, _ in DEMO
        if not wanted or industry in wanted
    ]


def turn(items: list, count: int, day: date | None = None) -> list:
    """A few items a day, a different few each day, so a long choice is covered in full."""
    if len(items) <= count:
        return items
    start = (day or datetime.now(UTC).date()).toordinal() * count % len(items)
    return (items + items)[start:start + count]


# Searches cost money after the provider's free credit, so there is always a limit.
SEARCHES = 900


def brave_key() -> str:
    """The server's environment, or what the platform owner saved on the Platform page."""
    if settings().search_brave_key:
        return settings().search_brave_key
    with system_tx() as db:
        v = flag(db, "brave")
    try:
        return unseal(v["key"], "brave") if v.get("key") else ""
    except ValueError:
        return ""


def brave_state(db) -> dict:
    """What the owner may see. Never the key, only its last characters."""
    v, used, key = flag(db, "brave"), flag(db, "brave_used"), settings().search_brave_key
    return {"on_server": bool(key), "ends": key[-4:] if key else v.get("ends"), "limit": v.get("limit", SEARCHES),
            "used": used.get("n", 0) if used.get("month") == f"{now():%Y-%m}" else 0}


def brave_save(db, key: str, limit: int, remove: bool) -> None:
    if key and settings().search_brave_key:
        raise Problem(409, "set_on_server", "The key is set in the server's settings file, so it cannot be changed here.")
    v = dict(flag(db, "brave")) | {"limit": limit}
    if key:
        v |= {"key": seal(key, "brave"), "ends": key[-4:]}
    elif remove:
        v = {"limit": limit}
    set_flag(db, "brave", v)


def _count() -> None:
    """Takes one search from this month's limit before it is made."""
    with system_tx() as db:
        db.execute(text("select pg_advisory_xact_lock(hashtext('brave_used'))"))
        s = brave_state(db)
        if s["used"] >= s["limit"]:
            raise Problem(409, "search_limit", "This month's search limit is used up.")
        set_flag(db, "brave_used", {"month": f"{now():%Y-%m}", "n": s["used"] + 1})


def brave_search(http: httpx.Client, key: str, q: str, country: str, count: int = 20) -> list[dict]:
    def get(q: str, country: str) -> httpx.Response:
        _count()
        try:
            return http.get("https://api.search.brave.com/res/v1/web/search",
                            params={"q": q[:380], "country": country, "count": count},
                            headers={"X-Subscription-Token": key, "Accept": "application/json"})
        except httpx.HTTPError as e:
            raise Problem(502, "source_failed", "The search provider did not answer.") from e

    r = get(q, country)
    refused = r.status_code in (401, 403) or "TOKEN_INVALID" in r.text
    if r.status_code == 422 and not refused:
        # Brave does not know every country. Search everywhere and name the country instead.
        with system_tx() as db:
            name = db.scalar(select(Country.name).where(Country.code == country)) or ""
        r = get(f"{q[:300]} {name}".strip(), "ALL")
    if refused:
        raise Problem(409, "key_refused", "Brave refused the key.")
    if r.status_code != 200:
        raise Problem(502, "source_failed", f"The search provider answered {r.status_code}.")
    try:
        return [h for h in (r.json().get("web") or {}).get("results") or [] if isinstance(h, dict)]
    except (ValueError, AttributeError) as e:
        raise Problem(502, "source_failed", "The search provider did not answer.") from e


def brave_trial(client: httpx.Client | None = None) -> dict:
    """One real search, so the owner sees that the key works."""
    key = brave_key()
    if not key:
        return {"ok": False, "reason": "off"}
    http = client or httpx.Client(timeout=15)
    try:
        hits = brave_search(http, key, "hotel Yogyakarta", "ID", 5)
        return {"ok": bool(hits), "reason": "" if hits else "empty", "found": [str(h.get("title") or "")[:120] for h in hits[:3]]}
    except Problem as e:
        return {"ok": False, "reason": e.code, "message": e.message}
    finally:
        if client is None:
            http.close()


def brave(agent: AgentConfig, industries: list[Industry], client: httpx.Client | None = None) -> list[Candidate]:
    """Brave Search API. Needs the platform's own key and follows its terms."""
    key = brave_key()
    if not key:
        raise Problem(409, "source_unavailable", "No search provider is configured on this server.")
    http = client or httpx.Client(timeout=15)
    out: list[Candidate] = []
    try:
        industries = turn(industries, 4)
        names = [i.names.get(agent.language) or i.names["en"] for i in industries] or [""]
        for country in [c for c in agent.countries if c != "ZZ"][:3]:
            for i, name in enumerate(names):
                q = " ".join([name, *agent.keywords[:4]]).strip()
                if not q:
                    continue
                try:
                    hits = brave_search(http, key, q, country)
                except Problem:
                    if out:
                        return out  # what was paid for is used
                    raise
                for hit in hits:
                    domain = normal_domain(hit.get("url"))
                    if domain and not re.search(
                        r"(^|\.)(facebook|instagram|linkedin|youtube|tiktok|x|twitter|wikipedia|tokopedia|shopee|"
                        r"tripadvisor|google|reddit|medium|blogspot|wordpress)\.", domain
                    ):
                        title = re.split(r"\s[|–—-]\s", str(hit.get("title") or domain))[0][:120]
                        # The search country is where we looked, not proof of
                        # where the company is, so it stays unverified.
                        out.append(Candidate(title, domain, None, industries[i].code if industries else None,
                                             hit["url"], str(hit.get("description") or "")[:300], "Brave Search API"))
        return out
    finally:
        if client is None:
            http.close()


def openstreetmap(agent: AgentConfig, industries: list[Industry], client: httpx.Client | None = None) -> list[Candidate]:
    """OpenStreetMap through an Overpass server the operator may use.
    Data under ODbL: keep the attribution."""
    url = settings().overpass_url
    if not url:
        raise Problem(409, "source_unavailable", "No OpenStreetMap server is configured.")
    tags = turn([(i.code, t.split("=", 1)) for i in industries for t in i.osm], 6)
    countries = [c for c in agent.countries if c != "ZZ"][:2]
    if not tags or not countries:
        return []
    http = client or httpx.Client(timeout=60)
    out = []
    try:
        for country in countries:
            parts = "".join(f'nwr(area.a)["{k}"="{v}"]["name"]["website"];' for _, (k, v) in tags)
            query = f'[out:json][timeout:50];area["ISO3166-1"="{country}"][admin_level=2]->.a;({parts});out tags 60;'
            r = http.post(url, data={"data": query})
            if r.status_code != 200:
                raise Problem(502, "source_failed", f"The map server answered {r.status_code}.")
            for e in r.json().get("elements") or []:
                t = e.get("tags") or {}
                domain = normal_domain(t.get("website"))
                if domain and t.get("name"):
                    code = next((c for c, (k, v) in tags if t.get(k) == v), None)
                    out.append(Candidate(t["name"][:120], domain, country, code,
                                         f"https://www.openstreetmap.org/{e['type']}/{e['id']}",
                                         "Listed on OpenStreetMap with this website.",
                                         "© OpenStreetMap contributors, ODbL"))
        return out
    finally:
        if client is None:
            http.close()


SOURCES = {"demo": demo, "brave": brave, "openstreetmap": openstreetmap}


def available() -> dict[str, bool]:
    s = settings()
    return {"demo": True, "brave": bool(brave_key()), "openstreetmap": bool(s.overpass_url)}
