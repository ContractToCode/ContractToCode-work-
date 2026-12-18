#!/usr/bin/env bash
# Ship the current commit to the server.  Usage (Git Bash):  deploy/deploy.sh <elastic-ip> <path-to-key.pem>
# Packs ONLY committed files (git archive: no .env files, no local secrets) plus the built client.
set -euo pipefail
IP="${1:?usage: deploy/deploy.sh <elastic-ip> <path-to-key.pem>}"
KEY="${2:?path to the .pem key}"
cd "$(dirname "$0")/.."
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || { echo "Commit your changes first." >&2; exit 1; }
SHA="$(git rev-parse --short=12 HEAD)"
SSH=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15)

npm run build
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
git archive --format=tar -o "$TMP/app.tar" HEAD
tar -rf "$TMP/app.tar" client/dist
gzip -9 "$TMP/app.tar"
echo "Package: $(du -h "$TMP/app.tar.gz" | cut -f1)  ($SHA)"

scp "${SSH[@]}" "$TMP/app.tar.gz" "ubuntu@${IP}:/tmp/teamhub-${SHA}.tar.gz"
ssh "${SSH[@]}" "ubuntu@${IP}" "sudo /usr/local/sbin/teamhub-release /tmp/teamhub-${SHA}.tar.gz ${SHA}"
echo "Live at https://${IP//./-}.sslip.io"
