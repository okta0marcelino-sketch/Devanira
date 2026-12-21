# Private setup and rollback

No live migration, deployment, customer communication, production credential change or publication is authorized by this guide. Use a new database. Do not point this implementation at an existing workspace until the owner and schema migration have been reviewed.

## Run locally

Install Node.js 24, npm, PostgreSQL with matching client tools, Chromium and FFmpeg with ffprobe, AAC, libx264 and Flite. Install DejaVu Serif and Sans. Use a non-root account with permission to create its own databases. From the repository root, use Bash and a local PostgreSQL Unix socket. Set PGHOST for your installation. Authentication should use peer credentials or a private password file.

```bash
npm ci
export PGHOST=/var/run/postgresql
createdb devanira
createdb devanira_test
export PGDATABASE=devanira
export DEVANIRA_LOCAL=1
PGDATABASE=devanira_test TEST_DATABASE=isolated npm test
npm run lint
npm run build
npm run worker &
npm start -- -H 127.0.0.1 -p 3111
```

Open http://127.0.0.1:3111 on this machine only. Keep the worker running. The API and worker both run the additive initialization guarded by a transaction lock. Only run HTTP and browser tests against a **disposable** database. These tests create tasks and files.

```bash
export BASE_URL=http://127.0.0.1:3111
export CHROMIUM=/usr/bin/chromium
npm run e2e
npm run test:http
node --import tsx tests/access.ts
(cd reports && sha256sum -c ../tests/visual/home.sha256)
python3 tests/apple.py
```

On a remote installation remove DEVANIRA_LOCAL, define APP_ORIGIN as the exact HTTPS origin, provision OWNER_KEY from at least 32 random bytes in a secret store and protect the reverse proxy against spoofed Host and forwarded headers. Bind Next to loopback behind TLS. Disable proxy buffering for SSE, allow a 90 second stream idle timeout and enforce login rate limits. Enforce request body limits at both layers. Do not expose dev mode. Keep remote access private until session and permission reviews are complete.

## Enabling AI

