# Database

PostgreSQL. `lib/db.ts` applies additive changes at start. 1.0.0 can still run against a 1.1.0 database, which was tested by going back and forth.

| Table | Holds | Notes |
|---|---|---|
| `tasks` | Request, attachment, state, lease, role, rating, `review`, `erased` | Unique per owner and request ID |
| `events` | State changes shown live | Removed with the task |
| `files` | Results as bytes | Removed with the task |
| `records` | Projects, memory, agents, schedules, settings, devices, feedback | JSON per collection |
| `profile_versions` | Agent version counters | |
| `archive` | Imported chats with a full-text index | Unique by content hash |
| `ledger` | Reserved and actual AI cost in micro-dollars | Kept after erasing, without content |
| `sessions` | HMAC of each session token, device name, last use, expiry | The token is never stored |
| `audit` | Actions without content | Append-only; each entry is hashed with the one before it |
| `runtime` | Gateway settings and health, model rest, two-step secret | Two-step secret is encrypted; the Kilatin key is not |

New in 1.1.0: `sessions`, `tasks.erased`, `tasks.review`, `audit.seq`, `audit.link`, `audit.hash`, and the triggers that chain and protect the log. Entries from before the upgrade stay readable but are outside the chain.

The chain reveals edits by someone who does not rebuild it. A database superuser could rewrite it completely, so copy the latest hash off the server if that matters to you.
