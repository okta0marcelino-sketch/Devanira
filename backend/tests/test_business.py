"""T01, T06, T08, privacy, CRM rules and the daily clock."""

import base64
import hashlib
import hmac
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import httpx
import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from sqlalchemy import func, select, text, update

from app import billing, budget, jobs, privacy, scheduler
from app.db import now, system_tx, tenant_tx
from app.errors import Problem
from app.models import AgentRun, AgentTask, CreditEntry, DeletionRequest, Plan, Schedule, Suppression, Workspace

# ---- T01 ----


def test_taxonomy_covers_every_sector(person):
    p = person()
    t = p.get("/taxonomy")
    by = {s: [i for i in t["items"] if i["sector"] == s] for s in t["sectors"]}
    assert all(len(v) > 3 for v in by.values()) and len(t["items"]) > 100
    codes = {i["code"] for i in t["items"]}
    assert all(i["parent"] in codes or i["code"] == i["sector"] for i in t["items"])
    assert all(i["names"]["en"] and i["names"]["id"] for i in t["items"])
    for q, code in (("kopi", "cafe"), ("lawyer", "law"), ("notaris", "law"), ("tambang", "mining"), ("NGO", "ngo")):
        assert code in {i["code"] for i in p.get(f"/taxonomy?q={q}")["items"]}, q


def test_custom_taxonomy(person):
    p, other = person(), person()
    row = {"code": "batik", "parent": "fashion", "names": {"id": "Batik"}, "aliases": ["batik tulis"], "source_codes": {"KBLI": ["13134"]}}
    p.post("/taxonomy", {"items": [row, {"code": "batik_school", "parent": "batik", "names": {"en": "Batik school"}}]}, 201)
    [i] = [i for i in p.get("/taxonomy?q=batik tulis")["items"]]
    assert i["custom"] and i["sector"] == "secondary" and i["source_codes"] == {"KBLI": ["13134"]}
    p.post("/taxonomy", {"items": [row]}, 409)
    assert p.post("/taxonomy", {"items": [{**row, "code": "x1", "parent": "nope"}]}, 422)["error"]["code"] == "unknown_parent"
    # A shortcut around the regulated flag does not exist.
    p.post("/taxonomy", {"items": [{"code": "dentist", "parent": "clinic", "names": {"en": "Dentist"}}]}, 201)
    assert p.get("/taxonomy?q=dentist")["items"][0]["regulated"]
    assert other.get("/taxonomy?q=batik")["items"] == []


# ---- T06 ----


def test_twenty_reservations_never_pass_the_limit(person):
    p = person()  # Free: 10 companies a month

    def take(_):
        try:
            with tenant_tx(p.tenant) as db:
                budget.reserve(db, UUID(p.tenant), budget.RESEARCH, 1, "t")
            return True
        except Problem as e:
            return e.code

    with ThreadPoolExecutor(10) as pool:
        got = list(pool.map(take, range(20)))
    assert got.count(True) == 10 and got.count("budget_exceeded") == 10


def test_the_platform_limit_holds_across_workspaces(person, config):
    config(ai_global_monthly=0)
    with pytest.raises(Problem, match="AI|platform|budget"), tenant_tx(p := person().tenant) as db:
        budget.reserve(db, UUID(p), budget.AI, 1, "t")


def test_closing_twice_counts_once(person):
    t = UUID(person().tenant)
    with tenant_tx(t) as db:
        hold = budget.reserve(db, t, budget.AI, 1000, "t")
        budget.close(db, t, hold, 300)
        budget.close(db, t, hold, 300)
        assert budget.used(db, t, budget.AI) == 300
        with pytest.raises(ValueError):
            budget.close(db, t, budget.reserve(db, t, budget.AI, 10, "t"), 11)


def test_research_stops_at_the_quota(person):
    p = person().prepare()
    with p.db() as db:
        for _ in range(8):
            budget.reserve(db, UUID(p.tenant), budget.RESEARCH, 1, "t")
    p.research()
    assert p.get("/usage")["research"] == {"used": 10, "limit": 10}
    stages = [c["stage"] for c in p.get("/companies?sort=new")["items"]]
    assert stages.count("BUDGET_PAUSED") == 1 and len(stages) == 3
    r = p.post("/companies", {"name": "One more"}, 402)
    assert r["error"]["code"] == "budget_exceeded"
    p.http.post(f"/v1/agents/{p.agent}/run", json={})
    jobs.drain()
    assert p.get(f"/agents/{p.agent}")["last_run"]["state"] == "BLOCKED"


# ---- T08: Stripe ----


