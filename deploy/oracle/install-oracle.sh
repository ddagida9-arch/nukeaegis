#!/usr/bin/env bash
# NUKE AEGIS 2.0 — one-time setup of the Oracle Cloud Always Free helper server (Ubuntu 22.04/24.04, ARM64 or x86-64).
#   sudo API_DOMAIN=api.example.com PAGES_ORIGIN=https://nuke-aegis.pages.dev ADMIN_EMAIL=ops@example.com \
#        bash deploy/oracle/install-oracle.sh
# Before running: in the OCI console create ONLY "Always Free-eligible" resources (shape VM.Standard.A1.Flex within the
# free allowance, boot volume within the 200 GB total), open TCP 80/443 in the VCN security list, and point the
# API_DOMAIN DNS A record at the instance's public IP. This script never creates cloud resources.
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$(pwd)
: "${API_DOMAIN:?API_DOMAIN=api.example.com 를 지정하세요}"
PAGES_ORIGIN=${PAGES_ORIGIN:-https://nuke-aegis.pages.dev}
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@example.com}
[ "$(id -u)" = 0 ] || { echo "sudo로 실행하세요"; exit 1; }
echo "[1/6] architecture: $(uname -m)"

echo "[2/6] Docker"
if ! command -v docker >/dev/null; then
  apt-get update && apt-get install -y docker.io docker-compose-v2 git cron
  systemctl enable --now docker
fi
docker compose version

echo "[3/6] host firewall (Oracle Ubuntu images reject everything but SSH by default)"
if command -v iptables >/dev/null && iptables -S INPUT | grep -q REJECT; then
  for p in 80 443; do iptables -C INPUT -p tcp --dport $p -j ACCEPT 2>/dev/null || iptables -I INPUT 5 -p tcp --dport $p -j ACCEPT; done
  iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT
  command -v netfilter-persistent >/dev/null && netfilter-persistent save || true
fi

echo "[4/6] 2 GB swap (image builds on a small VM)"
if ! swapon --show | grep -q /swapfile; then fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi

echo "[5/6] .env (secrets generated here, shown once)"
if [ ! -f .env ]; then
  cp .env.example .env
  rnd() { openssl rand -base64 36 | tr -d '/+=' | head -c "$1"; }
  ADMIN_PASSWORD=$(rnd 20)
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rnd 32)|; s|^SECRET_KEY=.*|SECRET_KEY=$(rnd 48)|; s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PASSWORD}|; s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=${ADMIN_EMAIL}|" .env
  sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=${PAGES_ORIGIN},https://${API_DOMAIN}|; s|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=${PAGES_ORIGIN}|; s|^ADMIN_REQUIRE_2FA=.*|ADMIN_REQUIRE_2FA=true|" .env
  printf '\nAPI_DOMAIN=%s\nPAGES_ORIGIN=%s\n' "$API_DOMAIN" "$PAGES_ORIGIN" >> .env
  chmod 600 .env
  echo "  관리자 계정: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}   ← 지금 기록하고, 첫 로그인 후 바꾸세요 (다시 표시되지 않습니다)"
else
  echo "  .env exists — kept"
fi

echo "[6/6] start (first build 10–25 min on 2 OCPU)"
deploy/oracle/aegis.sh up -d --build
for i in $(seq 1 60); do
  if curl -fsS "https://${API_DOMAIN}/api/health" >/dev/null 2>&1 || docker compose --env-file .env -f deploy/oracle/docker-compose.oracle.yml exec -T api python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health',timeout=4)" >/dev/null 2>&1; then echo "  /api/health OK"; break; fi
  sleep 10
done

# daily database backup 03:30 KST-equivalent server time, kept 14 days (deploy/oracle/backup.sh)
( crontab -l 2>/dev/null | grep -v nuke-aegis-backup; echo "30 3 * * * ${ROOT}/deploy/oracle/backup.sh >> /var/log/nuke-aegis-backup.log 2>&1 # nuke-aegis-backup" ) | crontab -
echo "done. 확인: https://${API_DOMAIN}/api/health · Cloudflare Pages의 aegis-config.js apiBase에 https://${API_DOMAIN} 입력"
