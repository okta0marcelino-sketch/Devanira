"""One way to a language model, with the cost held before anything is sent.

The model only rewrites text. It has no tools and its answer is data: the
drafting code checks it against the known facts and falls back to a template.
"""

import json
from dataclasses import dataclass
from uuid import UUID

import httpx

from . import budget
from .config import settings
from .db import tenant_tx
from .errors import Problem
from .models import UsageLog

MAX_OUTPUT = 700


class Unavailable(Exception):
    pass


@dataclass
class Answer:
    data: dict
    model: str
    cost: int


def ready() -> bool:
    s = settings()
    return bool(s.ai_enabled and s.ai_key and s.ai_model and s.ai_input_price and s.ai_output_price)


def worst_case(system: str, user: str) -> int:
    s = settings()
    # Byte-level tokenizers never make more tokens than bytes.
    tokens = len(system.encode()) + len(user.encode()) + 64
    return (tokens * s.ai_input_price + MAX_OUTPUT * s.ai_output_price + 999_999) // 1_000_000


def ask(tenant: UUID, purpose: str, system: str, user: str, client: httpx.Client | None = None) -> Answer:
    """Raises Unavailable when no answer can be used. A call whose outcome is
    unclear keeps its hold as spent, because it may still be billed."""
    s = settings()
    if not ready():
        raise Unavailable("off")
    http = client or httpx.Client(timeout=httpx.Timeout(45, connect=8), follow_redirects=False)
    try:
        for model in [m for m in (s.ai_model, s.ai_backup_model) if m]:
            worst = worst_case(system, user)
            try:
                with tenant_tx(tenant) as db:
                    hold = budget.reserve(db, tenant, budget.AI, worst, purpose)
            except Problem as e:
                raise Unavailable("budget") from e
            spent, tokens, data = worst, (0, 0), None
            try:
                r = http.post(
                    s.ai_url + "/chat/completions",
                    headers={"Authorization": f"Bearer {s.ai_key}"},
                    json={
                        "model": model, "stream": False, "max_tokens": MAX_OUTPUT, "temperature": 0.3,
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                    },
                )
                if r.status_code in (400, 401, 403, 422):
                    spent = 0  # Refused before any work.
                elif r.status_code == 200:
                    body = r.json()
                    u = body.get("usage") or {}
                    tokens = int(u.get("prompt_tokens") or 0), int(u.get("completion_tokens") or 0)
                    named = str(body.get("model") or "")
                    if sum(tokens) and (named == model or named.endswith("/" + model) or model.endswith("/" + named)):
                        real = (tokens[0] * s.ai_input_price + tokens[1] * s.ai_output_price + 999_999) // 1_000_000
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
        raise Unavailable("no_answer")
    finally:
        if client is None:
            http.close()
