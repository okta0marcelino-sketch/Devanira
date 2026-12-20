# Devanira

Private evaluation workspace for bounded local tasks. Start with the [deployment guide](docs/DEPLOYMENT.md), [test report](docs/TEST-REPORT.md), [security boundaries](docs/SECURITY.md) and [cost guard](docs/COST-REPORT.md). The public beta and paid model gateway are disabled.

The Next.js app and worker require Node.js 24, npm and PostgreSQL. Video requires FFmpeg with libflite, libx264, AAC and ffprobe. After setup choose **Plan a checklist**, edit the items and submit. Open the completed task to download the file.

- [Requirements and implementation status](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Interaction design](docs/UX-SPEC.md)
- [API](docs/API-SPEC.md)
- [Host and repository audit](docs/AUDIT.md)

The mobile directory contains the Flutter client. The watch directory contains SwiftUI companion source. Android Capture is a separate offline, SDK-only checklist app built with scripts/build-capture.sh.