def stripe(p, config, secret="whsec", **kw):
    config(stripe_webhook_secret="whsec", stripe_key="sk")
    with system_tx() as db:
        db.get_one(Plan, "growth").store_products = {"stripe": ["price_g"], "app_store": ["growth.month"], "play": ["growth"]}
    created = kw.pop("created", int(time.time()))
    obj = {"id": kw.pop("sub", "sub_" + p.tenant), "status": "active", "metadata": {"workspace": kw.pop("workspace", p.tenant)},
           "items": {"data": [{"price": {"id": "price_g"}, "current_period_end": int(time.time()) + 86400}]}} | kw
    body = json.dumps({"id": "evt_" + uuid4().hex, "type": "customer.subscription.updated", "created": created, "data": {"object": obj}}).encode()
    t = str(int(time.time()))
    sig = hmac.new(secret.encode(), t.encode() + b"." + body, hashlib.sha256).hexdigest()
    return body, {"Stripe-Signature": f"t={t},v1={sig}"}


def post(p, provider, body, headers=None):
    return p.http.post(f"/v1/webhooks/{provider}", content=body, headers=headers or {}).status_code


def plan(p):
    return p.get("/entitlements")["plan"]["code"]


def test_stripe_life_cycle(person, config):
    p = person()
    assert plan(p) == "free"
    body, h = stripe(p, config)
    assert post(p, "stripe", body, {"Stripe-Signature": h["Stripe-Signature"][:-2] + "00"}) == 400
    assert post(p, "stripe", body + b" ", h) == 400
    body2, forged = stripe(p, config, secret="guess")
    assert post(p, "stripe", body2, forged) == 400 and plan(p) == "free"
    assert post(p, "stripe", body, h) == 200 and plan(p) == "growth"
    assert post(p, "stripe", body, h) == 200  # delivered twice
    # An old event that arrives late changes nothing.
    assert post(p, "stripe", *stripe(p, config, status="canceled", created=int(time.time()) - 500)) == 200 and plan(p) == "growth"
    assert post(p, "stripe", *stripe(p, config, cancel_at_period_end=True, created=int(time.time()) + 1)) == 200
    assert plan(p) == "growth" and p.get("/entitlements")["subscriptions"][0]["status"] == "cancelled"
    assert post(p, "stripe", *stripe(p, config, status="canceled", created=int(time.time()) + 2)) == 200 and plan(p) == "free"
    # The same subscription cannot serve a second workspace.
    q = person()
    assert post(q, "stripe", *stripe(q, config, sub="sub_" + p.tenant, created=int(time.time()) + 3)) == 409 and plan(q) == "free"


def test_an_expired_period_ends_the_plan(person, config):
    p = person()
    assert post(p, "stripe", *stripe(p, config)) == 200 and plan(p) == "growth"
    with system_tx() as db:
        db.execute(text("update entitlements set valid_until = now() - interval '1 second' where tenant_id = :t"), {"t": p.tenant})
    assert plan(p) == "free"


# ---- T08: App Store, with a certificate chain made here ----


def chain():
    keys = [ec.generate_private_key(ec.SECP256R1()) for _ in range(3)]
    names = [x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, n)]) for n in ("leaf", "middle", "root")]
    marks = ["1.2.840.113635.100.6.11.1", "1.2.840.113635.100.6.2.1", None]
    certs = []
    for i in range(3):
        parent = min(i + 1, 2)
        b = (x509.CertificateBuilder().subject_name(names[i]).issuer_name(names[parent]).public_key(keys[i].public_key())
             .serial_number(i + 1).not_valid_before(now() - timedelta(days=1)).not_valid_after(now() + timedelta(days=1)))
        if marks[i]:
            b = b.add_extension(x509.UnrecognizedExtension(x509.ObjectIdentifier(marks[i]), b"\x05\x00"), False)
        certs.append(b.sign(keys[parent], hashes.SHA256()))
    return keys, certs


def jws(payload, keys, certs):
    x5c = [base64.b64encode(c.public_bytes(serialization.Encoding.DER)).decode() for c in certs]
    return jwt.encode(payload, keys[0], algorithm="ES256", headers={"x5c": x5c})


