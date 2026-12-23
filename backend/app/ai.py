"""One way to a language model, with the cost held before anything is sent.

The model only rewrites text. It has no tools and its answer is data: the
drafting code checks it against the known facts and falls back to a template.
"""

import json
import math
from dataclasses import dataclass
from uuid import UUID

import httpx

from . import budget
from .config import settings
from .db import now, system_tx, tenant_tx
from .errors import Problem
from .governance import flag, set_flag
from .models import UsageLog
from .security import seal, unseal

MAX_OUTPUT = 1500  # models that think first spend part of this


class Unavailable(Exception):
    pass


@dataclass
class Answer:
    data: dict
    model: str
    cost: int


@dataclass
class Setup:
    enabled: bool
    key: str
    model: str
    backup_model: str
    input_price: int
    output_price: int


def setup() -> Setup:
    """The server's environment, or what the platform owner saved on the Platform page."""
    s = settings()
    if s.ai_key:
        return Setup(s.ai_enabled, s.ai_key, s.ai_model, s.ai_backup_model, s.ai_input_price, s.ai_output_price)
    with system_tx() as db:
        v = dict(flag(db, "ai"))
    try:
        key = unseal(v["key"], "ai") if v.get("key") else ""
    except ValueError:
        key = ""
    return Setup(bool(v.get("on")), key, v.get("model", ""), "", v.get("input_price", 0), v.get("output_price", 0))


def ready(s: Setup | None = None) -> bool:
    s = s or setup()
    return bool(s.enabled and s.key and s.model and s.input_price and s.output_price)


def catalog(client: httpx.Client | None = None) -> list[dict]:
    """The gateway's public price list, in micro-USD per million tokens. A quarter
    is added, so that rounding or a small rise cannot break a limit."""
    http = client or httpx.Client(timeout=15)
    try:
        r = http.get(settings().ai_url.removesuffix("/v1") + "/api/models")
        r.raise_for_status()
        out = []
        for m in r.json()["models"]:
            prices = m.get("input_usd_per_m"), m.get("output_usd_per_m")
            if m.get("price_variable") or "chat" not in (m.get("capabilities") or []) or not all(prices):
                continue
            a, b = (math.ceil(float(p) * 1_250_000) for p in prices)
            out.append({"name": str(m["name"]), "label": str(m.get("label") or m["name"]), "input_price": a, "output_price": b})
        return sorted(out, key=lambda m: (m["input_price"] + m["output_price"], m["name"]))
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as e:
        raise Problem(502, "source_failed", "The price list of Kilatin did not load. Please try again.") from e
    finally:
        if client is None:
            http.close()


def save(db, on: bool, key: str, model: str, client: httpx.Client | None = None) -> None:
    if settings().ai_key:
        raise Problem(409, "set_on_server", "AI is set in the server's settings file, so it cannot be changed here.")
    old = dict(flag(db, "ai"))
    if on:
        m = next((m for m in catalog(client) if m["name"] == model), None)
        if not m:
            raise Problem(422, "unknown_model", "Choose a model from the list.")
        if not (key or old.get("key")):
            raise Problem(422, "key_missing", "Paste the key from Kilatin.")
        old |= {"model": model, "input_price": m["input_price"], "output_price": m["output_price"], "priced_at": now().isoformat()}
    if key:
        old |= {"key": seal(key, "ai"), "ends": key[-4:]}
    set_flag(db, "ai", old | {"on": on})


def worst_case(s: Setup, system: str, user: str) -> int:
    # Byte-level tokenizers never make more tokens than bytes.
    tokens = len(system.encode()) + len(user.encode()) + 64
    return (tokens * s.input_price + MAX_OUTPUT * s.output_price + 999_999) // 1_000_000


def ask(tenant: UUID, purpose: str, system: str, user: str, client: httpx.Client | None = None) -> Answer:
    """Raises Unavailable when no answer can be used. A call whose outcome is
    unclear keeps its hold as spent, because it may still be billed."""
    s, reason = setup(), "no_answer"
    if not ready(s):
        raise Unavailable("off")
    http = client or httpx.Client(timeout=httpx.Timeout(45, connect=8), follow_redirects=False)
    try:
        for model in [m for m in (s.model, s.backup_model) if m]:
            worst = worst_case(s, system, user)
            try:
                with tenant_tx(tenant) as db:
                    hold = budget.reserve(db, tenant, budget.AI, worst, purpose)
            except Problem as e:
                raise Unavailable("budget") from e
            spent, tokens, data = worst, (0, 0), None
            try:
                r = http.post(
                    settings().ai_url + "/chat/completions",
                    headers={"Authorization": f"Bearer {s.key}"},
                    json={
                        "model": model, "stream": False, "max_tokens": MAX_OUTPUT, "temperature": 0.3,
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                    },
                )
                if r.status_code != 200:
                    reason = f"http_{r.status_code}"
                if r.status_code in (400, 401, 402, 403, 422):
                    spent = 0  # Refused before any work.
                elif r.status_code == 200:
                    body = r.json()
                    u = body.get("usage") or {}
                    tokens = int(u.get("prompt_tokens") or 0), int(u.get("completion_tokens") or 0)
                    named = str(body.get("model") or "")
                    if sum(tokens) and (named == model or named.endswith("/" + model) or model.endswith("/" + named)):
                        real = (tokens[0] * s.input_price + tokens[1] * s.output_price + 999_999) // 1_000_000
                        spent = min(real, worst)
                    data = json.loads(body["choices"][0]["message"]["content"])
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
                data = None
            finally:
                with tenant_tx(tenant) as db:
                    budget.close(db, tenant, hold, spent)
                    db.add(UsageLog(tenant_id=tenant, provider="kilatin", model=model, purpose=purpose,
                                    input_tokens=tokens[0], output_tokens=tokens[1], cost_micro=spent,
                                    estimated=spent == worst))
            if isinstance(data, dict):
                return Answer(data, model, spent)
        raise Unavailable(reason)
    finally:
        if client is None:
            http.close()
