# Live AI evaluation · 22 December 2026

The owner ran `ops/eval.sh jalankan` on the production server at release d496d7b. Source: the owner's screenshot of the console.

- Model: `deepseek/deepseek-v4-flash`. No model for hard tasks or backup was set.
- **8 of 8 cases passed the automatic rules**, in one run: late order, unknown shipping cost, soft selling, invoice, code fix, injected instruction, unknown fact, and safe IT steps.
- US$0.0503 was reserved for eight calls. All eight stayed on hold, so the real charge is not known from this run.
- The archive was on, so excerpts may have been part of the requests.

The rules catch known mistakes. Nobody has yet judged the text of these answers, and one run does not show how often the model would fail.

# Results for 1.1.0 · 22 December 2026

Measured on the Linux build machine with Chromium, not on the production server. AI replies were simulated; no Kilatin model was called and no money was spent.

| Check | Result | Time |
|---|---|---|
| Lint and types | GO | 8 s |
| Server scripts | GO | 0 s |
| API contract up to date | GO | 0 s |
| Unit and integration tests | GO | 6 s |
| Production build | GO | 12 s |
| App and worker start healthy | GO | 2 s |
| Browser flow and accessibility | GO | 25 s |
| HTTP API | GO | 4 s |
| Customer test agent | GO | 34 s |
| 100 simulated customers through MCP | GO | 22 s |
| Flutter analyze | GO | 5 s |
| Flutter tests | GO | 6 s |
| AI answer rules, offline | GO | 1 s |
| Load on this machine | GO | 2 s |
| Backup and restore drill | GO | 1 s |

**First runs failed and were fixed:** PDF export worked in tests but not in the production build, page titles were doubled, small text on the recap card had too little contrast, and the generated Flutter routes lacked sign-in. The generator now stops when a route is missing.

**Upgrade:** a database created by 1.0.0 kept its tasks after the upgrade, and 1.0.0 code still ran on the upgraded database.

**Speed** (390 px, 1.6 Mbps, 150 ms delay, processor slowed 4 times, one laboratory run after another): LCP 2.3 s, CLS below 0.001 (0.24 before the fix), 256 KB transferred. INP and field data were not measured.

**Load:**

- Workspace: 600 requests, 30 at once, 473/s, p50 62 ms, p95 93 ms, failed 0
- Search: 300 requests, 20 at once, 713/s, p50 28 ms, p95 36 ms, failed 0
- New tasks: 80 requests, 20 at once, 361/s, p50 50 ms, p95 79 ms, failed 0
- PASS every accepted task finished

**Rate limit:** 260 rapid writes gave 240 normal replies and 20 replies with 429.

**Not executed:** physical devices, Safari, Firefox, screen readers, real AI answers, push delivery, endurance and spike tests, penetration test, staging and production deployment. GitHub Actions is blocked by the account's billing state.

Screenshots: [home](evidence/home-before-after.webp), [office](evidence/office-before-after.webp), [settings](evidence/settings-before-after.webp), [sign-in](evidence/lock-before-after.webp), [search](evidence/search.webp). Top is 1.0.0, bottom is 1.1.0.

# Evaluation results · 20–21 Dec 2026

These are observations on the Linux build host. They are not release certification or measurements of the Contabo VPS. Exact commands for reproduction are in [deployment](DEPLOYMENT.md).

## Discovery · f3d762a

Inspected workspace, Git remotes, supplied PDF and visual board, host limits, installed binaries, public Hermes source and Kilatin catalogs. The original upstream code, VPS, domain, app secrets, existing sign-in and deployed services were inaccessible. See AUDIT.md and COST-REPORT.md.

## Backend · 9cf3c70 and fc79a33

