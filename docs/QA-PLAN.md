# QA plan

`npm run release:check` runs everything below on throwaway databases and prints GO or NO-GO. If the app cannot start, the remaining checks are reported as NOT EXECUTED.

| Check | What it proves |
|---|---|
| Lint and types, scripts, API contract | Code and contract agree |
| `npm test` | Budget, queue, leases, sign-in, erasing, log chain, routing, exports, isolation between owners |
| `npm run e2e` | Main flow, offline, keyboard, 200% text, right-to-left, axe |
| `npm run test:http` | Origin, size, schema, replay and download rules |
| `npm run test:agent` | Customer journeys and every page on four screens in two languages and themes |
| `npm run customers` | 100 scripted customers. They are simulations, not people |
| `flutter analyze`, `flutter test` | Mobile client logic and layouts |
| `npm run eval` | The rules that judge AI answers, against written fixtures |
| `npm run test:load` | Short load on the build machine |
| `scripts/restore-drill.sh` | A backup restores and its log is intact |

## Changing an AI model

On the server, `bash ops/eval.sh` shows the models and the highest expected cost without sending anything, and `bash ops/eval.sh jalankan` asks for real. The worker must be running. Each of the eight cases is a normal task of the owner: it counts toward the task, day and month limits, and its answer stays under Tasks. The run stops at the first technical failure. Compare with the last run before switching. Read the answers yourself: the rules catch known mistakes only.

## Not covered

Safari and Firefox, physical phones, tablets and watches, screen readers, real AI answers, push delivery, long endurance tests, the production server, and an independent penetration test.
