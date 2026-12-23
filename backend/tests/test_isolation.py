"""T03: one workspace can never reach another one's data."""

from uuid import uuid4

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.db import engine, system_tx, tenant_tx
from app.jobs import execute
from app.models import TENANT_TABLES, AgentTask, AuditLog, Base, Company, CreditEntry


def test_the_application_role_has_no_special_rights():
    with engine().connect() as c:
        role, power, bypass = c.execute(text("select rolname, rolsuper, rolbypassrls from pg_roles where rolname = current_user")).one()
        assert (role, power, bypass) == ("prospectra_app", False, False)
        assert not c.execute(text("select 1 from pg_tables where schemaname='public' and tableowner = current_user")).first()


def test_every_table_with_a_tenant_is_protected():
    with engine().connect() as c:
        rows = c.execute(text(
            "select c.relname, c.relrowsecurity, c.relforcerowsecurity, count(p.polname) from pg_class c "
            "join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped "
            "left join pg_policy p on p.polrelid = c.oid "
            "where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and c.relname <> 'sessions' group by 1,2,3")).all()
    assert sorted(r[0] for r in rows) == TENANT_TABLES
    assert all(r[1] and r[2] and r[3] == 4 for r in rows), rows


def test_without_a_workspace_nothing_is_visible(ready):
    with engine().begin() as c:
        for t in ("companies", "drafts", "messages", "email_accounts", "workspaces", "credit_ledger"):
            assert c.execute(text(f"select count(*) from {t}")).scalar() == 0


def test_every_id_from_another_workspace_is_unknown(ready, person):
    other = person(workspace="Other")
    lead = ready.lead("Nusa")
    draft = lead["drafts"][0]["id"]
    mid = ready.sent()
    ids = [
        ("GET", f"/leads/{lead['id']}"), ("GET", f"/drafts/{draft}"), ("GET", f"/campaigns/{ready.campaign}"),
        ("GET", f"/agents/{ready.agent}"), ("GET", f"/runs/{ready.run}"), ("POST", f"/campaigns/{ready.campaign}/start"),
        ("POST", f"/drafts/{draft}/send"), ("POST", f"/drafts/{draft}/reject"), ("POST", f"/agents/{ready.agent}/pause"),
        ("POST", f"/leads/{lead['id']}/audit"), ("POST", f"/messages/{mid}/send"), ("GET", f"/inbox/{mid}"),
    ]
    for method, path in ids:
        other.call(method, path, {} if method == "POST" else None, 404)
    other.http.headers["X-Workspace"] = ready.tenant
    other.get("/companies", 404)


def test_the_database_refuses_foreign_rows(ready, person):
    other = person(workspace="Other")
    lead = ready.lead("Nusa")["id"]
    with pytest.raises(DBAPIError), tenant_tx(other.tenant) as db:
        db.add(Company(tenant_id=ready.tenant, name="Planted"))
        db.flush()
    # A reference into another workspace breaks the composite key.
    with pytest.raises(DBAPIError), tenant_tx(other.tenant) as db:
        db.execute(text("insert into notes (id, tenant_id, company_id, text) values (:i, :t, :c, 'x')"),
                   {"i": uuid4(), "t": other.tenant, "c": lead})


def test_a_queue_message_with_the_wrong_workspace_does_nothing(ready, person):
    other = person(workspace="Other")
    ready.post(f"/leads/{ready.lead('Nusa')['id']}/audit", None, 202)
    with ready.db() as db:
        task = db.scalar(select(AgentTask.id).where(AgentTask.state == "QUEUED"))
    assert execute(other.tenant, task) == "MISSING"


def test_history_cannot_be_rewritten(ready):
    for model, sql in ((AuditLog, "update audit_logs set action='x'"), (CreditEntry, "delete from credit_ledger")):
        with pytest.raises(DBAPIError), system_tx() as db:
            assert db.scalar(select(model.id).limit(1))
            db.execute(text(sql))


def test_roles(person, platform_admin):
    owner = person().prepare()
    platform_admin.post(f"/admin/workspaces/{owner.tenant}/plan", {"plan": "team", "days": 30, "reason": "pilot"})
    company = owner.post("/companies", {"name": "Contoh", "research": False}, 201)["id"]
    for role, allowed in {"manager": {"draft", "crm", "agents"}, "operator": {"draft", "crm"}, "compliance": {"compliance"}, "viewer": set()}.items():
        email = f"{uuid4().hex[:8]}@example.com"
        t = owner.post("/members/invite", {"email": email, "role": role}, 201)["development_token"]
        guest = person(workspace=None)  # signed in as somebody else
        r = guest.http.post("/v1/auth/invite", json={"token": t, "password": "correct horse 9", "name": role})
        assert r.status_code == 200, r.text
        guest.http.headers["X-Workspace"] = owner.tenant
        assert guest.get("/me")["workspaces"][-1]["role"] == role
        tries = {
            "draft": ("POST", "/campaigns", {"name": "x"}, 201), "crm": ("POST", f"/leads/{company}/notes", {"text": "x"}, 201),
            "agents": ("POST", "/workspace/emergency-stop", {"on": False}, 200), "compliance": ("GET", "/audit", None, 200),
            "settings": ("PATCH", "/workspace", {"name": "Taken"}, 200), "privacy": ("POST", "/privacy/export", {}, 202),
            "members": ("POST", "/members/invite", {"email": "a@example.com", "role": "owner"}, 201),
        }
        for permission, (m, path, body, ok) in tries.items():
            guest.call(m, path, body, ok if permission in allowed else 403)


def test_models_and_tables_agree():
    assert {t for t in TENANT_TABLES} <= set(Base.metadata.tables)
