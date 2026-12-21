# Architecture and trust boundaries

A private, single-owner installation starts with a Next.js App Router shell and TypeScript API. No existing code was accessible to preserve or migrate. PostgreSQL holds the queue, leases, per-owner task events, consented memory, task inputs, agent definitions, audit records, immutable exports and cost ledger. Its transactional row locks avoid an additional queue dependency. The worker runs separately as an unprivileged process. Worker instances serialize claims with an advisory transaction lock. Keep one worker until the real VPS is measured.

## Execution

1. Validate bounded text and request IDs. Duplicate keys must match the entire request. Prompt and workspace content are data. No tool runs a prompt as code.
2. The local dispatcher matches a small set of document and media intents or honors an explicit tool. Unknown and Expert requests go to the metered Kilatin gateway when the owner has opened it (see COST-REPORT.md). Otherwise they enter a visible blocked state. Economy never leaves the host. No autonomous Hermes work is enabled.
3. The worker checks task state and lease before each milestone. Only relevant personal and same-project snippets appear in highlights and checklists. User-created tools cannot read memory when invoked as scheduled jobs (see limitations). No embedding or training job runs.
4. Local tools produce Markdown, simple CSV, HTML, SVG and PNG, or a 720p English film from local text slides, Flite narration, SRT, and storyboard. FFmpeg receives fixed argv in an isolated temporary directory. FFprobe checks duration, dimensions and audio. Review rights and caption timing manually before distribution.
5. The same transaction commits files and completion. Lease expiry replays deterministic work from its inputs. Pause and cancellation invalidate the current lease. Interrupted encodes are signaled. Remote side effects remain disabled. Events contain milestone categories only.

## Agent versions and schedules

Each profile can invoke one fixed local transformation with no memory and a zero budget. Saving a revision exercises the test input and the proposed instructions. The API requires both renders to produce the same set of nonempty filenames. The server serializes revisions per family. A revision receives a separate ID and requires explicit activation against that version. A one-time schedule stores the approved ID and version. The worker locks the matching schedule and approved profile while creating its task. Deleting a profile revokes its pending schedules. Already dispatched tasks need separate cancellation.

## Routines and daily brief

A schedule runs either an approved agent version or the built-in brief routine. It repeats once, daily, on weekdays or weekly. The worker locks the schedule row, creates one task and moves the next run in the same transaction. The next time keeps the local wall-clock time of the schedule's IANA zone, so DST changes do not shift it. Missed occurrences are skipped. The brief reads only the owner's tasks, schedules, personal memory and ledger. It escapes owner text for Markdown, has no network path and uses no budget. Deleting a schedule stops future runs.

## Clients

Web uses local text drafts and a versioned service worker that excludes API responses. The native Flutter app uses the same task identifiers and bearer API, encrypted storage, adaptive panes, and polling. Native apps must connect to a trusted deployment over HTTPS. Capture is a separate SDK-only Android utility without networking. watchOS source models draft handoff and status over WatchConnectivity. It still needs an Xcode companion target and paired phone bridge. OpenAPI is generated from schemas plus operation declarations. The Flutter client uses generated route constants and hand-written transport.

## Boundaries still open

Hermes discovery, status and stop methods target an isolated loopback server. Dispatch requires verified metering and is deliberately unavailable. No generalized code execution, browsing, autonomous research, cross-device notifications, public tenants, payment processor, or production release. A user must connect existing Letsngoffice authentication, verify infrastructure and complete the release gates before external use.