def test_app_store(person, config):
    keys, certs = chain()
    config(apple_bundle_id="app.prospectra", apple_root_pem=certs[2].public_bytes(serialization.Encoding.PEM).decode())
    p, q = person(), person()
    stripe(p, config)  # connects the store products to a plan
    ms = lambda d: int(d.timestamp() * 1000)  # noqa: E731
    buy = {"bundleId": "app.prospectra", "appAccountToken": p.tenant, "originalTransactionId": uuid4().hex, "transactionId": uuid4().hex,
           "productId": "growth.month", "expiresDate": ms(now() + timedelta(days=30)), "signedDate": ms(now()), "environment": "Sandbox"}
    receipt = jws(buy, keys, certs)

    def verify(who, r, expect=200):
        return who.post("/billing/verify", {"provider": "app_store", "receipt": r}, expect)

    verify(p, jws(buy, *chain()), 400)  # a chain of somebody else
    verify(p, receipt[:-6] + "AAAAAA", 400)
    verify(p, jws(buy | {"bundleId": "other"}, keys, certs), 400)
    assert verify(p, receipt)["plan"] == "growth"
    assert verify(p, receipt)["plan"] == "growth"  # restore
    verify(q, receipt, 409)
    assert plan(q) == "free"

    def notify(change, **extra):
        inner = jws(buy | {"signedDate": ms(now() + timedelta(seconds=5))} | change, keys, certs)
        return post(p, "app_store", json.dumps({"signedPayload": jws({"notificationUUID": uuid4().hex, "data": {"signedTransactionInfo": inner}} | extra, keys, certs)}).encode())

    assert notify({"revocationDate": ms(now())}) == 200 and plan(p) == "free"
    assert notify({"expiresDate": ms(now() + timedelta(days=60)), "signedDate": ms(now() + timedelta(seconds=9))}) == 200 and plan(p) == "growth"
    assert post(p, "app_store", b'{"signedPayload": "x.y.z"}') == 400


def test_google_play(person, config, monkeypatch):
    p, q = person(), person()
    stripe(p, config)
    config(play_package="app.prospectra", play_service_account="{}")
    monkeypatch.setattr(billing, "google_token", lambda *a: "t")
    end = (now() + timedelta(days=30)).isoformat().replace("+00:00", "Z")
    state = {"subscriptionState": "SUBSCRIPTION_STATE_ACTIVE", "externalAccountIdentifiers": {"obfuscatedExternalAccountId": p.tenant},
             "lineItems": [{"productId": "growth", "expiryTime": end}], "acknowledgementState": "ACKNOWLEDGEMENT_STATE_PENDING"}
    calls = []

    def google(request):
        calls.append(request.url.path)
        return httpx.Response(200, json=state) if "real-token" in request.url.path else httpx.Response(404)

    client = httpx.Client(transport=httpx.MockTransport(google))
    with pytest.raises(Problem):
        billing.play_purchase("invented-token", UUID(p.tenant), client)
    with pytest.raises(Problem) as e:
        billing.play_purchase("real-token", UUID(q.tenant), client)
    assert e.value.code == "purchase_in_use"
    billing.play_purchase("real-token", UUID(p.tenant), client)
    assert plan(p) == "growth" and calls[-1].endswith(":acknowledge")
    state["subscriptionState"] = "SUBSCRIPTION_STATE_EXPIRED"
    billing.play_purchase("real-token", None, client)
    assert plan(p) == "free"


def test_a_webhook_that_failed_can_be_delivered_again(ready, config, monkeypatch):
    from app import inbox

    config(webhook_email_secret="hook")
    ready.sent()
    body = json.dumps({"id": uuid4().hex, "type": "reply", "text": "Tell me more", "message_id": ready.lead("Nusa")["messages"][0]["provider_id"]}).encode()
    good = {"X-Signature": hmac.new(b"hook", body, hashlib.sha256).hexdigest()}
    real = inbox.receive
    monkeypatch.setattr(inbox, "receive", lambda *a: 1 / 0)
    assert post(ready, "email", body, good) == 500
    monkeypatch.setattr(inbox, "receive", real)
    assert post(ready, "email", body, good) == 200 and len(ready.get("/inbox")["items"]) == 1


def test_email_webhook(ready, config):
    config(webhook_email_secret="hook")
    ready.sent()
    pid = ready.lead("Nusa")["messages"][0]["provider_id"]
    body = json.dumps({"id": uuid4().hex, "type": "reply", "message_id": pid, "from": "partners@nusa-pixel.example", "text": "Tell me more"}).encode()
    good = {"X-Signature": hmac.new(b"hook", body, hashlib.sha256).hexdigest()}
    assert post(ready, "email", body) == 400 and post(ready, "email", body, {"X-Signature": "0" * 64}) == 400
    assert post(ready, "email", body, good) == 200 and post(ready, "email", body, good) == 200
    assert [m["category"] for m in ready.get("/inbox")["items"]] == ["interested"]
    bounce = json.dumps({"id": uuid4().hex, "type": "bounce", "message_id": pid}).encode()
    assert post(ready, "email", bounce, {"X-Signature": hmac.new(b"hook", bounce, hashlib.sha256).hexdigest()}) == 200
    config(webhook_email_secret="")
    assert post(ready, "email", b"{}", {"X-Signature": hmac.new(b"", b"{}", hashlib.sha256).hexdigest()}) == 400


