#!/usr/bin/env bash
# Without "pulihkan" this only tests a backup in a temporary database.
# Usage: bash ops/restore.sh [file.dump] [pulihkan]
# Without a file it takes the newest backup.
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/lib.sh"
installed
real="" file=""
for a in "$@"; do if [ "$a" = pulihkan ]; then real=1; else file=$a; fi; done
[ -n "$file" ] || file=$(ls -1t "$backups"/*.dump 2>/dev/null | head -1 || true)
[ -f "$file" ] || die "Tidak ada berkas cadangan."
sql() { dc exec -T db psql -v ON_ERROR_STOP=1 -qAt -U postgres "$@"; }
check="select (select count(*) from users) || ' akun, ' || (select count(*) from workspaces) || ' ruang kerja, ' || (select count(*) from companies) || ' perusahaan, ' || (select count(*) from audit_logs) || ' catatan'"
dc up -d --wait db >/dev/null 2>&1
sql -d postgres -c 'drop database if exists prospectra_restore' -c 'create database prospectra_restore'
dc exec -T db pg_restore -U postgres --exit-on-error -d prospectra_restore < "$file"
echo "Isi cadangan $(basename "$file"): $(sql -d prospectra_restore -c "$check")"
if [ -z "$real" ]; then
  sql -d postgres -c 'drop database prospectra_restore'
  echo "Cadangan ini bisa dipulihkan. Database yang berjalan tidak diubah."
  exit
fi
echo "Isi sekarang: $(sql -d prospectra -c "$check")"
echo "Keadaan sekarang disimpan dulu."
bash "$app/ops/backup.sh"
dc stop api worker
sql -d postgres -c 'drop database if exists prospectra_before with (force)' -c 'alter database prospectra rename to prospectra_before' -c 'alter database prospectra_restore rename to prospectra'
# Mail that waited at the time of the backup may have left since then.
sql -d prospectra -c "update messages set state='CANCELLED' where direction='out' and state='RESERVED'" -c "update messages set state='UNCERTAIN' where direction='out' and state='DISPATCHING'"
dc run --rm -T migrate
dc up -d --wait --wait-timeout 180
echo "Pulih. Database sebelumnya tetap ada sebagai prospectra_before sampai pemulihan berikutnya."
