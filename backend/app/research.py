"""What a public page shows, and what it does not.

Rules, not a model, read the page. A finding is OBSERVED or CONFIRMED only with
an excerpt from a stored source. Something that was not found is UNKNOWN: it
never becomes "the company does not have it".
"""

import hashlib
import re
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .netfetch import Page

CONFIRMED, OBSERVED, INFERRED, UNKNOWN = "CONFIRMED", "OBSERVED", "INFERRED", "UNKNOWN"


@dataclass
class Finding:
    code: str
    level: str
    detail: str
    confidence: float
    excerpt: str = ""


@dataclass
class Reading:
    title: str = ""
    description: str = ""
    findings: list[Finding] = field(default_factory=list)
    contacts: list[tuple[str, str, str]] = field(default_factory=list)  # channel, value, excerpt
    links: list[str] = field(default_factory=list)


def normal_domain(value: str | None) -> str | None:
    """example.com from any way people write it, or None."""
    if not value:
        return None
    value = value.strip().lower()
    host = urlsplit(value if "://" in value else "//" + value).hostname or ""
    host = host.removeprefix("www.").rstrip(".")
    try:
        host = host.encode("idna").decode()
    except UnicodeError:
        return None
    ok = re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}", host)
    return host if ok else None


def evidence_hash(url: str, excerpt: str) -> str:
    return hashlib.sha256(f"{url}\n{excerpt}".encode()).hexdigest()


# A need the company states itself, in public.
STATED = [
    ("NEED_PARTNER", r"(?:looking for|seeking|mencari|membutuhkan)\s+(?:an?\s+)?(?:[\w-]+\s+){0,3}(?:development|technology|web|software|white[- ]label|it)\s+partner|mitra (?:pengembang|teknologi|it)"),
    ("NEED_TENDER", r"\b(?:request for (?:proposal|quotation|tender)s?|call for tenders?|invitation to (?:bid|tender)|pengumuman (?:lelang|tender)|undangan tender)\b"),
    ("NEED_PROJECT", r"(?:looking for|seeking|mencari|membutuhkan)\s+(?:an?\s+)?(?:[\w-]+\s+){0,3}(?:website|web developer|app developer|software developer|aplikasi|programmer|jasa website)"),
]
SEEN = [
    ("BOOKING_SEEN", r"\b(?:book (?:now|online|an? appointment)|make a reservation|reserve (?:now|a table)|reservasi|pesan (?:kamar|tempat)|buat janji)\b"),
    ("ORDERING_SEEN", r"\b(?:add to (?:cart|basket)|checkout|order online|tambah ke keranjang|beli sekarang|pesan online)\b"),
    ("CATALOG_SEEN", r"\b(?:our (?:products|menu|services)|product catalog(?:ue)?|katalog|daftar (?:produk|menu)|produk kami|layanan kami)\b"),
]
ROLE_BOX = re.compile(
    r"^(?:info|hello|hi|contact|sales|office|admin|support|enquir(?:y|ies)|inquir(?:y|ies)|marketing|"
    r"business|partners?|partnerships?|procurement|tender|kontak|halo|cs|customer(?:care|service)?|bd|team)$"
)


def _around(text: str, m: re.Match, room: int = 90) -> str:
    return " ".join(text[max(0, m.start() - room) : m.end() + room].split())


def read_page(page: Page, domain: str) -> Reading:
    soup = BeautifulSoup(page.text, "html.parser")
    tag = soup.find("html")
    lang = (tag.get("lang") or "").strip() if tag else ""
    title = " ".join(soup.title.get_text().split())[:200] if soup.title else ""
    meta = soup.find("meta", attrs={"name": re.compile("^description$", re.I)})
    viewport = soup.find("meta", attrs={"name": re.compile("^viewport$", re.I)})
    generator = soup.find("meta", attrs={"name": re.compile("^generator$", re.I)})
    out = Reading(title, " ".join((meta.get("content") or "").split())[:400] if meta else "")
    hrefs = [a["href"].strip() for a in soup.find_all("a", href=True)]
    alternates = {
        (x.get("hreflang") or "").split("-")[0].lower() for x in soup.find_all("link", hreflang=True)
    } - {"", "x"}
    # Scripts and hidden notes are not something the company says to visitors.
    for x in soup(["script", "style", "noscript", "template"]):
        x.decompose()
    text = " ".join(soup.get_text(" ").split())
    add = out.findings.append

    add(Finding("SITE_READ", OBSERVED, title or domain, 0.95, title or f"HTTP {page.status}"))
    if urlsplit(page.url).scheme == "http":
        add(Finding("NO_HTTPS", OBSERVED, "The page we read was served without https.", 0.9, page.url))
    if not viewport:
        add(Finding("NO_MOBILE_VIEWPORT", OBSERVED,
                    "The page we read has no mobile viewport setting.", 0.85, 'No <meta name="viewport">'))
    if page.seconds > 4:
        add(Finding("SLOW_RESPONSE", OBSERVED, f"The page took {page.seconds:.1f} s to load once.", 0.5,
                    f"{page.seconds:.1f} s, one measurement"))
    if generator and generator.get("content"):
        add(Finding("BUILT_WITH", OBSERVED, generator["content"][:80], 0.8, generator["content"][:80]))
    if len(alternates | ({lang.split("-")[0].lower()} if lang else set())) > 1:
        add(Finding("MULTILINGUAL_SEEN", OBSERVED, ", ".join(sorted(alternates)), 0.85, "hreflang"))
    elif lang:
        add(Finding("ONE_LANGUAGE_SEEN", OBSERVED, lang, 0.6, f'lang="{lang[:20]}"'))
    for code, pattern in STATED:
        if m := re.search(pattern, text, re.I):
            quote = _around(text, m)
            add(Finding(code, CONFIRMED, quote, 0.9, quote))
    for code, pattern in SEEN:
        if m := re.search(pattern, text, re.I):
            quote = _around(text, m, 40)
            add(Finding(code, OBSERVED, quote, 0.7, quote))
        else:
            what = code.split("_")[0].lower()
            add(Finding(code.replace("_SEEN", "_NOT_FOUND"), UNKNOWN,
                        f"No {what} was found on the page we read. It may exist elsewhere.", 0.3))

    seen = set()
    for h in hrefs:
        if h.lower().startswith("mailto:"):
            address = h[7:].split("?")[0].strip().lower()
            local, _, host = address.partition("@")
            # Role mailboxes on the company's own domain only. Personal
            # addresses are not collected, and nothing is ever guessed.
            own = normal_domain(host)
            if own and (own == domain or own.endswith("." + domain)) and ROLE_BOX.match(local) and address not in seen:
                seen.add(address)
                out.contacts.append(("email", address, h))
        else:
            u = urljoin(page.url, h)
            if normal_domain(u) == domain and re.search(r"contact|kontak|about|tentang|partner|mitra|tender|procurement", u, re.I):
                clean = u.split("#")[0]
                if clean not in out.links and clean != page.url:
                    out.links.append(clean)
    return out


