#!/usr/bin/env bash
# docker compose wrapper for the Oracle helper server: always uses the project .env (secrets) and this compose file.
set -euo pipefail
cd "$(dirname "$0")"
exec docker compose --env-file ../../.env -f docker-compose.oracle.yml "$@"
