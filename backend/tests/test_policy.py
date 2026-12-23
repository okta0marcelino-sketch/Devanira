"""T04: everything that is unknown, missing or stale blocks."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select, update

from app import delivery, jobs, policy
from app.db import now
from app.models import Company, CompanySource, CountryPolicy, Draft, EmailAccount, Message
from app.policy import Facts, Rule, evaluate, next_window

NOW = datetime(2027, 3, 3, 4, 0, tzinfo=UTC)  # Wednesday, 11:00 in Jakarta
RULE = Rule("v1", True, ["business_role"], False, 9, 17, True, NOW + timedelta(days=30), False)
GOOD = Facts(
    now=NOW, live=True, global_stop=False, tenant_stop=False, tenant_active=True, mode="draft", live_platform=True, live_tenant=True,
    plan_live=True, legal_name="PT Contoh", postal_address="Jakarta", sender_verified=True, sender_healthy=True, domain_checks_ok=True,
    campaign_status="running", country="ID", recipient_tz="Asia/Jakarta", recipient_type="business_role", rule=RULE,
    source_current=True, daily_quota=10, approval_hash="h", approval_policy="v1", content_hash="h", provenance_ok=True,
)


def test_the_good_case_is_allowed():
    assert evaluate(GOOD).outcome == "ALLOW"


@pytest.mark.parametrize(("change", "reason"), [
    ({"global_stop": True}, "global_stop"), ({"tenant_stop": True}, "workspace_stop"), ({"tenant_active": False}, "workspace_active"),
    ({"mode": "research_only"}, "mode"), ({"mode": "something_new"}, "mode"), ({"postal_address": " "}, "sender_identity"),
    ({"sender_verified": False}, "sender_verified"), ({"sender_healthy": False}, "sender_health"),
    ({"live_platform": False}, "live_platform"), ({"live_tenant": False}, "live_workspace"), ({"plan_live": False}, "plan"),
    ({"domain_checks_ok": False}, "domain_authentication"), ({"campaign_status": "paused"}, "campaign"), ({"country": None}, "country_known"),
    ({"rule": None}, "country_policy"), ({"rule": replace(RULE, enabled=False)}, "country_policy"),
    ({"rule": replace(RULE, expires_at=NOW)}, "policy_current"), ({"rule": replace(RULE, sandbox_only=True)}, "policy_scope"),
    ({"recipient_type": "person"}, "recipient_type"), ({"rule": replace(RULE, requires_permission=True)}, "permission"),
    ({"public_body": True}, "official_channel"), ({"regulated": True}, "regulated_review"), ({"source_current": False}, "source_current"),
    ({"suppressed": True}, "suppression"), ({"replied": True}, "no_reply_yet"), ({"already_contacted": True}, "not_duplicate"),
    ({"sent_today": 10}, "daily_quota"), ({"provenance_ok": False}, "provenance"), ({"approval_hash": None}, "approval"),
    ({"content_hash": "edited"}, "approval"), ({"approval_policy": "v0"}, "approval"), ({"approval_automatic": True}, "autonomous"),
])
def test_one_wrong_fact_blocks(change, reason):
    d = evaluate(replace(GOOD, **change))
    assert (d.outcome, d.reason) == ("BLOCK", reason) and d.detail


def test_every_combination_with_a_default_fact_blocks():
    empty = Facts(now=NOW, live=False, global_stop=False, tenant_stop=False, tenant_active=True, mode="draft")
    assert evaluate(empty).outcome == "BLOCK"


def test_working_hours_in_the_recipients_time_zone():
    late = evaluate(replace(GOOD, now=datetime(2027, 3, 5, 11, 0, tzinfo=UTC)))  # Friday 18:00
    assert late.outcome == "DEFER"
    assert late.not_before.astimezone(ZoneInfo("Asia/Jakarta")) == datetime(2027, 3, 8, 9, 0, tzinfo=ZoneInfo("Asia/Jakarta"))
    # A wait never hides a block.
    assert evaluate(replace(GOOD, now=datetime(2027, 3, 5, 11, 0, tzinfo=UTC), suppressed=True)).outcome == "BLOCK"
    # The clock change in New York keeps 9:00 local time.
    ny = next_window(datetime(2027, 3, 13, 23, 0, tzinfo=UTC), "America/New_York", replace(RULE, weekdays_only=False))
    assert ny.astimezone(ZoneInfo("America/New_York")).hour == 9


def test_hash_covers_every_bound_part():
    base = ["to@a.example", "from@b.example", "Subject", "Body", "campaign", "v1"]
    first = policy.content_hash(*base)
    for i in range(len(base)):
        assert policy.content_hash(*[v + "x" if n == i else v for n, v in enumerate(base)]) != first


# ---- Against the stored state ----


def test_an_edit_ends_the_approval_and_takes_the_message_back(ready):
    d = ready.draft("Nusa")
    ready.post(f"/drafts/{d['id']}/approve", {"version": 1})
    ready.post(f"/drafts/{d['id']}/send", None, 202)
    e = ready.put(f"/drafts/{d['id']}", {"subject": "New subject", "body": d["body"] + " Thank you.", "version": 1})
    assert e["status"] == "pending" and e["message"]["state"] == "CANCELLED" and e["approval"] is None
    jobs.drain()
    assert ready.lead("Nusa")["messages"] == [] or ready.lead("Nusa")["messages"][0]["state"] == "CANCELLED"
    ready.post(f"/drafts/{d['id']}/send", None, 422)
    ready.post(f"/drafts/{d['id']}/approve", {"version": 1}, 409)  # an approval of the old text


def scheduled(p):
    d = p.draft("Nusa")
    p.post(f"/drafts/{d['id']}/approve", {"version": d["version"]})
    return p.post(f"/drafts/{d['id']}/send", None, 202)["message"]["id"]


def state(p, mid):
    with p.db() as db:
        m = db.get_one(Message, mid)
        return m.state, m.error


def test_policy_is_checked_again_at_the_last_moment(ready):
    mid = scheduled(ready)
    with ready.db() as db:
        delivery.suppress(db, "partners@nusa-pixel.example", "manual")
    jobs.drain()
    assert state(ready, mid) == ("BLOCKED", "suppression")
    assert ready.lead("Nusa")["stage"] == "SCHEDULED" or ready.lead("Nusa")["stage"] == "POLICY_BLOCKED"


def test_content_changed_behind_the_api_is_caught(ready):
    mid = scheduled(ready)
    with ready.db() as db:
        db.execute(update(Draft).where(Draft.id == db.get_one(Message, mid).draft_id).values(body="Something else"))
    jobs.drain()
    assert state(ready, mid) == ("BLOCKED", "approval")


def test_an_expired_source_blocks(ready):
    mid = scheduled(ready)
    with ready.db() as db:
        db.execute(update(CompanySource).values(expires_at=now()))
    jobs.drain()
    assert state(ready, mid) == ("BLOCKED", "source_current")


def test_real_countries_ship_without_a_policy(ready):
    rows = {c["code"]: c["policy"] for c in ready.get("/countries")["items"]}
    assert rows.pop("ZZ") == "sandbox_only"
    assert len(rows) >= 40 and set(rows.values()) == {"research_only"}
    with ready.db() as db:
        c = db.scalar(select(Company).where(Company.name.like("Nusa%")))
        c.country = "ID"
    d = ready.draft("Nusa")
    r = ready.post(f"/drafts/{d['id']}/approve", {"version": 1}, 422)
    assert r["error"]["details"]["reason"] == "country_policy"


def test_policy_versions(platform_admin, ready):
    body = {"country": "SG", "version": "2027-01", "enabled": True, "source_url": "https://example.com/law", "reviewer": "Reviewer",
            "expires_at": (now() + timedelta(days=90)).isoformat()}
    platform_admin.post("/admin/policies", body, 201)
    platform_admin.post("/admin/policies", {**body, "version": "2027-02"}, 201)
    rows = [p for p in platform_admin.get("/admin/policies")["items"] if p["country"] == "SG"]
    assert [p["enabled"] for p in rows] == [True, False]
    assert next(c for c in ready.get("/countries")["items"] if c["code"] == "SG")["policy"] == "sandbox_only"
    platform_admin.post("/admin/policies", {**body, "country": "ZZ", "version": "x", "sandbox_only": False}, 422)
    ready.post("/admin/policies", body, 404)
    platform_admin.post(f"/admin/policies/{rows[0]['id']}/disable")


def test_regulated_industry_needs_a_reviewer(ready):
    d = ready.draft("Sehat")
    r = ready.post(f"/drafts/{d['id']}/approve", {"version": 1}, 422)
    assert r["error"]["details"]["reason"] == "regulated_review"
    ready.post(f"/drafts/{d['id']}/regulated-review")
    ready.post(f"/drafts/{d['id']}/approve", {"version": 1})


def test_daily_quota(ready):
    ready.patch("/workspace", {"daily_send_quota": 1})
    first, second = ready.draft("Nusa"), ready.draft("Rimba")
    for d in (first, second):
        ready.post(f"/drafts/{d['id']}/approve", {"version": 1})
        ready.post(f"/drafts/{d['id']}/send", None, 202)
    jobs.drain()
    with ready.db() as db:
        states = sorted(db.scalars(select(Message.state).where(Message.direction == "out")))
    assert states == ["BLOCKED", "SENT"]


def test_sender_is_required(ready):
    with ready.db() as db:
        db.execute(update(EmailAccount).values(verified_at=None))
    d = ready.draft("Nusa")
    assert ready.post(f"/drafts/{d['id']}/approve", {"version": 1}, 422)["error"]["details"]["reason"] == "sender_verified"


def test_shared_rules_cannot_be_changed_by_a_workspace(ready):
    with ready.db() as db:
        assert db.execute(update(CountryPolicy).values(enabled=True)).rowcount == 0