def merge(readings: list[tuple[Page, Reading]]) -> list[tuple[Finding, Page | None]]:
    """One finding per code. Something seen on any page beats 'not found'."""
    best: dict[str, tuple[Finding, Page | None]] = {}
    for page, r in readings:
        for f in r.findings:
            old = best.get(f.code)
            if not old or f.confidence > old[0].confidence:
                best[f.code] = (f, page)
    for code, _ in SEEN:
        if code in best:
            best.pop(code.replace("_SEEN", "_NOT_FOUND"), None)
    return list(best.values())


# Which need each observation may point to. These stay hypotheses.
HINTS = {
    "NEED_PARTNER": ("partner", 1.0),
    "NEED_TENDER": ("procurement", 1.0),
    "NEED_PROJECT": ("website", 1.0),
    "NO_MOBILE_VIEWPORT": ("website", 0.75),
    "NO_HTTPS": ("maintenance", 0.6),
    "SLOW_RESPONSE": ("maintenance", 0.4),
    "BOOKING_NOT_FOUND": ("booking", 0.35),
    "ORDERING_NOT_FOUND": ("ordering", 0.35),
    "CATALOG_NOT_FOUND": ("catalog", 0.35),
    "ONE_LANGUAGE_SEEN": ("multilingual", 0.35),
}
# A gap only means something where the industry works that way.
NEEDS_INDUSTRY = {"booking", "ordering", "catalog", "multilingual"}


def hypotheses(levels: dict[str, str], solutions: list[str]) -> dict[str, tuple[float, str]]:
    """need -> (strength 0..1, the finding behind it)."""
    out: dict[str, tuple[float, str]] = {}
    for code in levels:
        if code in HINTS:
            need, strength = HINTS[code]
            if need in NEEDS_INDUSTRY and need not in solutions:
                continue
            if strength > out.get(need, (0, ""))[0]:
                out[need] = (strength, code)
    return out


WEIGHTS = {
    "need": 30, "product_fit": 20, "evidence": 20, "channel": 15, "commercial": 10, "activity": 5,
}


def band(total: int) -> str:
    return "Hot" if total >= 85 else "Warm" if total >= 70 else "Potential" if total >= 50 else "Low"


def score(
    needs: dict[str, tuple[float, str]],
    product_solves: list[str] | None,
    industry_match: bool,
    source_count: int,
    levels: dict[str, str],
    has_email: bool,
    size: str | None,
) -> tuple[int, list[dict]]:
    """Each part explains itself, so a person can disagree with it."""
    need = max((s for s, _ in needs.values()), default=0.0)
    matched = {n: s for n, (s, _) in needs.items() if n in (product_solves or [])}
    fit = 0.0
    if matched:
        fit = 0.7 + (0.3 if industry_match else 0)
    seen = sum(1 for v in levels.values() if v in (CONFIRMED, OBSERVED))
    evidence = min(1.0, 0.2 * min(source_count, 2) + 0.1 * min(seen, 4) + (0.3 if CONFIRMED in levels.values() else 0))
    parts = {
        "need": (need, "Strongest need: " + (max(needs, key=lambda n: needs[n][0]) if needs else "none found")),
        "product_fit": (fit, "Active product matches: " + (", ".join(sorted(matched)) or "none")),
        "evidence": (evidence, f"{source_count} source(s), {seen} finding(s) seen on them"),
        "channel": (1.0 if has_email else 0.0, "Public role address on the company's own site"
                    if has_email else "No public business address found"),
        "commercial": ({"small": 0.4, "medium": 0.7, "large": 1.0}.get(size or "", 0.3),
                       f"Company size: {size or 'unknown'}"),
        "activity": (1.0 if "SITE_READ" in levels else 0.0, "Website answered" if "SITE_READ" in levels
                     else "No current sign of activity"),
    }
    rows = [
        {"part": k, "weight": w, "points": round(w * parts[k][0]), "why": parts[k][1]}
        for k, w in WEIGHTS.items()
    ]
    return sum(r["points"] for r in rows), rows
