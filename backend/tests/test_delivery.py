"""T05, T11 and T12: at most one send, honest outcomes, nothing real by accident."""

import smtplib
import socket
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from aiosmtpd.controller import Controller
from aiosmtpd.handlers import Message as Collect
from sqlalchemy import func, select, update

from app import delivery, inbox, jobs
from app.db import now, system_tx
from app.governance import set_flag
from app.models import (
    AgentTask,
    AuditLog,
    Company,
    CountryPolicy,
    Draft,
    EmailAccount,
    EmailEvent,
    FollowUp,
    Message,
    Workspace,
)
from app.security import seal, unsubscribe_token


class Counter:
    """A provider that records what it was given."""

    def __init__(self, error=None):
        self.mails, self.error = [], error

    def __call__(self, message):
        return self

    def send(self, account, mail):
        self.mails.append(mail)
        if self.error:
            raise self.error
        return "id-" + uuid4().hex


def scheduled(p, name="Nusa"):
    d = p.draft(name)
    p.post(f"/drafts/{d['id']}/approve", {"version": d["version"]})
    return UUID(p.post(f"/drafts/{d['id']}/send", None, 202)["message"]["id"])


def state(p, mid):
    with p.db() as db:
        return db.get_one(Message, mid).state


def test_twenty_workers_send_once(ready):
    mid, provider = scheduled(ready), Counter()

    def work(_):
        try:
            return delivery.dispatch(UUID(ready.tenant), mid, provider)
        except Exception as e:  # noqa: BLE001
            return type(e).__name__

    with ThreadPoolExecutor(12) as pool:
        list(pool.map(work, range(20)))
    assert len(provider.mails) == 1


def test_twenty_requests_make_one_message(ready):
    d = ready.draft("Nusa")
    ready.post(f"/drafts/{d['id']}/approve", {"version": 1})
    with ThreadPoolExecutor(8) as pool:
        ids = {r["message"]["id"] for r in pool.map(lambda _: ready.post(f"/drafts/{d['id']}/send", None, 202), range(20))}
    assert len(ids) == 1
    jobs.drain()
    ready.post(f"/messages/{ids.pop()}/send", None, 202)
    jobs.drain()
    with ready.db() as db:
        assert db.scalar(select(func.count()).select_from(EmailEvent).where(EmailEvent.kind == "sent")) == 1


def test_an_unclear_answer_is_never_sent_again(ready):
    mid, provider = scheduled(ready), Counter(TimeoutError())
    assert delivery.dispatch(UUID(ready.tenant), mid, provider) == "UNCERTAIN"
    for _ in range(3):
        assert delivery.dispatch(UUID(ready.tenant), mid, provider) == "UNCERTAIN"
    assert len(provider.mails) == 1
    ready.post(f"/messages/{mid}/send", None, 409)
    assert ready.get("/overview")["unclear_deliveries"] == 1
    assert ready.post(f"/messages/{mid}/reconcile", {"delivered": True})["state"] == "SENT"
    assert ready.lead("Nusa")["stage"] == "CONTACTED"


def test_a_worker_that_died_while_sending(ready):
    mid = scheduled(ready)
    with ready.db() as db:
        db.get_one(Message, mid).state = "DISPATCHING"
    provider = Counter()
    assert delivery.dispatch(UUID(ready.tenant), mid, provider) == "UNCERTAIN" and not provider.mails


def test_a_lost_worker_is_noticed_and_the_task_runs_again(ready):
    ready.post(f"/leads/{ready.lead('Nusa')['id']}/audit", None, 202)
    with ready.db() as db:
        t = db.scalar(select(AgentTask).where(AgentTask.state == "QUEUED"))
        t.state, t.lease, t.lease_until, t.attempt = "RUNNING", uuid4(), now() - timedelta(seconds=1), 1
        tid = t.id
    jobs.ready()
    with ready.db() as db:
        t = db.get_one(AgentTask, tid)
        assert t.state == "QUEUED" and t.error == "worker_lost" and t.not_before > now()
        t.not_before = now()
    jobs.drain()
    with ready.db() as db:
        assert db.get_one(AgentTask, tid).state == "SUCCEEDED"


