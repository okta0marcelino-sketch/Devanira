#!/usr/bin/env bash
# Replaces the workspace key with 48 lowercase hex characters (0-9, a-f), which
# are easy to read from a photo and to type on a phone. Signs out every browser
# and app, and turns off two-step verification: set it up again after signing
# in. This is also the way back in when phone and recovery codes are lost. Usage, as root: bash ops/reset-key.sh
set -euo pipefail
env=/etc/devanira/web.env
[ "$(id -u)" = 0 ] || { echo "Jalankan sebagai root." >&2; exit 1; }
[ -f "$env" ] || { echo "$env tidak ditemukan. Jalankan installer dulu." >&2; exit 1; }
key=$(openssl rand -hex 24)
sed -i "s/^OWNER_KEY=.*/OWNER_KEY=$key/" "$env"
systemctl restart devanira-web
umask 077
origin=$(sed -n 's/^APP_ORIGIN=//p' "$env")
printf 'Alamat: %s\nKunci ruang kerja: %s\n' "$origin" "$key" > /root/devanira-credentials.txt
echo
echo "Kunci baru (48 karakter, hanya 0-9 dan a-f):"
echo "  ${key:0:12} ${key:12:12} ${key:24:12} ${key:36:12}"
echo "Ketik tanpa spasi. Spasi di atas hanya untuk memudahkan membaca."
echo "Juga tersimpan di /root/devanira-credentials.txt"