# ---- CRM ----


def test_prices_need_approval(ready):
    c = ready.lead("Nusa")["id"]
    p = ready.get("/products")["items"][0]
    body = {"company_id": c, "title": "Website", "lines": [{"product_id": p["id"]}], "valid_until": (now() + timedelta(days=30)).date().isoformat()}
    assert ready.post("/proposals", body, 422)["error"]["code"] == "price_not_approved"
    keep = {k: p[k] for k in ("sku", "name", "description", "solves", "active")}
    ready.put(f"/products/{p['id']}", {**keep, "min_price": 500_000_00, "currency": "IDR", "price_approved": True})
    low = {**body, "lines": [{"product_id": p["id"], "unit_price": 1}]}
    assert ready.post("/proposals", low, 422)["error"]["code"] == "below_minimum"
    made = ready.post("/proposals", {**body, "lines": [{"product_id": p["id"], "quantity": 2}]}, 201)
    assert made["total"] == 100_000_000 and made["status"] == "draft"
    ready.patch(f"/proposals/{made['id']}", {"status": "accepted"}, 409)
    ready.patch(f"/proposals/{made['id']}", {"status": "approved"})
    o = ready.get("/opportunities")["items"][0]
    assert o["amount"] == 100_000_000 and o["stage"] == "PROPOSAL"
    ready.patch(f"/opportunities/{o['id']}", {"version": o["version"] - 1, "stage": "WON"}, 409)
    ready.patch(f"/opportunities/{o['id']}", {"version": o["version"], "stage": "WON"})
    cust = ready.get("/customers")["items"][0]["id"]
    money = {"amount": 100, "currency": "IDR", "received_on": now().date().isoformat()}
    ready.post(f"/customers/{cust}/revenue", money, 201)
    ready.post(f"/customers/{cust}/revenue", {**money, "received_on": (now() + timedelta(days=9)).date().isoformat()}, 422)
    f = ready.get("/reports/funnel")
    assert f["revenue_received"] == [{"currency": "IDR", "amount": 100}] and f["open_pipeline"] == []


def test_meetings_and_calendar(ready):
    c = ready.lead("Nusa")["id"]
    at = (now() + timedelta(days=2)).isoformat()
    m = ready.post("/meetings", {"company_id": c, "title": "Talk; budget, scope", "starts_at": at, "timezone": "Asia/Tokyo"}, 201)
    ics = ready.http.get(f"/v1/meetings/{m['id']}/calendar.ics").text
    assert r"SUMMARY:Talk\; budget\, scope" in ics
    ready.post("/meetings", {"company_id": c, "title": "x", "starts_at": "2020-01-01T00:00:00Z", "timezone": "Asia/Tokyo"}, 422)
    ready.post("/meetings", {"company_id": c, "title": "x", "starts_at": "2030-01-01T00:00:00", "timezone": "Asia/Tokyo"}, 422)
    assert ready.get("/overview")["next_meeting"]["id"] == m["id"]


def test_pages_are_stable(person):
    p = person()
    r = p.post("/companies/import", {"text": "name,domain,country\n" + "\n".join(f"Firm {i},f{i}.example,ID" for i in range(25)) + "\nBad,not a domain,ID\nFirm 1,f1.example,ID"})
    assert (r["added"], r["duplicates"], [e["row"] for e in r["errors"]]) == (25, 1, [27])
    for sort in ("new", "score"):
        seen, cursor = [], ""
        while cursor is not None:
            page = p.get(f"/companies?limit=10&sort={sort}" + (f"&cursor={cursor}" if cursor else ""))
            seen += [c["id"] for c in page["items"]]
            cursor = page["next_cursor"]
        assert len(seen) == len(set(seen)) == 25
    p.get("/companies?cursor=zzz", 400)


# ---- Clock ----


