#!/usr/bin/env bash
# Measures the real AI answers with eight fixed cases, as the worker's account
# and with the worker's settings. Commands need no Shift key, for consoles that
# drop it. Usage, as root:
#   bash ops/eval.sh             shows models and the highest cost, sends nothing
#   bash ops/eval.sh jalankan    asks the model and spends from the Kilatin balance
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Jalankan sebagai root." >&2; exit 1; }
spend=no
case "${1:-}" in
  "") ;;
  jalankan) spend=yes ;;
  *) echo "Pilihan tidak dikenal: $1. Pakai: bash ops/eval.sh jalankan" >&2; exit 1 ;;
esac
[ -f /srv/devanira/current/evals/live.ts ] ||
  { echo "Pasang versi terbaru dulu: bash ops/deploy.sh" >&2; exit 1; }
systemctl is-active --quiet devanira-worker ||
  { echo "Worker tidak berjalan: systemctl start devanira-worker" >&2; exit 1; }
status=0
systemd-run --quiet --pipe --wait --collect \
  -p User=devanira-worker -p Group=devanira-worker -p NoNewPrivileges=yes \
  -p WorkingDirectory=/srv/devanira/current \
  -p EnvironmentFile=/etc/devanira/worker.env \
  -E PATH=/opt/devanira/node/bin:/usr/local/bin:/usr/bin:/bin \
  -E EVAL_SPEND=$spend \
  /usr/bin/env node --import tsx evals/run.ts --live || status=$?
if [ $spend = no ] && [ $status = 0 ]; then
  echo "Untuk menjalankan: bash ops/eval.sh jalankan"
fi
exit $status
