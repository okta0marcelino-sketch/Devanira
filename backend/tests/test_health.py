"""T11: the health check fails when a part that customers depend on is gone."""

import importlib.metadata as meta

import redis
from fastapi.testclient import TestClient

from app import jobs
from app.main import app


class Fake:
    alive = True

    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass

    def exists(self, _key):
        return int(self.alive)


def test_ready_needs_a_living_worker(monkeypatch):
    monkeypatch.setattr(jobs, "client", Fake)
    with TestClient(app) as c:
        assert c.get("/v1/health/ready").json() == {"ok": True, "checks": {"database": True, "queue": True, "broker": True, "worker": True}}
        monkeypatch.setattr(Fake, "alive", False)
        r = c.get("/v1/health/ready")
        assert r.status_code == 503 and r.json()["checks"]["worker"] is False


def test_ready_reports_a_missing_broker(monkeypatch):
    def gone():
        raise redis.ConnectionError

    monkeypatch.setattr(jobs, "client", gone)
    with TestClient(app) as c:
        r = c.get("/v1/health/ready")
        assert r.status_code == 503 and r.json()["checks"]["broker"] is False
        assert c.get("/v1/health/live").status_code == 200


def test_the_broker_library_is_a_direct_dependency():
    # kombu imports it for Redis without declaring it, so only development installs had it.
    assert meta.version("packaging")
    assert '"packaging' in open("pyproject.toml").read()
