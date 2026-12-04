#!/usr/bin/env bash
# Daily PostgreSQL backup of the helper server (custom format, compressed), kept KEEP_DAYS days in deploy/oracle/backups.
# Optional off-site copy: set RCLONE_REMOTE (e.g. "oci:nuke-aegis-backups") after configuring rclone — use a free-tier
# bucket and check its quota in the console. Restore: deploy/oracle/restore.sh <file>.
set -euo pipefail
cd "$(dirname "$0")"
KEEP_DAYS=${KEEP_DAYS:-14}
mkdir -p backups
f="kgdi-$(date +%Y%m%d-%H%M).dump"
./aegis.sh exec -T db pg_dump -U kgdi -d kgdi -Fc -Z 6 -f "/backups/$f"
size=$(stat -c %s "backups/$f")
[ "$size" -gt 1000 ] || { echo "backup too small ($size bytes) — check the database"; exit 1; }
find backups -name 'kgdi-*.dump' -mtime +"$KEEP_DAYS" -delete
if [ -n "${RCLONE_REMOTE:-}" ] && command -v rclone >/dev/null; then rclone copy "backups/$f" "$RCLONE_REMOTE" --no-traverse; fi
echo "$(date -Is) backup ok: $f ($size bytes)"
