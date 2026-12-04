#!/usr/bin/env bash
# NUKE AEGIS — full edition install on a fresh Ubuntu 22.04/24.04 server (VPS / cloud VM).
#   sudo bash deploy/install-ubuntu.sh            # asks for domain + e-mail
#   sudo DOMAIN=aegis.example.com EMAIL=ops@example.com bash deploy/install-ubuntu.sh
# What it does: installs Docker, writes .env with random secrets (only if .env does not exist yet),
# gets a Let's Encrypt certificate (or a self-signed one with DOMAIN=localhost), builds and starts
# db · redis · api · worker · web · nginx, waits for /api/health, and sets up certificate renewal.
set -euo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"

[ "$(id -u)" -eq 0 ] || { echo "root 권한으로 실행하세요: sudo bash deploy/install-ubuntu.sh"; exit 1; }
DOMAIN="${DOMAIN:-}"; EMAIL="${EMAIL:-}"
[ -n "$DOMAIN" ] || read -rp "도메인 (예: aegis.example.com, 시험용은 localhost): " DOMAIN
[ -n "$EMAIL" ] || read -rp "관리자 이메일 (인증서·관리자 계정·Nominatim 연락처): " EMAIL
[[ "$EMAIL" == *@* ]] || { echo "이메일 형식이 아닙니다."; exit 1; }

echo "== 1/6 Docker 설치 확인"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y ca-certificates curl
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null

echo "== 2/6 .env 작성"
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }
if [ ! -f .env ]; then
  ADMIN_PW="$(rand 20)"
  sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rand 32)|" \
      -e "s|^SECRET_KEY=.*|SECRET_KEY=$(rand 64)|" \
      -e "s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=${EMAIL}|" \
      -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PW}|" \
      -e "s|^NOMINATIM_CONTACT_EMAIL=.*|NOMINATIM_CONTACT_EMAIL=${EMAIL}|" \
      -e "s|^SITE_URL=.*|SITE_URL=https://${DOMAIN}|" \
      -e "s|^CORS_ORIGINS=.*|CORS_ORIGINS=https://${DOMAIN}|" \
      -e "s|^USER_AGENT=.*|USER_AGENT=NUKE-AEGIS/1.0 (+https://${DOMAIN}; ${EMAIL})|" \
      -e "s|^NEXT_PUBLIC_CESIUM_ION_TOKEN=replace_with_your_cesium_ion_token|NEXT_PUBLIC_CESIUM_ION_TOKEN=|" \
      .env.example > .env
  chmod 600 .env
  echo "   관리자 계정: ${EMAIL} / ${ADMIN_PW}   (첫 로그인 후 바꾸세요. 이 화면에만 한 번 표시됩니다)"
else
  echo "   기존 .env를 그대로 사용합니다."
fi

echo "== 3/6 HTTPS 인증서"
mkdir -p deploy/certs
if [ "$DOMAIN" = "localhost" ]; then
  [ -f deploy/certs/fullchain.pem ] || openssl req -x509 -nodes -newkey rsa:2048 -days 365 -subj "/CN=localhost" \
    -keyout deploy/certs/privkey.pem -out deploy/certs/fullchain.pem
else
  command -v certbot >/dev/null 2>&1 || { apt-get update -y && apt-get install -y certbot; }
  docker compose stop nginx >/dev/null 2>&1 || true     # port 80 must be free for the standalone check
  certbot certonly --standalone --non-interactive --agree-tos -m "$EMAIL" -d "$DOMAIN"
  cp -L "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" "/etc/letsencrypt/live/${DOMAIN}/privkey.pem" deploy/certs/
  # renewal twice a day; nginx is stopped only for the few seconds of the check
  cat > /etc/cron.d/nuke-aegis-cert <<CRON
17 3,15 * * * root certbot renew --quiet --pre-hook "cd ${APP_DIR} && docker compose stop nginx" --post-hook "cp -L /etc/letsencrypt/live/${DOMAIN}/*.pem ${APP_DIR}/deploy/certs/ && cd ${APP_DIR} && docker compose start nginx"
CRON
fi
chmod 600 deploy/certs/privkey.pem

echo "== 4/6 빌드·실행 (처음에는 10~20분 걸립니다)"
docker compose up -d --build

echo "== 5/6 상태 확인"
for i in $(seq 1 60); do
  if docker compose exec -T api python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8000/api/health',timeout=5).status==200 else 1)" >/dev/null 2>&1; then
    echo "   API 정상"; break
  fi
  sleep 5
  [ "$i" -eq 60 ] && { echo "   API가 5분 안에 준비되지 않았습니다: docker compose logs api"; exit 1; }
done
docker compose ps

echo "== 6/6 완료"
echo "   https://${DOMAIN}/          핵재난 시뮬레이터"
echo "   https://${DOMAIN}/monitor   통합 상황실   (관리: /monitor/admin)"
echo "   지도 토큰: public/aegis-config.js에 넣고 docker compose restart web"
