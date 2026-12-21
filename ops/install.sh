#!/usr/bin/env bash
# One-command installer for a fresh Ubuntu 22.04 or 24.04 VPS, run as root.
# Usage: bash install.sh devanira.example.com [you@example.com] [--force]
# The email is optional (useful on consoles that cannot type @).
# --force (or DEVANIRA_FORCE=1) installs on a server that already runs other apps.
# Safe to run again: existing secrets, database and certificates are kept.
set -euo pipefail

domain=""
email=""
force=${DEVANIRA_FORCE:-}
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    *@*) email=$arg ;;
    *) domain=$arg ;;
  esac
done
repo=https://github.com/okta0marcelino-sketch/Devanira.git
say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mBerhenti: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "Jalankan sebagai root (ssh root@IP_SERVER)."
. /etc/os-release
[ "$ID" = ubuntu ] || die "Installer ini untuk Ubuntu 22.04 atau 24.04."
[[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] ||
  die "Tulis domain, contoh: bash install.sh devanira.domainanda.com email@anda.com"
[ -z "$email" ] || [[ "$email" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] ||
  die "Format email tidak valid."

cd /root

# The server must reach the internet and resolve names before anything else.
getent hosts github.com >/dev/null ||
  die "Server ini tidak bisa mengakses internet atau DNS-nya rusak (github.com tidak ditemukan). Lihat bagian 'Server tidak bisa resolve' di docs/PANDUAN-HP.md."

# This installer changes Node.js, nginx and the firewall. Refuse to run on a
# server that already hosts other apps unless the owner explicitly accepts it.
if [ "$force" != 1 ]; then
  others=""
  for f in /etc/nginx/sites-enabled/*; do
    [ -e "$f" ] || continue
    case "$(basename "$f")" in default|devanira) ;; *) others="$others nginx:$(basename "$f")" ;; esac
  done
  v=$(node -v 2>/dev/null || true)
  [ -z "$v" ] || [[ "$v" == v24* ]] || others="$others node:$v"
  ports=$(ss -Hltn 2>/dev/null | awk '{print $4}' | sed 's/.*://' | sort -un |
    grep -vxE '22|53|80|443|5432|3000' | tr '\n' ' ' || true)
  [ -z "$ports" ] || others="$others port:${ports% }"
  [ -z "$others" ] || die "Server ini sudah menjalankan aplikasi lain ($others ). Installer akan mengganti Node.js ke versi 24, mengubah nginx, dan menyalakan firewall yang hanya membuka SSH/HTTP/HTTPS, sehingga aplikasi lain bisa berhenti. Pakai VPS baru (disarankan), atau tambahkan --force di akhir perintah kalau Anda yakin."
fi

say "1/9 Memeriksa DNS $domain"
apt-get update -qq && apt-get install -y -qq curl dnsutils >/dev/null
server_ip=$(curl -fsS4 https://api.ipify.org || true)
dns_ip=$(dig +short A "$domain" | tail -1)
[ -n "$dns_ip" ] || die "$domain belum punya record A. Arahkan ke $server_ip, tunggu 5-10 menit, lalu ulangi."
[ "$dns_ip" = "$server_ip" ] || die "$domain mengarah ke $dns_ip, bukan server ini ($server_ip). Perbaiki record A lalu ulangi."

say "2/9 Memasang paket (5-10 menit)"
export DEBIAN_FRONTEND=noninteractive
apt-get upgrade -y -qq >/dev/null
apt-get install -y -qq git nginx certbot python3-certbot-nginx postgresql ffmpeg \
  fonts-dejavu-core ufw openssl >/dev/null
if [[ "$(node -v 2>/dev/null || true)" != v24* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
# Builds need memory; add swap on small servers.
if [ "$(swapon --show | wc -l)" = 0 ] && [ "$(awk '/MemTotal/{print $2}' /proc/meminfo)" -lt 4000000 ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "3/9 Firewall: hanya SSH dan HTTPS"
ufw allow OpenSSH >/dev/null && ufw allow 'Nginx Full' >/dev/null && ufw --force enable >/dev/null

say "4/9 Akun layanan dan folder"
for u in devanira-web devanira-worker; do
  id "$u" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$u"
done
mkdir -p /srv/devanira/releases /etc/devanira

say "5/9 Database"
secrets=/root/devanira-credentials.txt
if [ ! -f /etc/devanira/web.env ]; then
  dbpass=$(openssl rand -hex 24)
  owner=$(openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48)
  sudo -u postgres psql -qc "DO \$\$BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='devanira') THEN CREATE ROLE devanira LOGIN; END IF; END\$\$;"
  sudo -u postgres psql -qc "ALTER ROLE devanira PASSWORD '$dbpass';"
  [ "$(sudo -u postgres psql -tAc "select 1 from pg_database where datname='devanira'")" = 1 ] ||
    sudo -u postgres createdb -O devanira devanira
  # Let the service accounts sign in to this one database with the password over the socket.
  hba=$(sudo -u postgres psql -tAc 'show hba_file')
  grep -q '^local devanira devanira scram-sha-256' "$hba" ||
    sed -i '0,/^local/s//local devanira devanira scram-sha-256\n&/' "$hba"
  systemctl reload postgresql
  # Unix socket: the worker unit only allows AF_UNIX sockets.
  url="postgres://devanira:$dbpass@/devanira?host=/var/run/postgresql"
  cat > /etc/devanira/web.env <<EOF
DATABASE_URL=$url
APP_ORIGIN=https://$domain
OWNER_KEY=$owner
DEVANIRA_TIMEZONE=Asia/Jakarta
EOF
  cat > /etc/devanira/worker.env <<EOF
DATABASE_URL=$url
DEVANIRA_TIMEZONE=Asia/Jakarta
EOF
  umask 077
  printf 'Alamat: https://%s\nKunci ruang kerja: %s\nSandi database: %s\n' "$domain" "$owner" "$dbpass" > "$secrets"
fi
chown root:devanira-web /etc/devanira/web.env
chown root:devanira-worker /etc/devanira/worker.env
chmod 640 /etc/devanira/web.env /etc/devanira/worker.env

say "6/9 Sertifikat HTTPS"
if [ ! -d "/etc/letsencrypt/live/$domain" ]; then
  if [ -n "$email" ]; then contact=(-m "$email"); else contact=(--register-unsafely-without-email); fi
  certbot certonly --nginx -d "$domain" "${contact[@]}" --agree-tos -n --quiet
fi

say "7/9 Mengambil kode dan konfigurasi"
if [ -d /root/devanira-ops/.git ]; then git -C /root/devanira-ops pull -q
else git clone -q "$repo" /root/devanira-ops; fi
sed "s/devanira.example.com/$domain/g" /root/devanira-ops/ops/nginx-devanira.conf > /etc/nginx/sites-available/devanira
ln -sfn /etc/nginx/sites-available/devanira /etc/nginx/sites-enabled/devanira
rm -f /etc/nginx/sites-enabled/default
nginx -t -q && systemctl reload nginx
cp /root/devanira-ops/ops/devanira-web.service /root/devanira-ops/ops/devanira-worker.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q devanira-web devanira-worker

say "8/9 Build dan menjalankan Devanira (5-10 menit)"
DEVANIRA_DOMAIN=$domain bash /root/devanira-ops/ops/deploy.sh main

say "9/9 Cadangan harian"
mkdir -p /var/backups/devanira && chown postgres /var/backups/devanira && chmod 700 /var/backups/devanira
echo '15 2 * * * postgres PGDATABASE=devanira BACKUP_DIR=/var/backups/devanira /srv/devanira/current/ops/backup.sh >/dev/null' > /etc/cron.d/devanira-backup

say "Selesai. Buka https://$domain"
echo "Alamat dan kunci ruang kerja tersimpan di $secrets"
echo "Lihat dengan: cat $secrets"
echo "Simpan kuncinya di pengelola sandi, lalu hapus file itu: rm $secrets"
