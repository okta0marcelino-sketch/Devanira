#!/usr/bin/env bash
# Starts the whole product on this machine with an empty database, for the
# browser tests: PostgreSQL must already run, everything else is started here.
# Usage: tests/stack.sh  (needs a build made with API_URL=http://127.0.0.1:8100)
set -euo pipefail
cd "$(dirname "$0")/../.."
LOGS=${LOGS:-$(mktemp -d)}
HOST=${TEST_PGHOST:-/home/pg} USER_=${TEST_PGUSER:-root} DB=prospectra_e2e
OWNER="postgresql+psycopg://$USER_@/$DB?host=$HOST"
export PROSPECTRA_MIGRATION_URL=$OWNER PROSPECTRA_DATABASE_URL="$OWNER&options=-crole%3Dprospectra_app" \
  PROSPECTRA_REDIS_URL=redis://127.0.0.1:6399/0 PROSPECTRA_ORIGIN=http://127.0.0.1:3100 PROSPECTRA_SIGNUP_OPEN=true PROSPECTRA_AI_URL=http://127.0.0.1:8102/v1
psql -qh "$HOST" -U "$USER_" -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB" 2>/dev/null
cd backend; BIN=$PWD/.venv/bin
"$BIN/alembic" upgrade head 2>"$LOGS/migrate.log"
"$BIN/python" -m app.cli seed >/dev/null
# The real rule waits for office hours; a test may run at night.
psql -qh "$HOST" -U "$USER_" -d "$DB" -c "update country_policies set window_start=0, window_end=24, weekdays_only=false where country='ZZ'"
trap 'kill $(jobs -p) 2>/dev/null; wait' EXIT
redis-server --port 6399 --save "" --bind 127.0.0.1 >"$LOGS/redis.log" &
node ../web/tests/gateway.mjs &
"$BIN/uvicorn" app.main:app --port 8100 --log-level warning 2>"$LOGS/api.log" &
"$BIN/celery" -A app.jobs worker -B -s "$LOGS/beat" -c 2 -l warning >"$LOGS/worker.log" 2>&1 &
cd ../web
cp -r public .next/standalone/; cp -r .next/static .next/standalone/.next/
PORT=3100 HOSTNAME=127.0.0.1 node .next/standalone/server.js >"$LOGS/web.log" 2>&1 &
for _ in $(seq 60); do curl -fs 127.0.0.1:8100/v1/health/ready >/dev/null && curl -fs 127.0.0.1:3100/login >/dev/null && break; sleep 0.5; done
echo "ready: http://127.0.0.1:3100 (logs in $LOGS)"
wait