def test_a_task_that_keeps_failing_ends_in_the_dead_letters(ready, monkeypatch):
    from app import agents

    def broken(job):
        raise RuntimeError("no")

    monkeypatch.setattr(agents.HANDLERS["website_audit"], "run", broken)
    ready.post(f"/leads/{ready.lead('Nusa')['id']}/audit", None, 202)
    for _ in range(3):
        jobs.drain()
        with ready.db() as db:
            db.execute(update(AgentTask).where(AgentTask.state == "QUEUED").values(not_before=now()))
    jobs.drain()
    dead = ready.get("/dead-letters")["items"]
    assert [d["error"] for d in dead] == ["RuntimeError"]
    monkeypatch.undo()
    ready.post(f"/dead-letters/{dead[0]['id']}/retry")
    assert jobs.drain() > 0 and ready.get("/dead-letters")["items"] == []


def test_emergency_stop_takes_back_what_waits(ready):
    mid = scheduled(ready)
    r = ready.post("/workspace/emergency-stop", {"on": True})
    assert r["cancelled"] == 1 and r["acknowledged_at"]
    jobs.drain()
    assert state(ready, mid) == "CANCELLED"
    d = ready.draft("Rimba")
    assert ready.post(f"/drafts/{d['id']}/approve", {"version": 1}, 422)["error"]["details"]["reason"] == "workspace_stop"
    ready.post(f"/agents/{ready.agent}/run", {}, 409)
    # Lifting it sends nothing by itself.
    ready.post("/workspace/emergency-stop", {"on": False})
    jobs.drain()
    assert state(ready, mid) == "CANCELLED"
    ready.post(f"/drafts/{ready.draft('Nusa')['id']}/send", None, 202)
    jobs.drain()
    assert state(ready, mid) == "SENT"


def test_platform_stop(ready, platform_admin):
    mid = scheduled(ready)
    ready.post("/admin/emergency-stop", {"on": True, "reason": "test"}, 404)
    assert platform_admin.post("/admin/emergency-stop", {"on": True, "reason": "test"})["cancelled"] >= 1
    jobs.drain()
    assert state(ready, mid) == "CANCELLED"
    platform_admin.post("/admin/emergency-stop", {"on": False, "reason": "test"})


# ---- Real email stays off ----


def smtp_sender(p):
    with p.db() as db:
        a = EmailAccount(id=uuid4(), tenant_id=p.tenant, kind="smtp", from_name="Rina", from_email="rina@lestari.example", host="127.0.0.1",
                         port=2525, username="u", verified_at=now(), checks={"ok": True, "at": now().isoformat()})
        a.sealed_password = seal("secret", f"email:{a.id}")
        db.add(a)
        return a.id


def test_real_email_needs_every_switch(ready, config, platform_admin):
    aid = smtp_sender(ready)
    steps = {s["step"]: s["done"] for s in ready.get("/workspace/live-email")["steps"]}
    assert steps == {"server": False, "platform": False, "plan": False, "identity": True, "sender": True, "country_policy": False}
    r = ready.post("/workspace/live-email", {"on": True, "confirm": "SEND REAL EMAIL"}, 409)
    assert set(r["error"]["details"]["missing"]) == {"server", "platform", "plan", "country_policy"}
    with pytest.raises(delivery.Rejected):
        delivery.Smtp()
    platform_admin.post("/admin/live-outbound", {"on": True, "reason": "test", "confirm": "SEND REAL EMAIL"}, 409)
    with ready.db() as db:
        d = db.scalar(select(Draft).join(Company, Company.id == Draft.company_id).where(Company.name.like("Nusa%")))
        d.email_account_id = aid
        did = d.id
    r = ready.post(f"/drafts/{did}/approve", {"version": 1}, 422)
    assert r["error"]["details"]["reason"] == "live_platform"


