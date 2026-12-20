# Evaluation results · 20 Dec 2026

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
