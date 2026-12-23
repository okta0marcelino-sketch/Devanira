"""The HTTP API under /v1."""

import json
import logging
from uuid import uuid4

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException

from .access import cookie_name
from .config import settings
from .db import system_tx
from .errors import Problem
from .models import IdempotentReply
from .routes import account, catalog, leads, outreach, platform, sales
from .security import digest

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)  # It would log addresses with their query.
log = logging.getLogger("prospectra.api")
dev = settings().env != "production"
app = FastAPI(title="Prospectra API", version="0.1.0", openapi_url="/v1/openapi.json" if dev else None, docs_url=None, redoc_url=None)
v1 = APIRouter(prefix="/v1")
for module in (account, catalog, leads, outreach, sales, platform):
    v1.include_router(module.router)
app.include_router(v1)


def problem(request: Request, status: int, code: str, message: str, details: dict | None = None) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message, "details": details or {}, "request_id": getattr(request.state, "id", "")}},
        status,
    )


@app.exception_handler(Problem)
def on_problem(request: Request, e: Problem):
    r = problem(request, e.status, e.code, e.message, e.details)
    if "retry_after" in e.details:
        r.headers["Retry-After"] = str(e.details["retry_after"])
    return r


@app.exception_handler(RequestValidationError)
def on_invalid(request: Request, e: RequestValidationError):
    # Names the field but does not repeat the value, which may be a password.
    fields = [{"field": ".".join(str(p) for p in x["loc"][1:]), "message": x["msg"]} for x in e.errors()]
    return problem(request, 422, "invalid", "Some values are missing or not valid.", {"fields": fields})


@app.exception_handler(HTTPException)
def on_http(request: Request, e: HTTPException):
    return problem(request, e.status_code, "not_found" if e.status_code == 404 else "http_error", str(e.detail))


def _claim(scope: str, key: str, fingerprint: str) -> tuple[int, dict] | None:
    """None means: go ahead. Otherwise the stored answer."""
    with system_tx() as db:
        new = insert(IdempotentReply).values(id=uuid4(), scope=scope, key=key, fingerprint=fingerprint).on_conflict_do_nothing()
        if db.scalar(new.returning(IdempotentReply.id)):
            return None
        r = db.scalar(select(IdempotentReply).where(IdempotentReply.scope == scope, IdempotentReply.key == key))
        if not r or r.fingerprint != fingerprint:
            raise Problem(422, "key_reused", "This Idempotency-Key was used for a different request.")
        if r.status is None:
            raise Problem(409, "in_progress", "The first request with this key is still running.")
        return r.status, r.body


def _keep(scope: str, key: str, status: int, body: dict | None) -> None:
    with system_tx() as db:
        where = (IdempotentReply.scope == scope, IdempotentReply.key == key)
        # A server error may be tried again with the same key.
        db.execute(delete(IdempotentReply).where(*where) if status >= 500
                   else update(IdempotentReply).where(*where).values(status=status, body=body))


@app.middleware("http")
async def envelope(request: Request, call_next):
    request.state.id = uuid4().hex
    scope = key = None
    try:
        k = request.headers.get("idempotency-key")
        path = request.url.path
        # Answers that hold a token are never stored.
        if k and request.method == "POST" and not path.startswith(("/v1/auth/", "/v1/watch/session", "/v1/webhooks/")):
            who = request.headers.get("authorization") or request.cookies.get(cookie_name(), "")
            fingerprint = digest((await request.body()).decode("utf-8", "replace"))
            mine = digest(f"{who}|{request.headers.get('x-workspace', '')}|{path}")
            old = await run_in_threadpool(_claim, mine, k[:200], fingerprint)
            if old:
                response = JSONResponse(old[1], old[0], headers={"Idempotent-Replay": "true"})
                response.headers["X-Request-Id"] = request.state.id
                return response
            scope, key = mine, k[:200]
        response = await call_next(request)
        if scope:
            body = b"".join([c async for c in response.body_iterator])
            await run_in_threadpool(_keep, scope, key, response.status_code, json.loads(body) if body else None)
            scope = None
            response = Response(body, response.status_code, dict(response.headers))
    except Problem as e:
        response = on_problem(request, e)
    except Exception:
        log.exception("request %s failed", request.state.id)
        if scope:
            await run_in_threadpool(_keep, scope, key, 500, None)
        response = problem(request, 500, "server_error", "Something went wrong on our side. Please try again.")
    h = response.headers
    h["X-Request-Id"] = request.state.id
    h["X-Content-Type-Options"] = "nosniff"
    h.setdefault("Cache-Control", "no-store")
    return response
