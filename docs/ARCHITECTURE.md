# Architecture

```
Browser / PWA ─┐                       ┌─ Next.js (pages, no data access)
Android, iOS ──┼─ HTTPS ─ nginx ───────┤
Watches ───────┘                       └─ FastAPI /v1 ─ PostgreSQL ─ Celery workers ─┬─ websites
                                                         (truth)       │ Redis       ├─ search
                                                                       (wake-up)     ├─ Kilatin AI
                                                                                     └─ SMTP (off)
```

- **PostgreSQL is the queue.** A request writes its task and an outbox row in one
  transaction. Celery and Redis only wake workers; losing Redis loses nothing. Tasks have
  leases, retries and dead letters.
- **Tenant isolation in the database.** The application signs in as a role without rights
  over the tables. Row level security needs `app.tenant` in each transaction; composite
  foreign keys stop references across workspaces.
- **The policy engine is plain code** (`policy.py`): facts in, decision out, no model and no
  network. AI output is text to check, never an instruction.
- **One gate for the web.** `netfetch.py` resolves a name once, refuses private addresses and
  connects to exactly the address it checked.
- **AI is optional.** Without it drafts come from templates. With it a draft is used only if
  it adds no number, link or claim the evidence does not contain.
- **Clients share one API.** The native applications share models, network, offline reading and
  words in Kotlin Multiplatform. Their tests run on answers recorded from the real API, and a
  backend test fails when those no longer match.

**Decisions.** A modular monolith instead of services: one team, one server. Hermes was not
added; the queue and the agents need no second runtime. The database runs in its own
container so that Prospectra never touches the server's existing PostgreSQL.
