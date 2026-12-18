#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 EC2 server for Team Hub. Safe to run again.
# Run on the server:  sudo bash setup-server.sh <elastic-ip>
# Installs Node (checksum-verified), Caddy (HTTPS), MongoDB tools, age, rclone; creates the locked-down
# 'teamhub' service user, the systemd service and the daily backup timer. Never touches secrets.
set -euo pipefail
IP="${1:?usage: sudo bash setup-server.sh <elastic-ip>}"
[[ $IP =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "Not an IPv4 address: $IP" >&2; exit 1; }
HOST="${IP//./-}.sslip.io"   # free name that points at this IP, so HTTPS works without a domain
HERE="$(cd "$(dirname "$0")" && pwd)"
# Pinned Node.js release and its official SHA-256 fingerprints (from nodejs.org SHASUMS256.txt).
# To upgrade: change the version and both hashes together.
NODE_VERSION=v26.15.1
NODE_SHA256_arm64=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420
NODE_SHA256_x64=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae
export DEBIAN_FRONTEND=noninteractive

echo "== System updates (and automatic security updates from now on)"
apt-get update -q
apt-get -y -q upgrade
apt-get -y -q install ca-certificates curl gnupg xz-utils unattended-upgrades age rclone \
  debian-keyring debian-archive-keyring apt-transport-https
dpkg-reconfigure -f noninteractive unattended-upgrades
# Also Caddy, which faces the internet, and a 04:00 IST restart on nights when an update needs one.
cat > /etc/apt/apt.conf.d/52teamhub <<'APT'
Unattended-Upgrade::Origins-Pattern { "origin=cloudsmith/caddy/stable"; };
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "22:30";
APT

echo "== Node.js ${NODE_VERSION} (official build, pinned fingerprint)"
case "$(dpkg --print-architecture)" in amd64) NARCH=x64 ;; arm64) NARCH=arm64 ;; *) echo "Unsupported CPU" >&2; exit 1 ;; esac
HASH_VAR="NODE_SHA256_${NARCH}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
FILE="node-${NODE_VERSION}-linux-${NARCH}.tar.xz"
curl -fsSL "https://nodejs.org/dist/${NODE_VERSION}/${FILE}" -o "$TMP/$FILE"
echo "${!HASH_VAR}  $TMP/$FILE" | sha256sum -c -
rm -rf /opt/node && mkdir -p /opt/node && tar -xJf "$TMP/$FILE" -C /opt/node --strip-components=1
for b in node npm npx; do ln -sf "/opt/node/bin/$b" "/usr/local/bin/$b"; done
node --version

echo "== Caddy (automatic HTTPS) from the official repository"
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
echo "== MongoDB database tools (for backups) from the official repository"
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | gpg --batch --yes --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" \
  > /etc/apt/sources.list.d/mongodb-org-8.0.list
apt-get update -q
apt-get -y -q install caddy mongodb-database-tools

echo "== Service user and folders"
id teamhub &>/dev/null || useradd --system --home-dir /opt/teamhub --shell /usr/sbin/nologin teamhub
install -d -m 755 -o root -g root /opt/teamhub /opt/teamhub/releases
install -d -m 700 -o root -g root /etc/teamhub
# Non-secret settings. Secrets go in /etc/teamhub/secrets.env via `sudo teamhub-secrets` (run by the owner).
cat > /etc/teamhub/app.env <<ENV
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
APP_ORIGIN=https://${HOST}
TRUST_PROXY=1
ENV
chmod 600 /etc/teamhub/app.env

echo "== Programs, service and timers"
install -m 755 "$HERE/teamhub-release" "$HERE/teamhub-secrets" "$HERE/teamhub-backup" \
  "$HERE/teamhub-backup-setup" "$HERE/teamhub-restore-test" /usr/local/sbin/
install -m 644 "$HERE/teamhub.service" "$HERE/teamhub-backup.service" \
  "$HERE/teamhub-backup-failed.service" "$HERE/teamhub-backup.timer" /etc/systemd/system/
sed "s/__HOST__/${HOST}/" "$HERE/Caddyfile" > /etc/caddy/Caddyfile
install -d -o caddy -g caddy /var/log/caddy
systemctl daemon-reload
systemctl enable teamhub.service
systemctl reload-or-restart caddy

echo
[[ -f /var/run/reboot-required ]] && echo "A reboot is needed to finish system updates (bootstrap does this)."
echo "Done. The app will live at: https://${HOST}"
echo "Next: the owner runs   sudo teamhub-secrets   (MongoDB connection string), then the first deploy."