def open_everything(p, config, admin):
    config(outbound_live=True)
    with system_tx() as db:
        set_flag(db, "live_outbound", {"on": True})
        db.add(CountryPolicy(country="NZ", version=uuid4().hex, enabled=True, recipient_types=["business_role"], requires_permission=False,
                             window_start=0, window_end=24, weekdays_only=False, source_url="https://example.com", reviewer="Test",
                             reviewed_at=now(), expires_at=now() + timedelta(days=1), sandbox_only=False))
    admin.post(f"/admin/workspaces/{p.tenant}/plan", {"plan": "growth", "days": 1, "reason": "test"})
    aid = smtp_sender(p)
    p.post("/workspace/live-email", {"on": True}, 422)
    p.post("/workspace/live-email", {"on": True, "confirm": "SEND REAL EMAIL"})
    with p.db() as db:
        assert db.scalar(select(AuditLog.id).where(AuditLog.action == "live_email_on"))
        c = db.scalar(select(Company).where(Company.name.like("Nusa%")))
        c.country = "NZ"
        db.scalar(select(Draft).where(Draft.company_id == c.id)).email_account_id = aid


def test_live_adapter_against_a_local_sink(ready, config, platform_admin, monkeypatch):
    """The real SMTP code, with a server in this process as the only target."""
    open_everything(ready, config, platform_admin)
    mid = scheduled(ready)
    # The adapter itself refuses a private address.
    assert delivery.dispatch(UUID(ready.tenant), mid) == "FAILED"

    class Sink(Collect):
        got = []

        def handle_message(self, message):
            self.got.append(message)

    with socket.create_server(("127.0.0.1", 0)) as free:
        port = free.getsockname()[1]
    server = Controller(Sink(), hostname="127.0.0.1", port=port)
    server.start()
    try:
        monkeypatch.setattr(delivery.Smtp, "client", smtplib.SMTP)
        monkeypatch.setattr(delivery.Smtp, "secure", False)
        with ready.db() as db:
            db.execute(update(EmailAccount).where(EmailAccount.kind == "smtp").values(port=port))
            db.get_one(Message, mid).state = "RESERVED"
        assert delivery.dispatch(UUID(ready.tenant), mid) == "SENT"
    finally:
        server.stop()
    [mail] = Sink.got
    assert mail["To"] == "partners@nusa-pixel.example" and mail["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    text = mail.get_payload(decode=True).decode()
    assert "PT Contoh Lestari" in text and "/unsubscribe/" in text


def test_the_sandbox_reaches_no_network(ready, monkeypatch):
    def refuse(*a, **k):
        raise AssertionError("network used")

    monkeypatch.setattr("socket.create_connection", refuse)
    mid = scheduled(ready)
    jobs.drain()
    assert state(ready, mid) == "SENT"


def test_sender_verification_reads_dns(ready, monkeypatch):
    records = {}
    monkeypatch.setattr(delivery, "txt", lambda name: records.get(name, []))
    a = ready.post("/senders", {"from_name": "Rina", "from_email": "hello@lestari.example", "host": "smtp.example.com", "username": "u",
                                "password": "very-secret", "dkim_selector": "s1"}, 201)
    assert "very-secret" not in str(a) and a["has_password"]
    assert ready.post(f"/senders/{a['id']}/verify")["verified_at"] is None
    records.update({"lestari.example": [a["dns_record"], "v=spf1 include:example.com -all"], "_dmarc.lestari.example": ["v=DMARC1; p=none"]})
    v = ready.post(f"/senders/{a['id']}/verify")
    assert v["verified_at"] and not v["checks"]["ok"] and not v["checks"]["dkim"]
    records["s1._domainkey.lestari.example"] = ["v=DKIM1; p=" + "A" * 60]
    assert ready.post(f"/senders/{a['id']}/verify")["checks"]["ok"]
    records["lestari.example"] = [a["dns_record"], "v=spf1 +all"]
    assert not ready.post(f"/senders/{a['id']}/verify")["checks"]["spf"]


# ---- Replies, opt-outs, follow-ups ----


@pytest.mark.parametrize(("text", "category"), [
    ("Please remove me from your list", "unsubscribe"), ("Tolong jangan hubungi kami lagi", "unsubscribe"),
    ("Not interested, thanks. What a price!", "not_interested"), ("Maaf, kami belum butuh", "not_interested"),
    ("I am out of the office until Monday", "out_of_office"), ("How much does it cost?", "pricing"), ("Berapa biayanya?", "pricing"),
    ("Can we schedule a call on Tuesday?", "meeting"), ("Please send us a proposal", "proposal"), ("Kami terbuka untuk kerja sama", "partnership"),
    ("Yes please, tell me more", "interested"), ("Do you have a portfolio", "information"), ("Asdf", "unknown"),
    ("Sounds good\n\nOn Monday Rina wrote:\n> You can stop these emails here: unsubscribe", "interested"),
])
def test_what_a_reply_means(text, category):
    assert inbox.classify("Re: Website for you", text) == category


def test_opt_out_link(ready):
    mid = UUID(ready.sent())
    with ready.db() as db:
        c = db.get_one(Message, mid).company_id
    token = unsubscribe_token(mid, UUID(ready.tenant))
    anyone = ready.http.__class__(ready.http.app)
    assert anyone.get(f"/v1/unsubscribe/{token}").json() == {"valid": True}
    assert ready.lead("Nusa")["stage"] == "CONTACTED"  # reading changes nothing
    assert anyone.post("/v1/unsubscribe", json={"token": token[:-3] + "abc"}).status_code == 404
    assert anyone.post(f"/v1/unsubscribe/{token}").status_code == 200
    assert ready.lead("Nusa")["stage"] == "OPTED_OUT"
    with ready.db() as db:
        assert delivery.suppressed(db, " Partners@Nusa-Pixel.example ")
        assert db.get_one(Company, c).stage == "OPTED_OUT"


def test_one_follow_up_and_a_reply_stops_it(person):
    p = person().prepare(follow_up=True).research()
    mid = UUID(p.sent())

    def due():
        with p.db() as db:
            f = db.scalar(select(FollowUp))
            assert f.due_at.weekday() < 5 and 5 <= (f.due_at - now()).days + 1 <= 9
            db.execute(update(AgentTask).where(AgentTask.type == "followup").values(not_before=now()))
        jobs.drain()

    due()
    second = next(d for d in p.lead("Nusa")["drafts"] if d["follow_up_of"])
    assert second["status"] == "pending" and second["subject"].startswith("Re: ")
    p.post(f"/drafts/{second['id']}/approve", {"version": 1})
    p.post(f"/messages/{mid}/simulate-reply", {"body": "Not interested, thank you"}, 201)
    p.post(f"/drafts/{second['id']}/send", None, 422)
    with p.db() as db:
        assert db.scalar(select(func.count()).select_from(FollowUp)) == 1
        assert db.scalar(select(func.count()).select_from(AgentTask).where(AgentTask.type == "followup")) == 1


def test_a_reply_before_the_follow_up_cancels_it(person):
    p = person().prepare(follow_up=True).research()
    mid = p.sent()
    p.post(f"/messages/{mid}/simulate-reply", {"body": "I am out of the office"}, 201)
    with p.db() as db:
        assert db.scalar(select(FollowUp.state)) == "WAITING"
    p.post(f"/messages/{mid}/simulate-reply", {"body": "Please unsubscribe us"}, 201)
    with p.db() as db:
        assert db.scalar(select(FollowUp.state)) == "CANCELLED"
        db.execute(update(AgentTask).where(AgentTask.type == "followup").values(not_before=now()))
    jobs.drain()
    assert not any(d["follow_up_of"] for d in p.lead("Nusa")["drafts"])


def test_complaints_pause_the_sender(ready):
    ids = [UUID(ready.sent(n)) for n in ("Nusa", "Rimba")]
    with ready.db() as db:
        for m in ids:
            delivery.email_event(db, db.get_one(Message, m), "complaint", {})
    with ready.db() as db:
        assert not db.scalar(select(EmailAccount.healthy))
    d = ready.draft("Kopi")
    assert ready.post(f"/drafts/{d['id']}/approve", {"version": 1}, 422)["error"]["details"]["reason"] == "sender_health"


def test_suspended_workspace_does_nothing(ready, platform_admin):
    mid = scheduled(ready)
    platform_admin.patch(f"/admin/workspaces/{ready.tenant}", {"status": "suspended", "reason": "abuse"})
    jobs.drain()
    assert state(ready, mid) == "CANCELLED"
    ready.post("/campaigns", {"name": "x"}, 403)
    with system_tx() as db:
        db.get_one(Workspace, UUID(ready.tenant)).status = "active"