- Node 24.22.3 with PostgreSQL 19.0 evaluation binaries on a private socket. The local embedded PostgreSQL distribution is a prerelease. Use a supported production server after a staging migration test.
- TEST_DATABASE=isolated PGDATABASE=checks npm test ran 10 tests. All passed. The tests cover authentication and cookie tampering, concurrent request replay, pause and cancellation, expired lease recovery, project memory, cost holds and exhaustion, injection defenses, poster dimensions, film validation token contrast and a mocked Hermes control API. The mock asserted the exact loopback paths, redirect prohibition, missing-key rejection and closed paid dispatch. No real Hermes request occurred.
- Synthetic charge was 250,000 micro-USD. Twenty holds exhausted the 5,000,000 cap. Replaying a call never granted another dispatch. Concurrent attempts included explicit task and month failures. A receipt above its reservation left the hold intact. A rollover case retained open holds, counted settlement and rejected a raised retry cap. This is ledger evidence only. No paid provider or exchange rate was tested.
- The restart test expires a lease and reclaims it from PostgreSQL. It does not simulate a VPS crash during a provider response. Template-copy verification matched 10 tasks, 64 events, 6 files, file checksums and aggregate held balances across **two separate synthetic test owners**. No off-host restore drill occurred.
- npm run test:http exercised the built local API. Origin/JSON enforcement, upload size, schema, duplicate ID rejection, SSE sequence and replay, authenticated download route, forbidden shell tool, dry run, version approval, one-time scheduling and removal passed. API transport used the private local evaluation mode. Browser sign-in and TLS deployment require staging review.

## Web · df8aded and fc79a33

npm run build produced the Next.js 16.5.3 app, manifest and dynamic API route. ESLint and tsc --noEmit returned no diagnostics. The first development browser test found a script policy problem. The development-only setting was corrected. The production Chromium test exercised draft persistence, task creation, completed file download, revision, localization, RTL and dark appearance. A subsequent run with several completed tasks exposed an ambiguous test selector. The selector now targets only the detail pane.

The viewport sweep captures 320, 390, 768, 1024 and 1440 CSS pixels in light and dark. All ten home PNG files matched the previous run byte for byte with (cd reports && sha256sum -c ../tests/visual/home.sha256). This comparison depends on identical Chromium, fonts and viewport settings. A visual review found the original 200% text navigation too crowded. The narrow container rule moves it into document flow. WCAG text ratios were checked for the token pairs in tests/core.test.ts. Automated axe checks returned zero violations for the narrow home view in both themes. These checks do not establish WCAG compliance. A separate Chromium run exercised keyboard focus, Escape dismissal, offline reload, draft recovery, reconnect and scaled RTL layout. Full manual keyboard review, real VoiceOver and TalkBack, device-level large text, handwriting/voice, gesture navigation, actual folds, watch sizes, Safari, Firefox and assistive technology checks remain.

Production API samples returned downloadable Markdown, HTML, SVG, PNG, MP4, SRT and storyboard. FFprobe reported H.264 1280 × 720, AAC audio and 8.669 seconds. Three caption ranges ended at 8.605 seconds. The poster is 1080 × 1350. Local template output uses example copy, geometric shapes, installed fonts and an English Flite voice. No external media was purchased. Human review of caption alignment, voice quality and distribution rights remains.

## Remaining release gates

No live provider inference, real model tool calling, billing or device publication was performed. CI is manual. No repository-based sandbox checkout or execution of user-generated code occurs. A downloadable HTML template is not a tested software engineering agent. Browser task creation and local templates are the supported starting point.

## Android and Flutter

The local tools are Flutter 3.50.3 stable, Dart 3.14.3, Android platform/build tools 36 and OpenJDK 21. Flutter project generation produced Android, iOS, macOS, Linux and Windows runners. The initial widget suite passed two tests covering HTTPS origin validation, UUID variation and a draft retained at 320, 390, 768, 1024, 1440 and back to 390 logical pixels. The first analyzer run flagged four SDK deprecation notices, leading to a migration to material_ui. The repeat analysis reported no issues and both tests passed again. Width changes do not simulate a hardware hinge.

The standalone Capture and Lite apps compiled with Android build tools and Eclipse's Java compiler. Lite was rebuilt with javac 21 and Java 8 compatibility after adding credential clearing when the hostname changes. Both APKs verified with apksigner, and aapt2 identified the launcher, minimum API 26 and target API 36. Warnings concern deprecated inset and system-bar calls. No physical handset or emulator was attached. No device behavior is certified.

python3 tests/apple.py parsed the iOS metadata and storyboards, checked the Keychain declarations for debug, profile and release, and verified dimensions and opacity of 19 icon slots. On Linux, xcodebuild was absent and the Flutter tool rejected the simulator option. The iOS bundle, entitlement configuration, signing, watch complication, paired bridge and Apple distribution remain unverified. Xcode and a macOS runner are required even to validate the iOS simulator bundle. No workflow was dispatched.

## Additional regression checks

