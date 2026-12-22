#!/usr/bin/env bash
# Builds a release from the main branch and switches to it atomically.
# Run as the deploy user with sudo rights for systemctl. Usage: ops/deploy.sh [git-ref]
set -euo pipefail
# Use the private Node.js 24 of a coexist install when present.
if [ -x /opt/devanira/node/bin/node ]; then export PATH=/opt/devanira/node/bin:$PATH; fi
ref=${1:-main}
root=/srv/devanira
release=$root/releases/$(date -u +%Y%m%d%H%M%S)
git clone --quiet --depth 1 --branch "$ref" https://github.com/okta0marcelino-sketch/Devanira.git "$release"
cd "$release"
npm ci --no-audit --no-fund
npm run build
mkdir -p .next/cache
sudo chown -R devanira-web:devanira-web .next/cache
chmod -R o+rX "$release"
previous=$(readlink -f "$root/current" || true)
ln -sfn "$release" "$root/current.new" && mv -T "$root/current.new" "$root/current"
# Keep the service units in step with the release.
sudo install -m 644 ops/devanira-web.service ops/devanira-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
restarted=$SECONDS
sudo systemctl restart devanira-web devanira-worker
sleep 3
# The domain defaults to APP_ORIGIN in web.env, so a plain "bash ops/deploy.sh" works.
domain=${DEVANIRA_DOMAIN:-$(sed -n 's#^APP_ORIGIN=https://##p' /etc/devanira/web.env 2>/dev/null || true)}
[ -n "$domain" ] || { echo "Set DEVANIRA_DOMAIN or APP_ORIGIN in /etc/devanira/web.env" >&2; exit 1; }
# A release counts only when the site, the database and the worker all answer.
# The worker's heartbeat must be newer than the restart, or it is the old worker's.
healthy=""
for _ in $(seq 20); do
  age=$(curl -fsS "https://$domain/api/v1/health" 2>/dev/null |
    sed -n 's/.*"workerAgeSeconds":\([0-9][0-9]*\).*/\1/p' || true)
  if curl -fsS -o /dev/null "https://$domain/" &&
    [ -n "$age" ] && [ "$age" -lt $((SECONDS - restarted)) ]; then
    healthy=1
    break
  fi
  sleep 3
done
if [ -z "$healthy" ]; then
  echo "Health check failed. Rolling back to $previous" >&2
  [ -n "$previous" ] && ln -sfn "$previous" "$root/current" && sudo systemctl restart devanira-web devanira-worker
  exit 1
fi
# Keep the five newest releases.
ls -1dt "$root"/releases/* | tail -n +6 | xargs -r rm -rf
echo "Deployed $(git rev-parse --short HEAD) to $release"