def test_daily_work_runs_once_and_catches_up(person):
    p = person().prepare()
    a = p.post("/agents", {"name": "A", "countries": ["ZZ"], "campaign_id": p.campaign, "at": "01:00"}, 201)["id"]
    p.post(f"/agents/{a}/activate")
    before = datetime(2027, 1, 4, 17, 30, tzinfo=UTC)  # 00:30 on the 5th in Jakarta
    scheduler.tick(before - timedelta(hours=8))  # settles the 4th
    with p.db() as db:
        first = db.scalar(select(func.count()).select_from(AgentRun))
    scheduler.tick(before)
    with p.db() as db:
        assert db.scalar(select(func.count()).select_from(AgentRun)) == first
    with ThreadPoolExecutor(5) as pool:  # five schedulers, hours late
        list(pool.map(lambda _: scheduler.tick(before + timedelta(hours=9)), range(5)))
    with p.db() as db:
        assert db.scalar(select(func.count()).select_from(AgentRun)) == first + 1
        assert db.scalar(select(func.count()).select_from(AgentTask).where(AgentTask.idempotency_key == "growth:2027-01-05")) == 1
        assert set(db.scalars(select(Schedule.last_on))) >= {datetime(2027, 1, 5).date()}  # noqa: DTZ001
    jobs.drain()
    assert p.get("/reports/daily")["items"] and any(n["kind"] == "daily_report" for n in p.get("/notifications")["items"])


def test_a_large_workspace_does_not_hold_up_a_small_one(person):
    big, small = person(), person()
    big.post("/companies/import", {"text": "name\n" + "\n".join(f"C{i}" for i in range(5))})
    with system_tx() as db:
        for p, n in ((big, 30), (small, 1)):
            for i in range(n):
                db.add(AgentTask(tenant_id=UUID(p.tenant), type="growth", idempotency_key=f"x{i}"))
    order = [t for t, _ in jobs.ready(10) if t in (big.tenant, small.tenant)]
    assert small.tenant in order[:2]


def test_outbox_reaches_the_broker_once(person, monkeypatch):
    sent = []
    monkeypatch.setattr(jobs.run_task, "delay", lambda *a: sent.append(a))
    p = person()
    while jobs.relay():
        pass
    sent.clear()
    p.post("/companies", {"name": "A"}, 201)
    jobs.relay()
    jobs.relay()
    assert [t for t, _ in sent] == [p.tenant]

    def down(*a):
        raise ConnectionError

    monkeypatch.setattr(jobs.run_task, "delay", down)
    p.post("/companies", {"name": "B"}, 201)
    with pytest.raises(ConnectionError):
        jobs.relay()
    assert p.tenant in {t for t, _ in jobs.ready()}  # nothing is lost


# ---- Privacy ----


def test_export_and_erase(ready):
    with ready.db() as db:
        from app.delivery import suppress

        suppress(db, "gone@example.com", "unsubscribe")
    r = ready.post("/privacy/export", None, 202)
    ready.http.get("/v1/privacy/requests/{}/download".format(r["id"]))
    privacy.run_due()
    out = ready.get(f"/privacy/requests/{r['id']}/download")
    assert len(out["tables"]["companies"]) == 6 and out["tables"]["drafts"]
    assert not any(k in json.dumps(out) for k in ("sealed_password", "token_hash", "domain_token"))
    ready.post("/privacy/delete", {"confirm": "wrong"}, 422)
    ready.post("/privacy/delete", {"confirm": "Lestari"}, 202)
    ready.post(f"/agents/{ready.agent}/run", {}, 403)
    ready.post("/privacy/delete/cancel")
    ready.get("/companies")
    ready.post("/privacy/delete", {"confirm": "Lestari"}, 202)
    privacy.run_due()
    ready.get("/companies")  # still inside the waiting time
    with system_tx() as db:
        db.execute(update(DeletionRequest).where(DeletionRequest.tenant_id == UUID(ready.tenant)).values(due_at=now()))
    privacy.run_due()
    ready.get("/companies", 404)
    with system_tx() as db:
        assert not db.get(Workspace, UUID(ready.tenant))
        left = {t: db.scalar(text(f"select count(*) from {t} where tenant_id = '{ready.tenant}'"))  # noqa: S608
                for t in ("companies", "drafts", "messages", "agent_tasks", "email_accounts", "reports")}
        assert set(left.values()) == {0}
        assert db.scalar(select(func.count()).select_from(CreditEntry).where(CreditEntry.tenant_id == UUID(ready.tenant))) > 0
        assert db.scalar(select(Suppression.id).where(Suppression.tenant_id.is_(None)).limit(1))
    ready.delete("/me", {"confirm": "DELETE"})
    ready.get("/me", 401)


def test_the_last_owner_stays(person):
    p = person()
    p.delete(f"/members/{p.id}", None, 409)
    p.delete("/me", {"confirm": "DELETE"}, 409)


def test_admin_pages(platform_admin, ready):
    o = platform_admin.get("/admin/overview")
    assert any(w["id"] == ready.tenant for w in o["workspaces"]) and "Nusa" not in json.dumps(o)
    ready.get("/admin/overview", 404)