The Kilatin gateway is closed by default. Follow the activation checklist in [COST-REPORT.md](COST-REPORT.md#activation-checklist). Its variables are listed in .env.example and belong in the worker environment. Keep KILATIN_API_KEY out of the web process. The worker publishes its non-secret gateway status to PostgreSQL every 30 seconds. The web app shows the gateway as closed when that report is older than two minutes.

## Phone notifications

Daily brief notifications use Web Push from the installed web app. No Firebase project is needed.

1. Run npm run push:keys. Put VAPID_PUBLIC_KEY and VAPID_SUBJECT in both the web and worker environments. Put VAPID_PRIVATE_KEY in the worker environment only. Rotating the keys invalidates every subscription.
2. Allow worker egress on port 443 to the push services in use: fcm.googleapis.com (Chrome and Android), web.push.apple.com (Safari and iPhone), updates.push.services.mozilla.com (Firefox) and *.notify.windows.com (Edge). The worker refuses any other endpoint.
3. On Android, open Devanira in Chrome, install it, then go to Settings › Notifications › Turn on for this device. On iPhone or iPad (iOS 16.4 or later), tap Share › Add to Home Screen, open Devanira from the Home Screen and turn notifications on there.
4. Tap Brief me now on Home to test. Every completed brief, scheduled or manual, notifies each registered device.

## Native push for the Flutter app

The native app uses Firebase Cloud Messaging for Android phones and tablets. FCM relays to APNs for iPhone and iPad. Wear OS watches mirror notifications from the paired Android phone. Apple Watch mirrors them from the paired iPhone when the phone is locked. The SwiftUI source in watch/ adds a long-look view for the BRIEF and RECAP categories.

1. Create a Firebase project and add an Android app (com.letsngoffice.devanira) and an iOS app with the same bundle ID. In Apple Developer, create an APNs authentication key and upload it in the Firebase Cloud Messaging settings.
2. In Google Cloud, create a service account with the Firebase Cloud Messaging API Admin role and a JSON key. In the worker environment set FCM_PROJECT_ID, FCM_CLIENT_EMAIL and FCM_PRIVATE_KEY. Escape newlines in the key as \n. The web process does not need them. Allow worker egress to oauth2.googleapis.com and fcm.googleapis.com.
3. Build the app with the public Firebase client settings. No google-services.json or GoogleService-Info.plist is committed.

```bash
cd mobile
flutter build apk --release \
  --dart-define=FIREBASE_API_KEY=... --dart-define=FIREBASE_PROJECT_ID=... \
  --dart-define=FIREBASE_SENDER_ID=... --dart-define=FIREBASE_ANDROID_APP_ID=... \
  --dart-define=FIREBASE_IOS_APP_ID=...
```

4. In Xcode, enable Push Notifications and Background Modes › Remote notifications for the Runner target, matching the entitlements in ios/Runner. Without these flags the app runs normally and shows that notifications are off.
5. In the app, connect to the workspace, then go to Settings › Turn on notifications. Tap My week or schedule a routine to test.

## Service boundaries

The example systemd unit in ops/ is for review. It assumes a local Postgres Unix socket and a trusted service account. Adjust the verified Node path and filesystem ownership on staging. Put PGHOST, PGDATABASE and PGUSER in worker.env and use peer authentication. No browser signing key, provider token, SSH credential, container socket or ambient network route belongs there. Run a separate unprivileged web identity. Split schema migration from runtime permissions and add database role restrictions before deployment. Run systemd-analyze verify and test a real render in the sandbox. Start with one job. Benchmark CPU, RSS, temp space and swap under representative load before increasing limits.

## Backup, restore test and rollback

Use restricted host ownership and an encrypted, versioned off-host destination. Set BACKUP_DIR and PostgreSQL connection environment variables. Run ops/backup.sh before upgrades. Store the previous immutable release SHA and a copy of configuration references. Test a restore into a **new** isolated database without granting workers external egress.

```bash
createdb devanira_restore_review
pg_restore --exit-on-error --no-owner -d devanira_restore_review "$BACKUP_FILE"
psql -d devanira_restore_review -c 'SELECT state, count(*) FROM tasks GROUP BY state'
psql -d devanira_restore_review -c 'SELECT count(*), sum(octet_length(body)) FROM files'
psql -d devanira_restore_review -c 'SELECT month, sum(coalesce(actual,reserved)) FROM ledger GROUP BY month'
```

Compare to source totals at the backup checkpoint. Verify checksums of sampled files, log in and test replay while scheduling remains disabled. For rollback, stop new submissions and drain or fence workers. Switch to the previous compatible release. For a breaking schema restore to a separate database, account for post-backup work and reconcile all unresolved holds before any cutover. Require explicit owner approval for production changes. Never replay paid operations from a restored snapshot.

## Mobile

Install Flutter 3.50.3, JDK 21, Android platforms 35 and 36, build tools 36.0.0, CMake 3.22.1 and NDK 28.2.13676358. The jni plugin compiles against 35 while the app targets 36. Install all SDK packages first. The project requests disabled automatic SDK downloads. Some Gradle plugins can still invoke sdkmanager. From mobile/ run flutter pub get, flutter analyze, flutter test and flutter build apk --debug. Use adb install on an authorized device. The application needs a trusted HTTPS private workspace and owner key. Clear keys before sharing a device. Android Capture can be built independently from the root with ANDROID_HOME set and bash scripts/build-capture.sh. The temporary debug key is generated per build. This app is offline only and has a different application ID. Run bash scripts/build-capture.sh connected for the separate Lite build with HTTPS workspace access.

Use a compatible macOS runner with Xcode, iOS SDK, simulator and CocoaPods as required by plugins. Check flutter doctor -v and xcodebuild -version. Run flutter build ios --debug --simulator and install the resulting Runner.app on a booted simulator. The manual mobile workflow builds a simulator bundle and a debug Android artifact. Verify its toolchain and billing before running it. It has no publishing step. For a device IPA choose an authorized team, verify the bundle ID, Keychain entitlements and provisioning profile, sign in Xcode and use flutter build ipa on macOS only after approval. Set up a separate watchOS companion target with the SwiftUI files and its own assets and entitlements. Implement and validate the phone bridge before enabling handoff. Never embed an owner key in a distributed build.

Flutter desktop runners need a platform toolchain, secure storage libraries and packaging review. Linux requires GTK and libsecret. Windows needs Visual Studio C++ support. macOS needs Xcode and sandbox entitlements. Verify on actual signed hosts. No store listing or distribution has occurred.

For the supplied arm64 debug build, use an ARM64 phone running Android 7.0 or newer. Confirm the SHA-256 against SHA256SUMS before installing. Use a disposable private test key with a trusted HTTPS origin. Open Settings to connect, then choose the checklist example from Home. For offline use, Devanira-Capture.apk supports a local checklist export on Android 8.0 or newer. The Lite build includes that utility plus a session-only workspace connection. All three are debug packages. Future debug keys may differ. Keep original drafts backed up before replacing an installation. Provision adequate disk for a clean build, including several gigabytes for SDKs, Gradle caches, intermediate native symbols and temporary downloads.
