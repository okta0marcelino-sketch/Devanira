"""The Android and watch tests run on answers recorded here. This test fails when
the API no longer gives answers of that shape. Record again after an intended
change: RECORD=1 pytest tests/test_native_contract.py -n 0"""

import json
import os
from pathlib import Path

ANSWERS = Path(__file__).parents[2] / "native/shared/src/answers/resources/answers"


def shape(v):
    if isinstance(v, dict):
        return {k: shape(x) for k, x in v.items()}
    if isinstance(v, list):
        return [shape(v[0])] if v else []
    return None if v is None else "number" if isinstance(v, int | float) and not isinstance(v, bool) else type(v).__name__


def same(a, b, at=""):
    if a is None or b is None or a == [] or b == []:
        return
    if isinstance(a, dict) and isinstance(b, dict):
        if at.endswith(("counts.tasks", ".checks", ".findings", ".names")):
            return  # keyed by data
        assert a.keys() == b.keys(), f"{at}: {sorted(a.keys() ^ b.keys())}"
        for k in a:
            same(a[k], b[k], f"{at}.{k}")
    elif isinstance(a, list) and isinstance(b, list):
        same(a[0], b[0], at + "[]")
    else:
        assert a == b, at


def test_recorded_answers_match_the_api(person):
    p = person("rani@example.com" if os.environ.get("RECORD") else None, "Lestari Informatika Indonesia")
    if os.environ.get("RECORD"):
        p.patch("/me", {"name": "Rani Pratama"})
    p.prepare().research(name="Demo agent", goal="Hotels and shops without online booking")
    m = p.sent("Rimba")
    reply = p.post(f"/messages/{m}/simulate-reply", {"subject": "Re", "body": "What does it cost? Please send your price list."}, 201)
    lead = p.lead("Rimba")
    p.post("/meetings", {"company_id": lead["id"], "title": "Call with Rimba", "starts_at": "2099-01-15T03:00:00Z", "minutes": 30, "timezone": "Asia/Jakarta", "place": "Online"}, 201)
    answers = {
        "config": p.get("/config"), "me": p.get("/me"), "overview": p.get("/overview"), "usage": p.get("/usage"), "taxonomy": p.get("/taxonomy"),
        "companies": p.get("/companies?limit=30&sort=score"), "lead": lead, "drafts": p.get("/drafts?status=pending"), "draft": p.draft("Nusa"),
        "inbox": p.get("/inbox?waiting=true"), "conversation": p.get(f"/inbox/{reply['id']}"), "agents": p.get("/agents"),
        "agent": p.get(f"/agents/{p.agent}"), "notifications": p.get("/notifications"), "watch": p.get("/watch/summary"),
    }
    if os.environ.get("RECORD"):
        ANSWERS.mkdir(parents=True, exist_ok=True)
        answers["taxonomy"]["items"] = [i for i in answers["taxonomy"]["items"] if i["code"] in {c["industry"] for c in answers["companies"]["items"]}]
        for name, v in answers.items():
            (ANSWERS / f"{name}.json").write_text(json.dumps(v, indent=1, ensure_ascii=False) + "\n")
    for name, v in answers.items():
        same(shape(json.loads((ANSWERS / f"{name}.json").read_text())), shape(v), name)
