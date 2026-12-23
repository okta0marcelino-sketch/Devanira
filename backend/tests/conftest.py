"""Real PostgreSQL with the application's own role, so isolation is tested as
it runs in production. No test may reach the internet."""

import os
import subprocess
import sys
from pathlib import Path
from uuid import UUID, uuid4

ROOT = Path(__file__).parent.parent
WORKER = os.environ.get("PYTEST_XDIST_WORKER", "main")
NAME = f"pros_test_{WORKER}"
HOST = os.environ.get("TEST_PGHOST", "/home/pg")
USER = os.environ.get("TEST_PGUSER", "root")
OWNER = f"postgresql+psycopg://{USER}@/{NAME}?host={HOST}"
os.environ.update(
    PROSPECTRA_ENV="test",
    PROSPECTRA_DATABASE_URL=OWNER + "&options=-crole%3Dprospectra_app",
    PROSPECTRA_MIGRATION_URL=OWNER,
    PROSPECTRA_REDIS_URL="redis://127.0.0.1:1/0",
    PROSPECTRA_ORIGIN="http://testserver",
    PROSPECTRA_SIGNUP_OPEN="true",
)

import psycopg  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import access, jobs  # noqa: E402
from app.config import settings  # noqa: E402
from app.db import system_tx, tenant_tx  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def database():
    with psycopg.connect(host=HOST, user=USER, dbname="postgres", autocommit=True) as c:
        c.execute(f"drop database if exists {NAME} with (force)")
        c.execute(f"create database {NAME}")
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, check=True, capture_output=True)
    from app.seed import reference

    with system_tx() as db:
        reference(db)


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    access._local.clear()
    from sqlalchemy import delete

    from app.governance import set_flag
    from app.models import CountryPolicy

    with system_tx() as db:
        set_flag(db, "emergency_stop", {"on": False})
        set_flag(db, "live_outbound", {"on": False})
        for name in ("ai", "brave", "brave_used"):
            set_flag(db, name, {})
        db.execute(delete(CountryPolicy).where(CountryPolicy.country != "ZZ"))
        # Work left by another test would run in this one.
        from sqlalchemy import text

        db.execute(text("update agent_tasks set state='CANCELLED' where state in ('QUEUED','RUNNING')"))


@pytest.fixture
def config(monkeypatch):
    def change(**values):
        for k, v in values.items():
            monkeypatch.setattr(settings(), k, v)

    return change


class Person:
    """A signed-in browser with a workspace."""

    def __init__(self, email=None, workspace="Lestari"):
        self.email = email or f"{uuid4().hex[:10]}@example.com"
        self.http = TestClient(app, headers={"Origin": "http://testserver"}, raise_server_exceptions=False)
        r = self.http.post("/v1/auth/register", json={"email": self.email, "password": "correct horse 9", "name": "Rina Putri"})
        assert r.status_code == 202, r.text
        r = self.http.post("/v1/auth/verify", json={"token": r.json()["development_token"]})
        assert r.status_code == 200, r.text
        self.id = UUID(self.get("/me")["id"])
        self.tenant = None
        if workspace:
            self.tenant = self.post("/workspaces", {"name": workspace}, 201)["id"]
            self.http.headers["X-Workspace"] = self.tenant

    def call(self, method, path, body=None, expect=200, **headers):
        r = self.http.request(method, "/v1" + path, json=body, headers=headers)
        assert r.status_code == expect, f"{method} {path}: {r.status_code} {r.text}"
        return r.json()

    def get(self, path, expect=200):
        return self.call("GET", path, None, expect)

    def post(self, path, body=None, expect=200, **headers):
        return self.call("POST", path, body or {}, expect, **headers)

    def put(self, path, body, expect=200):
        return self.call("PUT", path, body, expect)

    def patch(self, path, body, expect=200):
        return self.call("PATCH", path, body, expect)

    def delete(self, path, body=None, expect=200):
        return self.call("DELETE", path, body, expect)

    def db(self):
        return tenant_tx(self.tenant)

    def prepare(self, mode="draft", **campaign):
        """Business, active products and a running sandbox campaign."""
        self.put("/business", {
            "name": "Lestari Informatika Indonesia", "domain": "https://www.lestari.example/", "legal_name": "PT Contoh Lestari",
            "postal_address": "Jalan Contoh 1, Jakarta", "country": "ID", "template": "lestari"})
        for p in self.get("/products")["items"]:
            keep = {k: p[k] for k in ("sku", "name", "description", "solves", "discovery_question")}
            self.put(f"/products/{p['id']}", {**keep, "active": True})
        if mode != "draft":
            self.patch("/workspace", {"mode": mode, "confirm": "AUTONOMOUS"})
        self.campaign = self.post("/campaigns", {"name": "First", **campaign}, 201)["id"]
        self.post(f"/campaigns/{self.campaign}/start")
        return self

    def research(self, **agent):
        body = {"name": "Scout", "countries": ["ZZ"], "source": "demo", "campaign_id": self.campaign, **agent}
        a = self.post("/agents", body, 201)["id"]
        self.post(f"/agents/{a}/activate")
        self.agent = a
        self.run = self.post(f"/agents/{a}/run", {}, 202)["run_id"]
        jobs.drain()
        return self

    def lead(self, name):
        rows = [c for c in self.get("/companies")["items"] if name in c["name"]]
        return self.get(f"/leads/{rows[0]['id']}")

    def draft(self, name):
        return self.get(f"/drafts/{self.lead(name)['drafts'][0]['id']}")

    def sent(self, name="Nusa"):
        """Approves and sends the draft for a demo company."""
        d = self.draft(name)
        self.post(f"/drafts/{d['id']}/approve", {"version": d["version"]})
        m = self.post(f"/drafts/{d['id']}/send", None, 202)["message"]
        jobs.drain()
        return m["id"]


@pytest.fixture
def person():
    return Person


@pytest.fixture
def ready(person):
    """A workspace whose demo leads are researched and drafted."""
    return person().prepare().research()


@pytest.fixture
def platform_admin(person):
    p = person(workspace=None)
    with system_tx() as db:
        db.get_one(User, p.id).is_admin = True
    return p
