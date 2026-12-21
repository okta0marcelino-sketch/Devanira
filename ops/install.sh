#!/usr/bin/env bash
# One-command installer for a fresh Ubuntu 22.04 or 24.04 VPS, run as root.
# Usage: bash install.sh devanira.example.com [you@example.com] [--force]
# The email is optional (useful on consoles that cannot type @).
# --force (or DEVANIRA_FORCE=1) installs on a server that already runs other apps.
# --coexist installs next to other apps: a private Node.js 24 in /opt/devanira/node,
#   a free local port, no apt upgrade, no firewall change, other nginx sites untouched.
# --replace-vo=YYYY-MM-DD schedules the removal of Virtual Office AI at 00:05
#   Asia/Jakarta on that date (ops/cutover-virtual-office.sh).
# Safe to run again: existing secrets, database and certificates are kept.
set -euo pipefail
say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mBerhenti: %s\033[0m\n' "$*" >&2; exit 1; }

domain=""
email=""
force=${DEVANIRA_FORCE:-}
coexist=""
replace_vo=""
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    --coexist) coexist=1 ;;
    --replace-vo=*) replace_vo=${arg#--replace-vo=} ;;
    --*) die "Opsi tidak dikenal: $arg (pakai --coexist, --force atau --replace-vo=YYYY-MM-DD)" ;;
    *@*) email=$arg ;;
    *) domain=$arg ;;
  esac
done
repo=https://github.com/okta0marcelino-sketch/Devanira.git

