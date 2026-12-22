# Developer guide

Needs Node.js 24, PostgreSQL, and FFmpeg with flite for video. Read `AGENTS.md` first: this Next.js version differs from older ones.

```sh
npm ci
createdb devanira_dev
export PGDATABASE=devanira_dev DEVANIRA_LOCAL=1
npm run dev                 # web
npx tsx lib/worker.ts       # worker, as a user other than root
```

| Path | Contents |
|---|---|
| `app/` | Interface. `page.tsx` is the shell; new parts get their own file |
| `app/api/v1/[...path]/route.ts` | The whole API |
| `lib/` | Queue, worker, gateway, budget, sign-in, privacy, documents |
| `design/`, `scripts/` | Tokens, logo and generators |
| `evals/`, `tests/`, `customers/` | Checks |
| `mobile/`, `watch/`, `android-capture/` | Clients |
| `ops/` | Install, deploy, backup, key reset |

- After changing an endpoint, run `npm run contract`. It updates OpenAPI and the Flutter routes.
- After changing tokens or the logo, run `npm run brand` and the icon scripts.
- Database changes must be additive, so the previous release can still run.
- Never add a model call outside `lib/gateway.ts`; it holds the budget.
- `com.letsngoffice.devanira` stays as the app ID. Changing it would make a separate app that cannot update the installed one.
- `image-size` is overridden to a patched version for `pptxgenjs`. Keep it until upstream updates.
- Before a release, `npm run release:check` must print GO.
