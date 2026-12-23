# API

111 paths under `/v1`. The machine-readable description is made from the code:
`cd backend && uv run python -c "import json; from app.main import app; print(json.dumps(app.openapi()))"`.

**Sign-in.** Browsers get an HttpOnly cookie and must send the right `Origin`. Phones get a
bearer token. A watch gets its own token, tied to one workspace, for `/watch/summary` and
`/watch/pause` only.

**Workspace.** Every request about a workspace names it in `X-Workspace`. An id from another
workspace answers 404, as if it did not exist.

**Repeating.** Creating requests accept `Idempotency-Key` and give the first answer again.

**Errors.** `{"error": {"code", "message", "details", "request_id"}}`. The message is a plain
English sentence that clients translate. 401 signed out, 402 limit reached, 403 not allowed,
404 unknown, 409 changed meanwhile, 422 not valid or stopped by a rule, 429 too many.

**Lists.** `limit` and `cursor`; the answer has `items` and `next_cursor`.

**Webhooks.** `/webhooks/{provider}` for Stripe, App Store, Google Play and email events. Each is
verified by signature and handled once.
