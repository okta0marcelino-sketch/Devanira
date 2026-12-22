# API v1

Use the [OpenAPI contract](openapi.json). Regenerate it and mobile route constants with `node --import tsx scripts/contract.ts`. Schema changes require client regression checks. Application endpoints are relative to /api/v1. HTTPS is required outside local evaluation. Bearer access is for the private native client. The web client exchanges an owner key with POST /session and revokes its browser cookie with DELETE /session. Never log either credential. All mutations use application/json, including empty action objects.

| Method | Path | Result |
|---|---|---|
| GET | /workspace | Private snapshot with the 100 most recent tasks, 250 newest files, records and current ledger |
| POST | /tasks | 202 with id. Supply UUID requestId, prompt, optional mode, kind, project and UTF-8 text attachment |
| GET | /tasks/{id} | Task, submitted text, activity and output metadata |
| GET | /tasks/{id}/events | SSE ordered by monotonically increasing seq with Last-Event-ID replay. Close at terminal state. Reconnect after rotation or resume. |
| POST | /tasks/{id}/pause, /resume, /cancel, /retry | Transition under a row lock. Illegal state gives 409 |
| GET | /artifacts, /artifacts/{id} | Authenticated list and file. Only safe formats permit inline preview |
| GET | /usage, /budget, /models | Integer micro-USD totals and authorized model list. Empty while blocked |
| GET, POST | /projects, /memory, /agents, /automations | Owner-scoped list and creation. An agent must pass a bounded test run |
| POST | /agents/{id}/versions | Submit complete replacement instructions and a test case. Returns a new inactive ID with its own version and previous ID. Existing schedules stay pinned to the approved ID |
| POST | /agents/{id}/activate | Approve tested version using version number |
| DELETE | /projects/{id}, /memory/{id}, /agents/{id}, /automations/{id} | Remove selected record. Deleting an agent cancels future scheduling |
| POST | /session | Body `token`, optional `code`, `app`, `label`. 401 with "Code required" or "Wrong code". With `app: true` the reply holds a session token |
| GET, POST | /security, /security/authenticator, /enable, /disable, /retention, /log, /erase | Two-step verification, retention, log check, erase |
| DELETE | /sessions, /sessions/{id} | Sign out other devices, or one |
| GET | /search?q= | Tasks, results, records and archive |
| DELETE | /tasks/{id} | Erase a finished task and its files |
| POST | /memory/{id} | Correct a note using its version |
| POST | /gateway/estimate | Highest possible cost. Sends nothing |
| GET, POST | /usage/holds | Reserved calls older than two minutes, and matching them with one billed total in micro-USD. 409 when the list changed, 422 above the reservation |
| GET, POST | /feedback | Problems and ideas kept in the workspace |
| GET | /artifacts/{id}?as=docx, pdf, pptx, xlsx | Converted copy |

Changes are limited to 240 per minute. DELETE also needs `Content-Type: application/json`.

The server does not implement broad task approval, arbitrary edits, signed public URLs, multi-user signup or external side effects. Unsupported task actions fail closed. The OpenAPI schema describes inputs and operation routes. Response bodies still need full schema generation.
