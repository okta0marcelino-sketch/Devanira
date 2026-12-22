#!/usr/bin/env bash
# Release gate. Runs every automated check on throwaway databases and prints
# GO or NO-GO. Needs PostgreSQL (PGHOST), FFmpeg, Chromium (CHROMIUM) and an
# account that may create databases. The worker refuses to run as root: set
# WORKER_USER when running this as root. Usage: npm run release:check
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
: "${PGHOST:?Set PGHOST to a PostgreSQL server for throwaway databases}"
export CHROMIUM=${CHROMIUM:-/usr/bin/chromium}
port=${RELEASE_PORT:-3199}
unit=devanira_release_unit_$$
live=devanira_release_live_$$
logs=$(mktemp -d)
mkdir -p reports
report=reports/release-report.md
rows=()
failed=0
pids=()
cleanup() {
  # Each service leads its own process group, so its children stop with it.
  for p in "${pids[@]}"; do kill -TERM -- "-$p" 2>/dev/null; done
  sleep 1
  dropdb --if-exists --force "$unit" 2>/dev/null
  dropdb --if-exists --force "$live" 2>/dev/null
}
trap cleanup EXIT

check() { # check "Name" command...
  local name=$1 start=$SECONDS log="$logs/${#rows[@]}.log"
  shift
  if "$@" >"$log" 2>&1; then
    rows+=("| $name | GO | $((SECONDS - start)) s |")
    echo "GO     $name"
  else
    failed=1
    rows+=("| $name | **NO-GO** | $((SECONDS - start)) s |")
    echo "NO-GO  $name"
    grep -vE '^\s+at ' "$log" | tail -25 | sed 's/^/         /'
  fi
}
skip() {
  rows+=("| $1 | Skipped: $2 | |")
  echo "SKIP   $1 ($2)"
}
contract() {
  # Regenerating the API contract must not change it.
  cp docs/openapi.json "$logs/openapi.json"
  npm run contract && cmp docs/openapi.json "$logs/openapi.json"
}
scripts_ok() { for f in ops/*.sh scripts/*.sh; do bash -n "$f" || return 1; done; }
unit_tests() { PGDATABASE=$unit TEST_DATABASE=isolated npm test; }
serve() {
  export PGDATABASE=$live DEVANIRA_LOCAL=1 BASE_URL=http://127.0.0.1:$port
  # Never let a developer's keys reach the release checks: AI stays off here.
  unset KILATIN_ENABLED KILATIN_API_KEY FCM_PRIVATE_KEY VAPID_PRIVATE_KEY
  setsid npx next start -H 127.0.0.1 -p "$port" >"$logs/web.log" 2>&1 &
  pids+=($!)
  if [ -n "${WORKER_USER:-}" ]; then
    setsid runuser -u "$WORKER_USER" -- env PGUSER="${PGUSER:-$(id -un)}" npx tsx lib/worker.ts >"$logs/worker.log" 2>&1 &
  else
    setsid npx tsx lib/worker.ts >"$logs/worker.log" 2>&1 &
  fi
  pids+=($!)
  for _ in $(seq 60); do
    [[ "$(curl -fsS "$BASE_URL/api/v1/health" 2>/dev/null)" == *'"worker":true'* ]] && return 0
    sleep 1
  done
  cat "$logs/web.log" "$logs/worker.log"
  return 1
}

createdb "$unit" && createdb "$live" || exit 1
check "Lint and types" npm run lint
check "Server scripts" scripts_ok
check "API contract up to date" contract
check "Unit and integration tests" unit_tests
check "Production build" npm run build
check "App and worker start healthy" serve
check "Browser flow and accessibility" npm run e2e
check "HTTP API" npm run test:http
check "Customer test agent" npm run test:agent
if command -v flutter >/dev/null; then
  check "Flutter analyze" bash -c 'cd mobile && flutter analyze'
  check "Flutter tests" bash -c 'cd mobile && flutter test'
else
  skip "Flutter" "flutter is not installed"
fi

verdict=$([ "$failed" = 0 ] && echo GO || echo NO-GO)
{
  echo "# Release report · v$(node -p 'require("./package.json").version')"
  echo
  echo "Verdict: **$verdict** · $(git rev-parse --short HEAD) · $(date -u '+%Y-%m-%d %H:%M UTC')"
  echo
  echo "| Check | Result | Time |"
  echo "|---|---|---|"
  printf '%s\n' "${rows[@]}"
} >"$report"
echo
echo "$verdict. Report: $report"
exit "$failed"
