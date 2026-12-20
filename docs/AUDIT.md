# Discovery · 20 Dec 2026

- No project checkout, AGENTS file, existing database configuration or app secrets in the supplied workspace. Direct clone of https://github.com/pololo11/devanira.git returned Repository not found. GitHub connector returned 404 too. Private visibility and absence are indistinguishable here. Repository searches for Letsngoffice and Devanira under the supplied owner found no matching accessible project. A separate branch preserves any upstream work.
- HTTPS to letsngoffice.com returned proxy CONNECT 403. No Contabo access was supplied. The PRD records 11 GiB RAM and 4 GiB swap on the VPS. No measurements of its CPU, disk, GPU, utilization, running services, authentication, backups or database were possible. This Linux build machine has a 2 CPU quota, 8 GiB memory limit, no active swap and about 7.4 GiB free initially. Neither Flutter nor Hermes nor Xcode was initially available.
- https://raw.githubusercontent.com/NousResearch/hermes-agent/main/gateway/platforms/api_server.py advertises GET /v1/capabilities, POST /v1/runs, GET /v1/runs/{run_id}/events and POST /v1/runs/{run_id}/stop. Verify the installed release before use. No model runtime was forked.
- https://kilatin.store/, /docs and /v1/models returned the same 3078-byte HTML shell. No credentials or spend authorized for verification. No rates assumed.

## Operator checks on the real host

Run git status -sb, git rev-parse HEAD, git branch -av, lsblk, df -h, lscpu, free -h, swapon --show, command -v nvidia-smi, systemctl list-units --type=service --state=running, ss -lnt, docker ps --format '{{.Names}} {{.Image}}', hermes --version, hermes gateway --help. Keep internal service details private. Inspect existing migrations, auth middleware, tenant ownership, session and backup restore tests before integrating. Confirm GET /v1/capabilities on an isolated staging instance with server credentials. Check the gateway procedure in COST-REPORT.md before enabling any paid action.
