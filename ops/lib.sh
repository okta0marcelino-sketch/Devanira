# Shared by the scripts in this folder.
conf=/etc/prospectra/prospectra.env
app=/srv/prospectra
backups=/var/backups/prospectra
say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nBerhenti: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Jalankan sebagai root."
setting() { sed -n "s/^$1=//p" "$conf" | tail -1; }
dc() { docker compose --env-file "$conf" -f "$app/compose.yaml" "$@"; }
installed() { [ -f "$conf" ] && [ -f "$app/compose.yaml" ] || die "Prospectra belum terpasang di server ini. Pasang dulu dengan ops/install.sh."; }
