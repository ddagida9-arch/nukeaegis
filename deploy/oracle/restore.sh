#!/usr/bin/env bash
# Restore a backup made by backup.sh into the running database (replaces existing objects).
#   deploy/oracle/restore.sh backups/kgdi-20261124-0330.dump
set -euo pipefail
cd "$(dirname "$0")"
f=${1:?backup file (deploy/oracle/backups/…dump)}
[ -f "$f" ] || { echo "no such file: $f"; exit 1; }
read -r -p "이 백업으로 데이터베이스를 덮어씁니다 ($f). 계속하려면 yes 입력: " ok
[ "$ok" = yes ] || exit 1
./aegis.sh stop api worker
./aegis.sh exec -T db pg_restore -U kgdi -d kgdi --clean --if-exists --no-owner "/backups/$(basename "$f")"
./aegis.sh start api worker
echo "restored $f"
