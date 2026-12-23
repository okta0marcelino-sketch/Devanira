#!/usr/bin/env bash
# Removes Prospectra from this server. Without "hapus" it only lists.
# The backups and the settings file stay. Usage: bash ops/remove-prospectra.sh [hapus]
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/lib.sh"
installed
domain=$(setting PROSPECTRA_ORIGIN); domain=${domain#https://}
if [ "${1:-}" != hapus ]; then
  echo "Akan dihapus: kontainer dan database Docker 'prospectra', $app, situs nginx prospectra, sertifikat $domain, /etc/cron.d/prospectra"
  echo "Tetap ada: $backups dan $conf"
  echo "Tidak ada yang dihapus. Untuk menghapus: bash $app/ops/remove-prospectra.sh hapus"
  exit
fi
bash "$app/ops/backup.sh"
dc --profile tools down -v
rm -f /etc/cron.d/prospectra /etc/nginx/sites-enabled/prospectra /etc/nginx/sites-available/prospectra
if command -v nginx >/dev/null && nginx -t -q; then systemctl reload nginx; fi
if command -v certbot >/dev/null; then certbot delete -n --cert-name "$domain" || true; fi
docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^prospectra-(api|web):' | xargs -r docker rmi || true
cd / && rm -rf "$app"
echo "Prospectra sudah dihapus."
