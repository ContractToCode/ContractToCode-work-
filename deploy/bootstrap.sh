#!/usr/bin/env bash
# First-time server setup from this computer.  Usage (Git Bash):  deploy/bootstrap.sh <elastic-ip> <path-to-key.pem>
set -euo pipefail
IP="${1:?usage: deploy/bootstrap.sh <elastic-ip> <path-to-key.pem>}"
KEY="${2:?path to the .pem key}"
cd "$(dirname "$0")"
SSH=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15)
# Copy with Unix line endings whatever this computer uses (Windows editors may add CR, which breaks bash).
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
for f in server/*; do sed 's/\r$//' "$f" > "$STAGE/$(basename "$f")"; done
ssh "${SSH[@]}" "ubuntu@${IP}" 'rm -rf /tmp/teamhub-setup && mkdir -p /tmp/teamhub-setup'
scp "${SSH[@]}" "$STAGE"/* "ubuntu@${IP}:/tmp/teamhub-setup/"
ssh "${SSH[@]}" "ubuntu@${IP}" "sudo bash /tmp/teamhub-setup/setup-server.sh ${IP} && rm -rf /tmp/teamhub-setup"
# Finish kernel/security updates with one reboot (takes about a minute).
ssh "${SSH[@]}" "ubuntu@${IP}" '[ -f /var/run/reboot-required ] && sudo systemctl reboot || true'
