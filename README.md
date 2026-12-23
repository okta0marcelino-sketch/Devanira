# Prospectra

Prospectra finds companies a business could serve, shows the evidence, writes a
draft, and sends it only after rules and a person allow it. Lestari Informatika
Indonesia is the first workspace; any business can have its own.

| Folder | What it is |
| --- | --- |
| `backend/` | API, agents, policy engine and workers: FastAPI, SQLAlchemy, Celery, PostgreSQL, Redis |
| `web/` | Responsive web application and PWA: Next.js, TypeScript, Tailwind |
| `native/` | Shared Kotlin code, Android (phones, tablets, foldables), Wear OS, and SwiftUI sources for iPhone, iPad and Apple Watch |
| `ops/` | Install, update with rollback, backup, restore, removal |
| `docs/` | Requirements, design and operation. Server guides are in Indonesian |

**Real email is off.** A new installation can only use the sandbox, which reaches
nobody. [docs/COMPLIANCE.md](docs/COMPLIANCE.md) lists what must be true first.

[docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) says what is done, how it was tested,
and what is not done.

## Run it on a developer machine

PostgreSQL 16 and Redis must be available.

```sh
cd backend && uv sync && uv run pytest          # tests make their own database
cd ../web && npm ci && npm test && API_URL=http://127.0.0.1:8100 npm run build
bash tests/stack.sh                              # whole product on 127.0.0.1:3100
npm run e2e                                      # in a second terminal
cd ../native && ./gradlew test lintDebug         # needs the Android SDK
```

`TEST_PGHOST` and `TEST_PGUSER` choose another PostgreSQL for the tests.

## Install on a server

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). It also explains how to remove the
earlier Devanira application.
