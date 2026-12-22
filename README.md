# Devanira

Private evaluation workspace for bounded local tasks. Start with the [deployment guide](docs/DEPLOYMENT.md) (step by step in Indonesian: [PANDUAN-DEPLOY.md](docs/PANDUAN-DEPLOY.md), or from a phone with one command: [PANDUAN-HP.md](docs/PANDUAN-HP.md)), [test report](docs/TEST-REPORT.md), [security boundaries](docs/SECURITY.md) and [cost guard](docs/COST-REPORT.md). The public beta and paid model gateway are disabled.

The Next.js app and worker require Node.js 24, npm and PostgreSQL. Video requires FFmpeg with libflite, libx264, AAC and ffprobe. After setup choose **Plan a checklist**, edit the items and submit. Open the completed task to download the file. Under **Automations**, schedule a recurring **Daily brief** so Devanira checks in with you.

- [Requirements and implementation status](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Interaction design](docs/UX-SPEC.md)
- [API](docs/API-SPEC.md)
- [Host and repository audit](docs/AUDIT.md)
- [Comparison with Dots and Muse](docs/COMPETITIVE.md)
- [Fox Trail weekly recap](docs/VIRAL.md)
- [Status of the 250 audit recommendations](docs/TRACEABILITY.md), [backlog](docs/BACKLOG.md) and [roadmap](docs/ROADMAP.md)
- [Business requirements](docs/BRD.md), [functional specification](docs/FSD.md), [database](docs/DATABASE.md), [agent architecture](docs/AGENT-ARCHITECTURE.md)
- [Brand](docs/BRAND-GUIDELINES.md), [QA plan](docs/QA-PLAN.md), [disaster recovery](docs/DISASTER-RECOVERY.md)
- [User guide in Indonesian](docs/PANDUAN-PENGGUNA.md) and [developer guide](docs/DEVELOPER-GUIDE.md)
- [Changelog](CHANGELOG.md) and [30 feedback items](docs/MASUKAN-30.md)
- [100 simulated customers](docs/MASUKAN-100.md)

Before a release, run `npm run release:check`. It must print GO.

The mobile directory contains the Flutter client. The watch directory contains SwiftUI companion source. Android Capture is a separate offline, SDK-only checklist app built with scripts/build-capture.sh.

Android Lite adds private HTTPS task access to the offline checklist utility. See the [mobile setup instructions](docs/DEPLOYMENT.md#mobile). The Flutter client needs a private deployment for task execution.

## Restoring the Git handoff

The Git bundle contains the feature branch and its commit history. From a directory containing Devanira.bundle, use the commands below. The last command requires write access to the specified repository. Check the remote before pushing. Preserve other branches and avoid force pushes.

```sh
git clone --branch feature/devanira Devanira.bundle devanira
cd devanira
git remote set-url origin https://github.com/okta0marcelino-sketch/Devanira.git
git remote -v
git push -u origin feature/devanira
```