[ "$(id -u)" = 0 ] || die "Jalankan sebagai root (ssh root@IP_SERVER)."
. /etc/os-release
[ "$ID" = ubuntu ] || die "Installer ini untuk Ubuntu 22.04 atau 24.04."
[[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] ||
  die "Tulis domain, contoh: bash install.sh devanira.domainanda.com email@anda.com"
[ -z "$replace_vo" ] || [[ "$replace_vo" =~ ^20[0-9]{2}-[01][0-9]-[0-3][0-9]$ ]] ||
  die "Format tanggal --replace-vo harus YYYY-MM-DD, contoh --replace-vo=2026-12-24"
[ -z "$email" ] || [[ "$email" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] ||
  die "Format email tidak valid."

cd /root

# Non-root services (postgres, _apt, devanira-*) cannot work when / is locked down.
[ "$(stat -c %a /)" = 755 ] ||
  die "Izin folder / adalah $(stat -c %a /), seharusnya 755. Perbaiki dengan: chmod 755 /  lalu ulangi."

# The server must reach the internet and resolve names before anything else.
getent hosts github.com >/dev/null ||
  die "Server ini tidak bisa mengakses internet atau DNS-nya rusak (github.com tidak ditemukan). Lihat bagian 'Server tidak bisa resolve' di docs/PANDUAN-HP.md."

# This installer changes Node.js, nginx and the firewall. Refuse to run on a
# server that already hosts other apps unless the owner explicitly accepts it.
if [ "$force" != 1 ] && [ "$coexist" != 1 ]; then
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
  [ -z "$others" ] || die "Server ini sudah menjalankan aplikasi lain ($others ). Installer akan mengganti Node.js ke versi 24, mengubah nginx, dan menyalakan firewall yang hanya membuka SSH/HTTP/HTTPS, sehingga aplikasi lain bisa berhenti. Pakai VPS baru (disarankan), atau tambahkan --coexist supaya Devanira dipasang berdampingan tanpa mengubah aplikasi lain."
fi

say "1/9 Memeriksa DNS $domain"
apt-get update -qq && apt-get install -y -qq curl dnsutils >/dev/null
server_ip=$(curl -fsS4 https://api.ipify.org || true)
dns_ip=$(dig +short A "$domain" | tail -1)
[ -n "$dns_ip" ] || die "$domain belum punya record A. Arahkan ke $server_ip, tunggu 5-10 menit, lalu ulangi."
[ "$dns_ip" = "$server_ip" ] || die "$domain mengarah ke $dns_ip, bukan server ini ($server_ip). Perbaiki record A lalu ulangi."

say "2/9 Memasang paket (5-10 menit)"
export DEBIAN_FRONTEND=noninteractive
# Upgrading every package can restart other apps, so coexist mode skips it.
[ "$coexist" = 1 ] || apt-get upgrade -y -qq >/dev/null
apt-get install -y -qq git nginx certbot python3-certbot-nginx postgresql ffmpeg \
  fonts-dejavu-core ufw openssl xz-utils >/dev/null
if [ "$coexist" = 1 ]; then
  # A private Node.js 24 for Devanira only. The system Node.js stays as it is.
  if [[ "$(/opt/devanira/node/bin/node -v 2>/dev/null || true)" != v24* ]]; then
    case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "Arsitektur CPU tidak didukung." ;; esac
    base=https://nodejs.org/dist/latest-v24.x
    sums=$(curl -fsS "$base/SHASUMS256.txt")
    file=$(awk -v a="linux-$arch.tar.xz" '$2 ~ a"$" {print $2}' <<<"$sums")
    [ -n "$file" ] || die "Node.js 24 tidak ditemukan di nodejs.org."
    curl -fsSL -o "/tmp/$file" "$base/$file"
    (cd /tmp && grep " $file\$" <<<"$sums" | sha256sum -c --quiet -) || die "Checksum Node.js tidak cocok."
    rm -rf /opt/devanira/node && mkdir -p /opt/devanira/node
    tar -xJf "/tmp/$file" -C /opt/devanira/node --strip-components=1 && rm -f "/tmp/$file"
  fi
  export PATH=/opt/devanira/node/bin:$PATH
elif [[ "$(node -v 2>/dev/null || true)" != v24* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
# Builds need memory; add swap on small servers.
if [ "$(swapon --show | wc -l)" = 0 ] && [ "$(awk '/MemTotal/{print $2}' /proc/meminfo)" -lt 4000000 ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if [ "$coexist" = 1 ]; then
  say "3/9 Firewall tidak diubah (mode berdampingan)"
else
  say "3/9 Firewall: hanya SSH dan HTTPS"
  ufw allow OpenSSH >/dev/null && ufw allow 'Nginx Full' >/dev/null && ufw --force enable >/dev/null
fi

say "4/9 Akun layanan dan folder"
for u in devanira-web devanira-worker; do
  id "$u" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$u"
done
mkdir -p /srv/devanira/releases /etc/devanira
# Keep the port chosen on the first run; otherwise take the first free one from 3100.
port=$(sed -n 's/^DEVANIRA_PORT=//p' /etc/devanira/web.env 2>/dev/null || true)
if [ -z "$port" ]; then
  port=3000
  if [ "$coexist" = 1 ]; then
    port=3100
    while [ -n "$(ss -Hltn "sport = :$port")" ]; do port=$((port + 1)); done
  fi
fi

say "5/9 Database"
# Make sure a PostgreSQL cluster exists and is running (a failed first install can leave none).
pgver=$(ls /usr/lib/postgresql | sort -n | tail -1)
[ -n "$(pg_lsclusters -h 2>/dev/null)" ] || pg_createcluster "$pgver" main >/dev/null
pg_lsclusters -h | while read -r ver name _; do pg_ctlcluster "$ver" "$name" start 2>/dev/null || true; done
systemctl enable -q postgresql
for _ in 1 2 3 4 5 6 7 8 9 10; do sudo -u postgres psql -qAtc 'select 1' >/dev/null 2>&1 && break; sleep 1; done
sudo -u postgres psql -qAtc 'select 1' >/dev/null || die "PostgreSQL tidak bisa dijalankan. Lihat: journalctl -u postgresql -n 30"
secrets=/root/devanira-credentials.txt
if [ ! -f /etc/devanira/web.env ]; then
  dbpass=$(openssl rand -hex 24)
  # Lowercase hex: easy to read from a photo and type on a phone.
  owner=$(openssl rand -hex 24)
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
DEVANIRA_PORT=$port
EOF
  cat > /etc/devanira/worker.env <<EOF
DATABASE_URL=$url
DEVANIRA_TIMEZONE=Asia/Jakarta
EOF
  umask 077
  printf 'Alamat: https://%s\nKunci ruang kerja: %s\nSandi database: %s\n' "$domain" "$owner" "$dbpass" > "$secrets"
fi
grep -q '^DEVANIRA_PORT=' /etc/devanira/web.env || echo "DEVANIRA_PORT=$port" >> /etc/devanira/web.env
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
sed -e "s/devanira.example.com/$domain/g" -e "s/127.0.0.1:3000/127.0.0.1:$port/g" \
  /root/devanira-ops/ops/nginx-devanira.conf > /etc/nginx/sites-available/devanira
ln -sfn /etc/nginx/sites-available/devanira /etc/nginx/sites-enabled/devanira
[ "$coexist" = 1 ] || rm -f /etc/nginx/sites-enabled/default
nginx -t -q && systemctl reload nginx
cp /root/devanira-ops/ops/devanira-web.service /root/devanira-ops/ops/devanira-worker.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q devanira-web devanira-worker

say "8/9 Build dan menjalankan Devanira (5-10 menit)"
DEVANIRA_DOMAIN=$domain bash /root/devanira-ops/ops/deploy.sh main

if [ -n "$replace_vo" ]; then
  say "Menjadwalkan penghapusan Virtual Office AI pada $replace_vo 00:05 WIB"
  install -m 755 /root/devanira-ops/ops/cutover-virtual-office.sh /usr/local/sbin/devanira-cutover-virtual-office
  printf '%s\n' '[Unit]' 'Description=Remove Virtual Office AI and keep Devanira running' '' \
    '[Service]' 'Type=oneshot' 'ExecStart=/usr/local/sbin/devanira-cutover-virtual-office' \
    > /etc/systemd/system/devanira-cutover.service
  printf '%s\n' '[Unit]' "Description=Remove Virtual Office AI on $replace_vo" '' \
    '[Timer]' "OnCalendar=$replace_vo 00:05:00 Asia/Jakarta" 'Persistent=true' '' \
    '[Install]' 'WantedBy=timers.target' > /etc/systemd/system/devanira-cutover.timer
  systemctl daemon-reload
  systemctl enable --now -q devanira-cutover.timer
  systemctl list-timers devanira-cutover.timer --no-pager | head -2
fi

say "9/9 Cadangan harian"
mkdir -p /var/backups/devanira && chown postgres /var/backups/devanira && chmod 700 /var/backups/devanira
echo '15 2 * * * postgres PGDATABASE=devanira BACKUP_DIR=/var/backups/devanira /srv/devanira/current/ops/backup.sh >/dev/null' > /etc/cron.d/devanira-backup

say "Selesai. Buka https://$domain"
echo "Alamat dan kunci ruang kerja tersimpan di $secrets"
echo "Lihat dengan: cat $secrets"
echo "Simpan kuncinya di pengelola sandi, lalu hapus file itu: rm $secrets"
