#!/usr/bin/env bash
# Writes and checks a database backup. Keeps the newest 14.
# For another server or cloud, copy /var/backups/prospectra and the settings file.
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/lib.sh"
installed
umask 077
mkdir -p "$backups"
file=$backups/prospectra-$(date -u +%Y%m%dT%H%M%SZ).dump
dc up -d --wait db >/dev/null 2>&1
dc exec -T db pg_dump -U postgres -Fc prospectra > "$file.part"
dc exec -T db pg_restore --list < "$file.part" >/dev/null || die "Cadangan rusak dan tidak disimpan."
mv "$file.part" "$file"
ls -1t "$backups"/*.dump | tail -n +15 | xargs -r rm -f
echo "Cadangan: $file ($(du -h "$file" | cut -f1))"
