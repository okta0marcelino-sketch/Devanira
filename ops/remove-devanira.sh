#!/usr/bin/env bash
# Removes the old Devanira application from the server, and nothing else.
#   bash remove-devanira.sh                        only lists what would go
#   bash remove-devanira.sh hapus                  saves a last backup, then removes
#   bash remove-devanira.sh hapus tanpa-cadangan   also deletes every Devanira backup
# Other sites, databases, containers and shared packages stay. The scheduled
# removal of Virtual Office AI also stays while it is still waiting.
set -uo pipefail
main() {
  [ "$(id -u)" = 0 ] || { echo "Jalankan sebagai root." >&2; exit 1; }
  cd /
  local go="" keep=1 a
  for a in "$@"; do
    case "$a" in hapus) go=1 ;; tanpa-cadangan) keep="" ;; *) echo "Tidak dikenal: $a" >&2; exit 1 ;; esac
  done
  local last=/root/devanira-cadangan-terakhir log=/root/hapus-devanira.log problems=0
  run() {
    if [ -z "$go" ]; then echo "  akan: $*"; return; fi
    echo "+ $*" >> "$log"
    "$@" >> "$log" 2>&1 || { problems=$((problems + 1)); echo "  gagal: $* (lihat $log)"; }
  }
  pg() { (cd /tmp && sudo -u postgres psql -v ON_ERROR_STOP=1 -qAt "$@"); }
  local domain has_db timer=""
  domain=$(sed -n 's#^APP_ORIGIN=https://##p' /etc/devanira/web.env 2>/dev/null | tail -1)
  has_db=$(pg -d postgres -c "select 1 from pg_database where datname='devanira'" 2>/dev/null)
  systemctl is-active --quiet devanira-cutover.timer 2>/dev/null && timer=1
  if command -v nginx > /dev/null && ! nginx -t -q 2> /dev/null; then
    echo "Pengaturan nginx di server ini sudah bermasalah sebelum apa pun dihapus. Perbaiki dulu (periksa dengan: nginx -t)." >&2
    [ -z "$go" ] || exit 1
  fi
  if [ -z "$go" ]; then echo "Daftar yang akan dihapus (belum ada yang dihapus):"; else echo "== $(date -Is)" >> "$log"; fi

  # 1. A last copy, checked before anything goes.
  if [ -n "$keep" ] && [ -n "$has_db" ]; then
    if [ -z "$go" ]; then echo "  lebih dulu: cadangan terakhir ke $last"
    else
      (umask 077; mkdir -p "$last")
      if ! (umask 077; cd /tmp; sudo -u postgres pg_dump -Fc devanira > "$last/devanira.dump") || ! pg_restore --list "$last/devanira.dump" > /dev/null; then
        echo "Cadangan terakhir gagal, jadi tidak ada yang dihapus." >&2; exit 1
      fi
      [ ! -d /etc/devanira ] || cp -a /etc/devanira "$last/"
      echo "Cadangan terakhir: $last"
    fi
  fi

  # 2. Services.
  local u
  for u in devanira-web devanira-worker; do
    [ -f "/etc/systemd/system/$u.service" ] || continue
    run systemctl disable --now "$u.service"
    run rm -f "/etc/systemd/system/$u.service"
    [ ! -d "/etc/systemd/system/$u.service.d" ] || run rm -rf "/etc/systemd/system/$u.service.d"
  done
  if [ -n "$timer" ]; then
    echo "  tetap: jadwal penghapusan Virtual Office AI (devanira-cutover.timer) karena masih menunggu"
  else
    for u in devanira-cutover.timer devanira-cutover.service; do
      [ ! -f "/etc/systemd/system/$u" ] || { run systemctl disable --now "$u"; run rm -f "/etc/systemd/system/$u"; }
    done
    [ ! -f /usr/local/sbin/devanira-cutover-virtual-office ] || run rm -f /usr/local/sbin/devanira-cutover-virtual-office
    [ ! -f /var/log/devanira-cutover.log ] || run rm -f /var/log/devanira-cutover.log
  fi
  run systemctl daemon-reload
  [ ! -f /etc/cron.d/devanira-backup ] || run rm -f /etc/cron.d/devanira-backup

  # 3. The website. Put it back if nginx would refuse to start without it.
  if [ -e /etc/nginx/sites-enabled/devanira ] || [ -e /etc/nginx/sites-available/devanira ]; then
    if [ -z "$go" ]; then echo "  akan: hapus situs nginx devanira"
    else
      cp -L /etc/nginx/sites-available/devanira /root/devanira-nginx.old 2>/dev/null
      rm -f /etc/nginx/sites-enabled/devanira
      if nginx -t >> "$log" 2>&1; then rm -f /etc/nginx/sites-available/devanira /root/devanira-nginx.old; run systemctl reload nginx
      else ln -s /etc/nginx/sites-available/devanira /etc/nginx/sites-enabled/devanira; problems=$((problems + 1)); echo "  gagal: nginx menolak, situs devanira dikembalikan"; fi
    fi
  fi
  if [ -n "$domain" ] && [ -d "/etc/letsencrypt/live/$domain" ]; then
    # When removing, Devanira's own site must be gone by now. If nginx refused that, its certificate stays too.
    local own=none
    [ -n "$go" ] || own=/etc/nginx/sites-enabled/devanira
    if grep -RlF "/etc/letsencrypt/live/$domain/" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null | grep -v "^$own$" | grep -q .; then echo "  tetap: sertifikat $domain karena dipakai situs lain"
    else run certbot delete -n --cert-name "$domain"; fi
  fi

  # 4. The database, its role and its sign-in line.
  if [ -n "$has_db" ]; then
    echo "  database devanira: $(pg -d postgres -c "select pg_size_pretty(pg_database_size('devanira'))")"
    run pg -d postgres -c 'drop database devanira with (force)'
  fi
  if [ -n "$(pg -d postgres -c "select 1 from pg_roles where rolname='devanira'" 2>/dev/null)" ]; then run pg -d postgres -c 'drop role devanira'; fi
  local hba
  hba=$(pg -d postgres -c 'show hba_file' 2>/dev/null)
  if [ -n "$hba" ] && grep -qx 'local devanira devanira scram-sha-256' "$hba"; then
    run sed -i '/^local devanira devanira scram-sha-256$/d' "$hba"
    run pg -d postgres -c 'select pg_reload_conf()'
  fi

  # 5. Files and accounts.
  local d
  # The installer lives in the folder that goes next.
  if [ -n "$go" ] && [ -f /root/devanira-ops/compose.yaml ]; then cp /root/devanira-ops/ops/install.sh /root/install-prospectra.sh; fi
  for d in /srv/devanira /etc/devanira /opt/devanira /root/devanira-ops /root/devanira-credentials.txt; do [ ! -e "$d" ] || run rm -rf -- "$d"; done
  if [ -d /var/backups/devanira ]; then
    if [ -n "$keep" ]; then echo "  tetap: cadangan lama di /var/backups/devanira"; else run rm -rf -- /var/backups/devanira; fi
  fi
  if [ -z "$keep" ] && [ -d "$last" ]; then run rm -rf -- "$last"; fi
  for u in devanira-web devanira-worker; do ! id "$u" >/dev/null 2>&1 || run userdel "$u"; done

  if [ -z "$go" ]; then echo; echo "Belum ada yang dihapus. Untuk menghapus, jalankan lagi dengan kata: hapus"; exit 0; fi
  [ "$problems" = 0 ] || { echo "Selesai dengan $problems masalah. Kirim isi $log bila perlu bantuan."; exit 1; }
  echo "Devanira sudah dihapus dari server."
  [ ! -f /root/install-prospectra.sh ] || echo "Pemasang Prospectra ada di /root/install-prospectra.sh"
}
main "$@"; exit
