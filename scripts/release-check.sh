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
guests=devanira_release_guests_$$
logs=$(mktemp -d)
mkdir -p reports
report=reports/release-report.md
failed=0
cleanup() {
  # Each service leads its own process group, so its children stop with it.
  while read -r p; do kill -TERM -- "-$p" 2>/dev/null; done < <(cat "$logs/pids" 2>/dev/null)
  sleep 1
  dropdb --if-exists --force "$unit" 2>/dev/null
  dropdb --if-exists --force "$live" 2>/dev/null
  dropdb --if-exists --force "$guests" 2>/dev/null
}
trap cleanup EXIT

check() { # check NUMBER "Name" command... Safe to run in the background.
  local n=$1 name=$2 start=$SECONDS
  shift 2
  if "$@" >"$logs/$n.log" 2>&1; then
    echo "| $name | GO | $((SECONDS - start)) s |" >"$logs/$n.row"
    echo "GO     $name"
  else
    echo "| $name | **NO-GO** | $((SECONDS - start)) s |" >"$logs/$n.row"
    {
      echo "NO-GO  $name"
      { grep -A 9 '^not ok' "$logs/$n.log"; grep -vE '^\s+at ' "$logs/$n.log" | tail -25; } | sed 's/^/         /'
    } >"$logs/$n.out"
    cat "$logs/$n.out"
  fi
}
contract() {
  # Regenerating the API contract must not change it.
  cp docs/openapi.json "$logs/openapi.json"
  npm run contract && cmp docs/openapi.json "$logs/openapi.json"
}
scripts_ok() { for f in ops/*.sh scripts/*.sh; do bash -n "$f" || return 1; done; }
unit_tests() { PGDATABASE=$unit TEST_DATABASE=isolated npm test; }
serve() { # serve DATABASE PORT
  export PGDATABASE=$1 DEVANIRA_LOCAL=1 BASE_URL=http://127.0.0.1:$2
  # Never let a developer's keys reach the release checks: AI stays off here.
  unset KILATIN_ENABLED KILATIN_API_KEY FCM_PRIVATE_KEY VAPID_PRIVATE_KEY
  if curl -s -o /dev/null "$BASE_URL/"; then
    echo "Port $2 is already in use. Set RELEASE_PORT."
    return 1
  fi
  setsid npx next start -H 127.0.0.1 -p "$2" >"$logs/web-$2.log" 2>&1 &
  echo $! >>"$logs/pids"
  if [ -n "${WORKER_USER:-}" ]; then
    setsid runuser -u "$WORKER_USER" -- env PGUSER="${PGUSER:-$(id -un)}" npx tsx lib/worker.ts >"$logs/worker-$2.log" 2>&1 &
  else
    setsid npx tsx lib/worker.ts >"$logs/worker-$2.log" 2>&1 &
  fi
  echo $! >>"$logs/pids"
  for _ in $(seq 60); do
    [[ "$(curl -fsS "$BASE_URL/api/v1/health" 2>/dev/null)" == *'"worker":true'* ]] && return 0
    sleep 1
  done
  cat "$logs/web-$2.log" "$logs/worker-$2.log"
  return 1
}
# A hundred customers share one address here, so their write limit is raised.
both_serve() { serve "$live" "$port" && API_WRITES_PER_MINUTE=100000 serve "$guests" $((port + 1)); }
on() { # on DATABASE PORT command... against one running workspace
  local db=$1 at=$2
  shift 2
  PGDATABASE=$db DEVANIRA_LOCAL=1 BASE_URL=http://127.0.0.1:$at "$@"
}

createdb "$unit" && createdb "$live" && createdb "$guests" || exit 1
check 03 "API contract up to date" contract
# Independent checks run side by side.
check 01 "Lint and types" npm run lint &
check 02 "Server scripts" scripts_ok &
check 13 "AI answer rules, offline" npm run eval &
check 04 "Unit and integration tests" unit_tests &
if command -v flutter >/dev/null; then
  { # Two Flutter commands at once would wait for each other's lock.
    check 11 "Flutter analyze" bash -c 'cd mobile && flutter analyze'
    check 12 "Flutter tests" bash -c 'cd mobile && flutter test'
  } &
else
  echo "| Flutter | Skipped: not installed | |" >"$logs/11.row"
fi
wait
check 05 "Production build" npm run build
check 06 "App and worker start healthy" both_serve
if grep -q 'NO-GO' "$logs/05.row" "$logs/06.row"; then
  # Without a running app every later check would only repeat this failure.
  echo "| Checks 07 to 10, 14 and 15 | NOT EXECUTED: the app did not start | |" >"$logs/07.row"
  echo "The app did not start: the remaining checks were not executed."
else
  # The customers get their own workspace, so they cannot disturb the other tests.
  check 10 "100 simulated customers through MCP" on "$guests" $((port + 1)) npm run customers &
  visitors=$!
  check 07 "Browser flow and accessibility" on "$live" "$port" npm run e2e
  check 08 "HTTP API" on "$live" "$port" npm run test:http
  check 09 "Customer test agent" on "$live" "$port" npm run test:agent
  # Only the customers: a bare "wait" would also wait for the servers.
  wait "$visitors"
  check 14 "Load on this machine" on "$guests" $((port + 1)) npm run test:load
  check 15 "Backup and restore drill" bash scripts/restore-drill.sh "$guests"
fi

grep -q 'NO-GO' "$logs"/*.row && failed=1
verdict=$([ "$failed" = 0 ] && echo GO || echo NO-GO)
{
  echo "# Release report · v$(node -p 'require("./package.json").version')"
  echo
  echo "Verdict: **$verdict** · $(git rev-parse --short HEAD) · $(date -u '+%Y-%m-%d %H:%M UTC')"
  echo
  echo "| Check | Result | Time |"
  echo "|---|---|---|"
  cat "$logs"/*.row
} >"$report"
echo
echo "$verdict. Report: $report"
exit "$failed"
