#!/usr/bin/env bash
# Installs Prospectra next to the other applications on an Ubuntu server.
# Usage: bash install.sh prospectra.example.com [git-branch]
# Touches only its own things: /srv/prospectra, /etc/prospectra,
# /var/backups/prospectra, one nginx site, one certificate, one cron file and
# the Docker project "prospectra". Other containers, sites, databases and the
# firewall stay as they are. Safe to run again: secrets and data are kept.
set -euo pipefail
umask 022
domain=${1:-}
branch=${2:-main}
repo=${PROSPECTRA_REPO:-https://github.com/okta0marcelino-sketch/Devanira.git}
app=/srv/prospectra
conf=/etc/prospectra/prospectra.env
say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nBerhenti: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "Jalankan sebagai root."
[[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "Tulis domain, contoh: bash install.sh prospectra.domainanda.com"
cd /root

say "1/7 Memeriksa server dan DNS"
free_mb=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)
disk_mb=$(df -Pm /srv | awk 'NR==2{print $4}')
echo "Memori tersedia ${free_mb} MB, disk tersedia ${disk_mb} MB."
[ -f "$conf" ] || [ "$free_mb" -ge 1200 ] || die "Butuh sekitar 1200 MB memori yang tersedia. Matikan aplikasi yang tidak dipakai dulu."
[ "$disk_mb" -ge 6000 ] || die "Butuh minimal 6 GB ruang disk kosong."
other=$(grep -lE "server_name[^;]*[[:space:]]$domain[[:space:];]" /etc/nginx/sites-enabled/* 2>/dev/null | grep -v '/prospectra$' || true)
[ -z "$other" ] || die "Domain $domain masih dipakai situs nginx lain: $other"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl dnsutils git nginx certbot python3-certbot-nginx openssl >/dev/null
if [ -z "${PROSPECTRA_SKIP_TLS:-}" ]; then
  mine=$(curl -fsS4 --max-time 15 https://api.ipify.org || true)
  dns=$(dig +short A "$domain" | tail -1)
  [ -n "$dns" ] || die "$domain belum punya record A. Arahkan ke ${mine:-IP server ini}, tunggu 5-10 menit, lalu ulangi."
  [ -z "$mine" ] || [ "$dns" = "$mine" ] || die "$domain mengarah ke $dns, bukan server ini ($mine)."
fi

say "2/7 Docker"
if ! command -v docker >/dev/null; then apt-get install -y -qq docker.io >/dev/null; fi
# Adds only the missing plugins and never restarts a Docker that serves others.
docker compose version >/dev/null 2>&1 || apt-get install -y -qq docker-compose-v2 >/dev/null || apt-get install -y -qq docker-compose-plugin >/dev/null
docker buildx version >/dev/null 2>&1 || apt-get install -y -qq docker-buildx >/dev/null || apt-get install -y -qq docker-buildx-plugin >/dev/null
docker info >/dev/null 2>&1 || die "Docker tidak berjalan. Periksa dengan: systemctl status docker"

say "3/7 Kode"
if [ -d "$app/.git" ]; then git -C "$app" fetch -q origin "$branch" && git -C "$app" checkout -q --detach FETCH_HEAD
else git clone -q --branch "$branch" "$repo" "$app"; fi
[ -f "$app/compose.yaml" ] || die "Cabang $branch tidak berisi Prospectra."

say "4/7 Pengaturan dan kunci rahasia"
mkdir -p /etc/prospectra /var/backups/prospectra
chmod 700 /etc/prospectra /var/backups/prospectra
if [ ! -f "$conf" ]; then
  port=3200
  busy() { [ -n "$(ss -Hltn "sport = :$1")" ]; }
  while busy $port || busy $((port + 1)); do port=$((port + 2)); done
  umask 077
  sed -e "s|^WEB_PORT=.*|WEB_PORT=$port|" -e "s|^API_PORT=.*|API_PORT=$((port + 1))|" \
    -e "s|^DB_OWNER_PASSWORD=.*|DB_OWNER_PASSWORD=$(openssl rand -hex 24)|" -e "s|^DB_APP_PASSWORD=.*|DB_APP_PASSWORD=$(openssl rand -hex 24)|" \
    -e "s|^PROSPECTRA_SECRET=.*|PROSPECTRA_SECRET=$(openssl rand -hex 32)|" -e "s|^PROSPECTRA_DATA_KEY=.*|PROSPECTRA_DATA_KEY=$(openssl rand -hex 32)|" \
    -e "s|^PROSPECTRA_ORIGIN=.*|PROSPECTRA_ORIGIN=https://$domain|" "$app/.env.example" > "$conf.new"
  mv "$conf.new" "$conf"
  umask 022
fi
web=$(sed -n 's/^WEB_PORT=//p' "$conf") api=$(sed -n 's/^API_PORT=//p' "$conf")

say "5/7 Membangun dan menjalankan (5-10 menit)"
bash "$app/ops/deploy.sh" "$branch"

say "6/7 HTTPS dan nginx"
if [ -z "${PROSPECTRA_SKIP_TLS:-}" ]; then
  [ -d "/etc/letsencrypt/live/$domain" ] || certbot certonly --nginx -d "$domain" --register-unsafely-without-email --agree-tos -n --quiet
  site=/etc/nginx/sites-available/prospectra
  [ ! -f "$site" ] || cp "$site" "$site.old"
  sed -e "s/DOMAIN/$domain/g" -e "s/API_PORT/$api/" -e "s/WEB_PORT/$web/" "$app/ops/nginx.conf" > "$site"
  ln -sfn "$site" /etc/nginx/sites-enabled/prospectra
  # A faulty site file would stop every site on this server at the next reload.
  if ! nginx -t -q; then rm -f /etc/nginx/sites-enabled/prospectra; die "nginx menolak konfigurasi baru. Situs lain tidak diubah."; fi
  systemctl reload nginx
fi
printf '17 2 * * * root bash %s/ops/backup.sh >/var/log/prospectra-backup.log 2>&1\n' "$app" > /etc/cron.d/prospectra
chmod 644 /etc/cron.d/prospectra

say "7/7 Akun pemilik platform"
note=/root/prospectra-admin.txt
if [ ! -f "$note" ]; then
  umask 077
  docker compose --env-file "$conf" -f "$app/compose.yaml" exec -T api python -m app.cli create-admin "admin@$domain" --name Pemilik --generate > "$note.new"
  { echo "Alamat: https://$domain"; echo "Email: admin@$domain"; cat "$note.new"; } > "$note"
  rm -f "$note.new"
fi
cat "$note"
if [ -z "${PROSPECTRA_SKIP_TLS:-}" ]; then
  curl -fsS -o /dev/null "https://$domain/login" && curl -fsS "https://$domain/v1/health/ready"
fi
say "Selesai. Salin $conf ke tempat aman: tanpa PROSPECTRA_DATA_KEY, sandi email di cadangan tidak bisa dibuka."
