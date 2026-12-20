# Mobile evaluation builds

## Android

The two SDK-only test applications have distinct package names. Both use locally generated debug certificates and Android API 26 or newer. A future build with another debug certificate may need a separate test device or uninstall. Uninstalling erases drafts. Export your work first.

- **Devanira Capture** is offline. Type a comma-separated list or share plain text from another app. Inspect the generated checklist and tap the save button to choose a Markdown destination. No Internet permission. The Android sandbox holds the draft. Backups are disabled.
- **Devanira Lite** is the lightweight client. The local checklist action works without a server. For online tasks supply the exact origin of your trusted HTTPS deployment, with no trailing slash, and an evaluation owner key. Never enter a Kilatin API key. The owner credential lives in memory for the activity. The app requests Internet permission, disables cleartext traffic and redirects, and uses Android's system TLS validation. Enter a task or select a checklist, tap Start task, then refresh and open the result. Android's file picker chooses the save location. Keep private drafts off shared devices. Clear the text and leave the app to clear the on-device draft. No continuous background service runs.

From the repository root set ANDROID_HOME, include a complete JDK 21 on PATH, and install platform and build tools 36. Use bash scripts/build-capture.sh or bash scripts/build-capture.sh connected. The scripts create evaluation APKs in reports/. No release keystore is included. Use the platform apksigner verify --verbose command before sideloading on an authorized test handset.

## Flutter and iOS

The mobile/ application shares the server API across phone, tablet and desktop runners. A private server with valid TLS and the web worker must be running for connected operations. No deployed server is bundled. Start on Settings, enter the trusted origin and owner key and select Connect. The platform plugin handles credentials and drafts. Polling retrieves task state. The share sheet can save individual completed files. Changes of device size reuse the draft controller. Avoid switching between workspaces on a shared phone with a draft in progress.

For an unsigned simulator build and device signing prerequisites see [deployment](DEPLOYMENT.md). The checked-in workflow is manual. No workflow run, App Store submission, Play publication or device certification is implied by the sources.

## Device gates

Test startup and upgrade, revocation, relaunch after a process kill, draft retention, reconnect during submission, repeated request recovery, actual attachments and the share sheet. Verify rotation and split screen with a keyboard, 200% text, a full accessibility traversal, system appearance changes and safe-area gestures. Check unfolded navigation on a real hinge before claiming foldable support. Simulate interrupted transfers and missing storage permission. Inspect a delivered file outside the app. Do not sign for distribution until these checks and the server release review pass.
