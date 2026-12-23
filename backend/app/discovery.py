"""Where company names come from. Each source states its terms, and each
candidate keeps the address of the page that shows it."""

import re
from dataclasses import dataclass
from datetime import UTC, date, datetime

import httpx

from .config import settings
from .errors import Problem
from .models import AgentConfig, Industry
from .research import normal_domain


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


def brave(agent: AgentConfig, industries: list[Industry], client: httpx.Client | None = None) -> list[Candidate]:
    """Brave Search API. Needs the platform's own key and follows its terms."""
    key = settings().search_brave_key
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
                r = http.get(
                    "https://api.search.brave.com/res/v1/web/search",
                    params={"q": q[:380], "country": country, "count": 20},
                    headers={"X-Subscription-Token": key, "Accept": "application/json"},
                )
                if r.status_code != 200:
                    raise Problem(502, "source_failed", f"The search provider answered {r.status_code}.")
                for hit in (r.json().get("web") or {}).get("results") or []:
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
    return {"demo": True, "brave": bool(s.search_brave_key), "openstreetmap": bool(s.overpass_url)}
