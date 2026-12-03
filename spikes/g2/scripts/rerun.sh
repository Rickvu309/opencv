#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.."
PG=g2c-pg-$$
docker run -d --rm --name "$PG" -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:54330:5432 postgres:17 > /dev/null
trap 'docker rm -f "$PG" > /dev/null 2>&1' EXIT
until docker exec "$PG" pg_isready -U postgres -h 127.0.0.1 > /dev/null 2>&1; do sleep 1; done
docker exec "$PG" postgres --version | tee out/g2c/postgres-version.txt
npm ci --no-audit --no-fund > /dev/null
status=0
bash scripts/g2b-bundle.sh > /dev/null || status=1
bash scripts/g2c-all.sh || status=1
if [ "${G2B:-0}" = 1 ]; then
  npx playwright install chromium > /dev/null
  bash scripts/g2b-all.sh || status=1
fi
exit $status
