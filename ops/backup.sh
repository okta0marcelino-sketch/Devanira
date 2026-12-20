#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGDATABASE:?Set PGDATABASE for the intended deployment}"
: "${BACKUP_DIR:?Use an encrypted backup directory outside the checkout}"
test -d "$BACKUP_DIR"
target=$(mktemp "$BACKUP_DIR/devanira-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
pg_dump --no-owner --format=custom --file="$target"
pg_restore --list "$target" >/dev/null
mv "$target" "$target.dump"
printf '%s\n' "$target.dump"
