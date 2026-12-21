#!/usr/bin/env bash
# Removes Virtual Office AI so that Devanira replaces it on this server.
# The owner chose deletion WITHOUT a backup. Run with --dry-run to only list
# what would be removed. Scheduled by install.sh --replace-vo=YYYY-MM-DD.
set -uo pipefail

dry=""
[ "${1:-}" = "--dry-run" ] && dry=1
log=/var/log/devanira-cutover.log
run() {
  if [ -n "$dry" ]; then echo "AKAN: $*"; else echo "+ $*" >>"$log"; "$@" >>"$log" 2>&1; fi
}
[ -n "$dry" ] || echo "== $(date -Is) mulai" >>"$log"

unit=virtual-office-app.service
dir=$(systemctl show -p WorkingDirectory --value "$unit" 2>/dev/null || true)
fragment=$(systemctl show -p FragmentPath --value "$unit" 2>/dev/null || true)

# 1. Stop the service and remove its unit.
if [ -n "$fragment" ]; then
  run systemctl disable --now "$unit"
  run rm -f "$fragment"
  run rm -rf "/etc/systemd/system/$unit.d"
  run systemctl daemon-reload
  run systemctl reset-failed "$unit"
fi

# 2. Delete only folders whose path clearly names Virtual Office AI.
for d in "$dir" /opt/virtual-office-ai /opt/virtual-office /srv/virtual-office-ai; do
  case "$d" in
    */virtual-office*) [ -d "$d" ] && run rm -rf -- "$d" ;;
  esac
done

# 3. Remove Docker containers and PM2 processes named after it, if any.
if command -v docker >/dev/null; then
  for c in $(docker ps -a --format '{{.Names}}' 2>/dev/null | grep -i 'virtual-office' || true); do
    run docker rm -f "$c"
  done
fi
if command -v pm2 >/dev/null; then
  for p in $(pm2 jlist 2>/dev/null | grep -o '"name":"[^"]*virtual-office[^"]*"' | cut -d'"' -f4 | sort -u || true); do
    run pm2 delete "$p"
  done
  [ -n "$dry" ] || pm2 save --force >>"$log" 2>&1 || true
fi

# 4. Disable its nginx sites. Restore them if nginx rejects the change.
disabled=()
for f in /etc/nginx/sites-enabled/*virtual-office* /etc/nginx/sites-enabled/*virtual_office*; do
  [ -e "$f" ] || continue
  if [ -n "$dry" ]; then echo "AKAN: nonaktifkan situs nginx $f"; continue; fi
  cp -P "$f" "/tmp/$(basename "$f").cutover" && rm -f "$f" && disabled+=("$f")
done
if [ -z "$dry" ] && [ ${#disabled[@]} -gt 0 ]; then
  if nginx -t >>"$log" 2>&1; then
    systemctl reload nginx
  else
    for f in "${disabled[@]}"; do mv "/tmp/$(basename "$f").cutover" "$f"; done
    echo "nginx menolak perubahan; situs dikembalikan" >>"$log"
  fi
fi

if [ -n "$dry" ]; then
  echo "Selesai (uji coba, tidak ada yang dihapus)."
  exit 0
fi
# 5. Devanira keeps running; this one-off job turns itself off.
systemctl is-active devanira-web devanira-worker >>"$log" 2>&1 || true
systemctl disable devanira-cutover.timer >>"$log" 2>&1 || true
echo "== $(date -Is) selesai" >>"$log"
