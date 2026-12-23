#!/usr/bin/env bash
# Updates Prospectra to a branch or tag: backup, build, migrate, start, check.
# If the new version does not answer, the previous one is started again.
# Usage: bash /srv/prospectra/ops/deploy.sh [git-ref]
set -euo pipefail
# The whole file is read before anything runs, because git replaces it below.
main() {
  # shellcheck source=ops/lib.sh
  . "$(dirname "$(readlink -f "$0")")/lib.sh"
  installed
  exec 9>/run/lock/prospectra-deploy
  flock -n 9 || die "Pembaruan lain masih berjalan."
  local ref=${1:-main} before previous
  before=$(git -C "$app" rev-parse HEAD)
  previous=$(setting TAG)
  if [ -z "${PROSPECTRA_NO_FETCH:-}" ]; then
    git -C "$app" fetch -q origin "$ref"
    git -C "$app" checkout -q --detach FETCH_HEAD
  fi
  [ -f "$app/compose.yaml" ] || { git -C "$app" checkout -q --detach "$before"; die "$ref tidak berisi Prospectra."; }
  TAG=$(git -C "$app" rev-parse --short=12 HEAD)
  export TAG
  if [ -n "$previous" ]; then
    say "Mencadangkan database"
    bash "$app/ops/backup.sh"
  fi
  say "Membangun $TAG"
  local host=()
  [ -z "${PROSPECTRA_BUILD_ARGS:-}" ] || read -ra host <<<"$PROSPECTRA_BUILD_ARGS"
  if ! { docker build -q "${host[@]}" -t "prospectra-api:$TAG" "$app/backend" && docker build -q "${host[@]}" -t "prospectra-web:$TAG" "$app/web"; }; then
    git -C "$app" checkout -q --detach "$before"
    die "Pembangunan gagal. Versi yang berjalan tidak diubah."
  fi
  say "Menyiapkan database"
  # Migrations only add things, so the previous version keeps working with them.
  if ! dc run --rm -T migrate; then
    git -C "$app" checkout -q --detach "$before"
    die "Migrasi gagal dan dibatalkan. Versi yang berjalan tidak diubah."
  fi
  say "Menjalankan"
  if dc up -d --wait --wait-timeout 180 && healthy; then
    sed -i '/^TAG=/d' "$conf" && echo "TAG=$TAG" >> "$conf"
    # Keep this version and the one before it.
    docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^prospectra-(api|web):' | grep -v -e ":$TAG$" -e ":${previous:-none}$" | xargs -r docker rmi >/dev/null || true
    echo "Prospectra $TAG berjalan."
    return
  fi
  dc logs --tail 40 api worker web >&2 || true
  [ -n "$previous" ] || die "Versi pertama tidak menjawab. Lihat log di atas."
  git -C "$app" checkout -q --detach "$before"
  TAG=$previous dc up -d --wait --wait-timeout 180
  die "Versi baru tidak menjawab, jadi versi $previous dijalankan lagi."
}
healthy() {
  local port
  port=$(setting API_PORT)
  # Forget the old worker's sign of life, so only the new one counts.
  dc exec -T redis redis-cli del prospectra:worker >/dev/null
  for _ in $(seq 20); do
    curl -fsS --max-time 5 "http://127.0.0.1:$port/v1/health/ready" >/dev/null 2>&1 && return
    sleep 3
  done
  return 1
}
main "$@"; exit
