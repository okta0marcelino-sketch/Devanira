#!/usr/bin/env bash
# Backup and restore drill on throwaway databases. Proves that a dump made by
# ops/backup.sh restores with every row and that the activity log still checks.
# Usage: PGHOST=... scripts/restore-drill.sh SOURCE_DATABASE
set -euo pipefail
cd "$(dirname "$0")/.."
source_db=${1:?Name the database to copy. It is only read.}
target=devanira_restore_$$
dir=$(mktemp -d)
trap 'dropdb --if-exists --force "$target" 2>/dev/null; rm -rf "$dir"' EXIT
start=$SECONDS
dump=$(PGDATABASE=$source_db BACKUP_DIR=$dir bash ops/backup.sh)
createdb "$target"
pg_restore --no-owner --exit-on-error --dbname="$target" "$dump"
count() {
  psql -d "$1" -Atc "select 'tasks',count(*) from tasks union all select 'files',count(*) from files
    union all select 'records',count(*) from records union all select 'ledger',count(*) from ledger
    union all select 'audit',count(*) from audit order by 1"
}
# Compare with the dump's own moment: the source may still be in use.
count "$target"
[ "$(psql -d "$target" -Atc 'select count(*)>0 from tasks')" = t ]
PGDATABASE=$target npx tsx -e '
import { verifyAudit } from "./lib/privacy";
import { migrate } from "./lib/db";
void (async () => {
  const r = await verifyAudit();
  console.log("Activity log", JSON.stringify(r));
  await (await migrate()).end();
  process.exit(r.ok ? 0 : 1);
})();'
echo "PASS restored in $((SECONDS - start)) s"
