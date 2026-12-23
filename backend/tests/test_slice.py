"""The whole path from registration to CRM, over the public API."""

from datetime import date

from sqlalchemy import func, select

from app import discovery, jobs
from app.models import AgentTask, Message, PolicyDecision


def test_from_registration_to_won(person):
    p = person().prepare().research()
    run = p.get(f"/runs/{p.run}")
    assert run["state"] == "SUCCEEDED" and {t["state"] for t in run["tasks"]} == {"SUCCEEDED"}
    assert p.get("/companies")["items"][0]["demo"]

    lead = p.lead("Nusa")
    assert lead["score"]["total"] >= 70 and len(lead["score"]["parts"]) == 6
    assert sum(x["points"] for x in lead["score"]["parts"]) == lead["score"]["total"]
    assert lead["product"]["sku"] == "PARTNER"
    assert lead["stage"] == "DRAFTED"

    d = p.draft("Nusa")
    assert d["delivery"] == "sandbox" and 70 <= d["words"] <= 140
    assert "white-label development partner" in d["body"] and d["sources"]
    p.post(f"/drafts/{d['id']}/send", None, 422)  # not approved
    d = p.post(f"/drafts/{d['id']}/approve", {"version": d["version"]})
    assert d["policy"]["outcome"] == "ALLOW"
    m = p.post(f"/drafts/{d['id']}/send", None, 202)["message"]
    jobs.drain()
    lead = p.lead("Nusa")
    assert lead["stage"] == "CONTACTED"
    assert lead["messages"][0]["state"] == "SENT" and lead["messages"][0]["provider_id"].startswith("sandbox-")

    r = p.post(f"/messages/{m['id']}/simulate-reply", {"body": "Sounds good. What is the price?"}, 201)
    assert r["category"] == "pricing" and "scope" in r["suggestion"]
    assert p.get("/inbox?waiting=true")["items"][0]["company"].startswith("Nusa")
    o = p.get("/opportunities")["items"][0]
    p.patch(f"/opportunities/{o['id']}", {"version": o["version"], "stage": "WON"})
    assert p.get("/customers")["items"][0]["company"].startswith("Nusa")
    steps = {s["step"]: s["count"] for s in p.get("/reports/funnel")["steps"]}
    assert steps["discovered"] == 6 and steps["sent"] == 1 and steps["reply"] == 1 and steps["won"] == 1
    assert p.get("/reports/funnel")["live_sent"] == 0
    assert [p.get(f"/reports/funnel?days={d}")["days"] for d in (7, 30, 90)] == [7, 30, 90]


def test_public_body_and_missing_contact_are_not_mailed(ready):
    gov = ready.lead("Public Works")
    assert gov["public_body"] and gov["stage"] == "POLICY_BLOCKED"
    # The agent writes nothing. A person who insists is stopped by the policy.
    assert gov["drafts"] == []
    campaign = ready.get("/campaigns")["items"][0]["id"]
    ready.post("/drafts", {"company_id": gov["id"], "campaign_id": campaign}, 201)
    d = ready.draft("Public Works")
    r = ready.post(f"/drafts/{d['id']}/approve", {"version": d["version"]}, 422)
    assert r["error"]["details"]["reason"] == "official_channel"
    none = ready.lead("Tanpa Kontak")
    assert none["contacts"] == [] and none["drafts"] == []


def test_a_second_run_finds_nothing_new_and_repeats_nothing(ready):
    with ready.db() as db:
        before = db.scalar(select(func.count()).select_from(AgentTask).where(AgentTask.type == "website_audit"))
    ready.post(f"/agents/{ready.agent}/run", {}, 202)
    jobs.drain()
    with ready.db() as db:
        assert db.scalar(select(func.count()).select_from(AgentTask).where(AgentTask.type == "website_audit")) == before


def test_autonomous_only_with_every_opt_in(person):
    p = person().prepare(mode="autonomous", autonomous=True).research()
    assert p.lead("Nusa")["stage"] == "CONTACTED"
    with p.db() as db:
        assert db.scalar(select(func.count()).select_from(Message)) >= 1
        assert db.scalar(select(PolicyDecision.id).where(PolicyDecision.moment == "dispatch", PolicyDecision.outcome == "ALLOW").limit(1))
    assert p.lead("Public Works")["messages"] == []
    # The same campaign without the workspace mode stays with a person.
    q = person().prepare(autonomous=True).research()
    assert q.lead("Nusa")["stage"] == "DRAFTED" and q.lead("Nusa")["messages"] == []


def test_research_only_never_writes(person):
    p = person().prepare()
    p.patch("/workspace", {"mode": "research_only"})
    p.research()
    assert p.lead("Nusa")["score"] and p.get("/drafts")["items"] == []


def test_test_run_reads_three_companies_and_drafts_nothing(person):
    p = person().prepare()
    a = p.post("/agents", {"name": "T", "countries": ["ZZ"], "campaign_id": p.campaign}, 201)["id"]
    p.post(f"/agents/{a}/run", {"test": True}, 202)
    jobs.drain()
    assert len(p.get("/companies")["items"]) == 3 and p.get("/drafts")["items"] == []


def test_an_agent_may_cover_every_industry(person):
    p = person().prepare()
    every = [i["code"] for i in p.get("/taxonomy")["items"]]
    assert len(every) > 60
    a = p.post("/agents", {"name": "All", "countries": ["ZZ"], "industries": every}, 201)
    assert len(a["industries"]) == len(every)
    p.post(f"/agents/{a['id']}/run", {"test": True}, 202)
    jobs.drain()
    assert len(p.get("/companies")["items"]) == 3


def test_a_long_choice_is_searched_in_turns():
    items = list(range(94))
    seen = {x for d in range(1, 48) for x in discovery.turn(items, 4, date.fromordinal(740000 + d))}
    assert seen == set(items)
    assert all(len(discovery.turn(items, 4, date.fromordinal(740000 + d))) == 4 for d in range(100))
    assert discovery.turn([1, 2], 4) == [1, 2]


def test_none_chosen_means_every_industry_for_a_real_source(person, config, monkeypatch):
    config(search_brave_key="k")
    asked = []
    monkeypatch.setitem(discovery.SOURCES, "brave", lambda a, industries: asked.append({i.code for i in industries}) or [])
    p = person().prepare()
    base = {"name": "Real", "countries": ["ID"], "source": "brave"}
    a = p.post("/agents", base, 201)["id"]

    def search(**more):
        p.call("PUT", f"/agents/{a}", base | more)
        p.post(f"/agents/{a}/run", {"test": True}, 202)
        jobs.drain()
        return asked.pop()

    every = search()
    assert "hotel" in every and "government" not in every and len(every) > 60
    assert search(keywords=["villa"]) == set()
    assert search(industries=["hotel"]) == {"hotel"}