- **8621568 and 58c8adc** changed the ledger and automated tests. Run TEST_DATABASE=isolated PGDATABASE=checks npm test with a private database. The mocked Hermes assertions do not check a running gateway.
- **8b25e39 and edc988f** changed agent storage, API, scheduler and workspace. npm run contract regenerated docs/openapi.json. The production HTTP test passed for rejected invalid input, explicit activation of each revision, a pinned original schedule, two concurrent revisions returning versions 3 and 4 after deletion of version 2, and a client task reusing the public schedule ID. The worker executed the approved instructions independently.
- **ffbed4f, 4f23dd3 and 765d9a0** changed Apple configuration, Lite and Flutter. The Flutter analyzer completed without diagnostics. From mobile/, flutter test --no-pub passed all four tests. Additional cases checked key clearing after a change of server and simulated hinges in an 840 × 900 viewport. The latter checked the title and navigation bar against vertical and horizontal 20-pixel occlusions and retained a visible draft. Neither physical foldables nor future Apple hardware were validated.
- The host initially ran out of disk while extracting Android NDK 28.2.13676358. The SDK manager completed the install on a temporary volume before another arm64 build. Reproducible build command from mobile/ is flutter build apk --debug --target-platform android-arm64 --no-pub after flutter pub get.
- The next Android runs exposed two missing JNI prerequisites in sequence. The first required Android platform 35 alongside the target platform 36. The next compiled Flutter assets but required CMake 3.22.1 for the arm64 native library. Both prerequisites were added to the manual CI workflow. Flutter also warned that the current share_plus plugin still applies the Kotlin Gradle Plugin. Recheck built-in Kotlin compatibility before upgrading Flutter.
- **Android result, 21 Dec**. Native symbol processing exhausted the small disk after the SDK fixes. Moving the generated build directory to a larger temporary volume let the incremental build finish. The local Flutter APK at mobile/build/app/outputs/flutter-apk/app-debug.apk matches the downloadable Devanira-Flutter-arm64.apk. apksigner verify --verbose passed with APK Signature Scheme v2. unzip -tq passed. aapt2 identified com.letsngoffice.devanira.MainActivity, version 0.1.0, minimum API 24, target 36, disabled cleartext traffic and disabled backup. Only arm64-v8a contains the Flutter engine. Additional JNI libraries do not make this build compatible with x86 or 32-bit Android. The APK is debuggable. Use only an isolated test workspace. No emulator, handset, release signing or distribution check was performed.
- **Repository handoff**. GitHub returned 404 for the original destination and rejected the first push. The new destination is [okta0marcelino-sketch/Devanira](https://github.com/okta0marcelino-sketch/Devanira). The source ZIP and complete Git bundle are local deliverables. The bundle was verified, cloned into a clean directory and checked with git fsck. See README.md for import commands.

## Routines and daily brief · 21 Dec

npm test passed 12 tests on PostgreSQL 16 with Node 22. New cases cover a daily routine claimed by two concurrent workers (one task), skipped missed occurrences, a DST change in America/New_York, weekday skipping in Asia/Jakarta, brief content in English and Indonesian, Markdown escaping, owner isolation and an empty ledger. npm run test:http passed, including rejected schedules naming both a routine and an agent, an unknown zone and an unknown repeat value. npm run e2e passed with zero axe violations. The visual baseline in tests/visual/home.sha256 was regenerated from a fresh database because the home view now has a Today panel. The Flutter, watch and Android Lite clients do not yet create recurring routines.

## Kilatin gateway · 21 Dec

npm test passed 13 tests. The gateway case uses a mocked fetch and synthetic prices. It checks that the gateway stays closed with no switch, with no key and with an expired price, that a reservation exists before the request leaves, that the request has no tools or streaming and refuses redirects, and that the answer is stored as answer.md. It also checks that the default policy keeps the full hold, that opted-in settlement charges 22 micro-USD for 40 input and 8 output tokens, and that a substituted model or HTTP 503 keeps the hold. An HTTP failure is not retried. A manual retry makes a new reservation. A re-claim after a simulated crash is blocked without a second request. A task cap below the worst case blocks before any request. Without a key, GET /v1/models and POST /v1/chat/completions on api.kilatin.store returned 401 with an OpenAI-style error. No request with a key and no paid request was made.

## Phone notifications · 21 Dec

npm test passed 14 tests. The push case rejects plain HTTP, metadata IP, look-alike host, custom port and userinfo endpoints. With no VAPID keys it sends nothing. A completed Indonesian brief sent one aes128gcm request per device with VAPID authorization and a 12-hour TTL. The test decrypted the body with the device key. It contained only the title, "1 perlu ditinjau" and the task ID, and no task text. A 410 response removed that device. A network failure left the brief completed. npm run test:http passed device registration, rejection of an unknown push host, label-only listing and deletion. In Chromium the settings flow registered a simulated subscription. The worker then sent to the real fcm.googleapis.com, which answered that the token does not exist, and the device was removed. A real browser subscription was not possible because this sandbox blocks android.clients.google.com. Delivery to a physical Android phone or iPhone is unverified. The visual home baseline still matched.

## Native push and weekly recap · 21 Dec

npm test passed 16 tests. The native push case generated an RSA service account, verified the RS256 JWT signature and claims sent to the token endpoint, used one OAuth exchange for six sends, checked the HTTP v1 URL, bearer token, counts-only notification, collapse keys and APNs category, skipped devices without credentials and removed an UNREGISTERED token. The recap case rendered a 1080 × 1920 PNG and checked rank, a three-day streak in the owner's zone, focus counts, the privacy receipt and the absence of task text, then showed that a missed yesterday resets the streak. npm run test:http and npm run e2e passed with zero axe violations. The home baseline was regenerated because the Today panel now has the recap entry. In Chromium, My week produced the card and a Share button.

Flutter 3.50.3 was installed in this session. flutter analyze reported no issues. flutter test passed six tests, including the device registration contract, iPad detection, notification task routing and the Indonesian recap and notification settings UI. The two deprecated firebase_messaging token calls are suppressed with an explanation. No APK or iOS build was produced here because there is no Android SDK, Xcode or Firebase project. python3 tests/apple.py passed after the entitlement and background mode changes. The watchOS notification scene was not compiled. No physical phone, tablet or watch received a notification.

## Office staff and inline results · 21 Dec

npm test passed 18 tests. The office case checks:
- the source must be owned, completed and paired with a staff role, and an unknown role is rejected;
- staff tasks block when AI is off;
- the marketing brief demands soft selling and forbids invented prices;
- the source task's prompt and text results reach the model as an attachment, and another owner's text never does;
- marketing writes promosi.md, while IT and CS write answer.md with their own briefs.

npm run e2e passed with zero axe violations after its checklist assertion moved from raw text to rendered checkboxes. npm run test:http passed. The home baseline was regenerated because the navigation now includes Office. Screenshots confirmed the rendered checklist, the CSV table, the sandboxed website preview, the Office page and a promotion task blocked while AI is off.

## Archive import · 21 Dec

npm test passed 20 tests:
- **Parsing**: sample exports from ChatGPT (mapping tree with a system message and an empty node), Claude (`chat_messages` with content blocks), Gemini Takeout (HTML response), a `conversations` wrapper and plain `prompt` and `response` pairs all parsed. Unrelated entries were ignored, and text was capped at 6,000 characters.
- **Storage**: re-importing the same items skipped duplicates, and invalid sources and empty batches were rejected.
- **Use by AI**: nothing was attached while "use for AI" was off. Once on, only the owner's matching excerpt was attached, not another owner's archive. The recap counted one shared excerpt. A request with no matching words attached nothing, and clearing the archive stopped attachments.

In Chromium, a ChatGPT-style conversations.json was imported through Settings (2 new items) and the consent switch was turned on. Flutter analyze reported no issues and 7 Flutter tests passed, including readable checklist and CSV previews. Real exports from the three services were not tested. Formats can change.

## Release 1.0.0 gate · 22 Dec

`npm run release:check` returned GO on all 12 checks in about 80 seconds: lint and types, server scripts, API contract, 21 unit and integration tests, production build, healthy start, browser flow with axe, HTTP API, the customer test agent, 100 simulated customers, Flutter analyze and 8 Flutter tests.

The customer test agent (`tests/agent.ts`) runs 12 journeys, then opens 11 pages in four combinations of device, theme and language, checking for script errors, sideways scrolling and WCAG A/AA violations. Its first run found that a slow settings response overwrote text being typed.

The 100 simulated customers (`customers/people.ts`) each check one expectation through the MCP server. On the first visit 53 were satisfied. After 47 changes all 100 were. Along the way they exposed two more bugs: Next.js replaced the tab title after loading, and the "Task not found" explanation disappeared when the workspace finished loading. An unmet expectation gets one second visit, which separates a real problem from a busy test machine.

GitHub Actions did not run: GitHub reported that the account is locked because of a billing issue. The workflow file itself is therefore untested. All results come from the local gate.
