# Changelog

## Unreleased

- Match reserved AI cost with the Kilatin bill on the Usage page. Reserved cost no longer uses the limit forever.
- Real AI evaluation on the server with `ops/eval.sh`. It now counts toward the workspace limits; before, it used a separate budget.

## 1.1.0 · 22 December 2026

First batch of the Master Audit 2027–2036. Status of all 250 recommendations: [docs/TRACEABILITY.md](docs/TRACEABILITY.md).

### New
- **New identity.** The Continuum D logo, a custom wordmark and a calmer interface.
- **Simple and Advanced views.**
- **Search everywhere** with Ctrl or Cmd+K.
- **Attach PDF, Word, Excel and PowerPoint.** They are read on your device.
- **Save results as Word, PDF, PowerPoint or Excel.**
- **Two new staff:** Document Writer and Developer.
- **Two-step verification**, a list of signed-in devices and security activity.
- **Delete** a task, set automatic deletion, or erase the workspace. Edit memory and undo its deletion.
- **AI routing:** a second model for hard tasks, one backup attempt, a daily limit and the highest cost shown before sending.
- **Check before you use this** lists links, prices and contacts that were not in your request.
- **Activity log** that reveals changed entries, data saver, problem reports, and public privacy, terms, changes and status pages.

### Fixed
- The workspace no longer shows a hard-coded name.
- The home page no longer jumps while it loads.

### Known limits
- Two-step verification stops the 1.0 Android app. Update it to 1.1 first.
- No real Kilatin model has answered yet. Quality and routing were tested with simulated replies.
- PDF export does not support Arabic, Hebrew, Thai or Indic scripts. Scanned PDFs cannot be read.
- The privacy and terms pages need legal review.
- Not tested on physical phones, Safari or screen readers. Hermes still cannot start work.

## 1.0.0 · 22 December 2026

First stable release. The full list of 30 feedback items and their status is in [docs/MASUKAN-30.md](docs/MASUKAN-30.md).

### New
- **QA Tester** joins IT Support, Customer Service and Marketing in the Office. It designs test cases; it does not run them.
- **Business profile** that every staff member reads.
- **Continue with staff**, **Helpful / Not helpful** ratings and **Copy text** on answers. Helpful answers become archive examples.
- **Notifications** when a staff answer is ready.
- **Search** in Tasks, **System status** and **Download all data** in Settings.
- **Staff picker** in the Android app.
- **Release gate**: `npm run release:check` runs every automated check, including an agent that walks through the app as a customer on phone and desktop, and prints GO or NO-GO. GitHub Actions runs it on every pull request.

- **47 improvements from 100 simulated customers** on phones, foldables, tablets, laptops and desktops. Highlights: Send to WhatsApp, checklists you can tick, print or save as PDF, copy tables to Excel, favourites and filters, results beside the task list on wide screens, larger text, keyboard shortcuts, dictation for staff requests, a first-steps guide and common questions. See [docs/MASUKAN-100.md](docs/MASUKAN-100.md).
- **MCP server** (`customers/mcp.ts`) that lets Claude or another MCP client send those customers to a test workspace.
- The app opens in Indonesian when the device uses Indonesian and no language was chosen before.

### Fixed
- AI budget reservations now count the staff brief and business profile. Before, staff requests could reserve less than their worst case.
- Settings loaded over a slow connection no longer overwrite what you are typing.
- A deploy succeeds only when the site, database and restarted worker all answer. Otherwise it returns to the previous release.

### Known limits
- The 100 customers are simulated in Chromium. Safari on iPhone and iPad and real foldables were not tested.
- Checklist ticks are saved per device.
- Staff answers were tested with simulated AI replies. Check the first real Kilatin answers and their cost on your own server.
- The Android APK is signed with a debug key: it installs directly but cannot go to Google Play. A later switch to a release key requires reinstalling the app.
- Native Android notifications need the owner's Firebase project. Web Push needs VAPID keys. Neither was tested on a physical device.
- One owner per server. iPhone, iPad and Apple Watch apps were not built or tested.
