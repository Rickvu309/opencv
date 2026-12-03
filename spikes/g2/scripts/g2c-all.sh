#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:=postgres://postgres:postgres@127.0.0.1:54330/postgres}"
export DATABASE_URL
OUT=out/g2c
mkdir -p "$OUT"
SEED="${SEED:-20261129}"
N="${N:-1000}"
fail=0
uptime > "$OUT/load-start.txt"

case_run() {
  local name="$1" expect="$2"; shift 2
  local flag=""
  [ "$expect" = violations ] && flag="--expect-violations"
  npx tsx g2c/src/cli.ts --seed "$SEED" "$@" $flag --out "$OUT/$name.json" > "$OUT/$name.txt" 2>&1
  local code=$?
  local verdict=ok
  [ $code -ne 0 ] && verdict=UNEXPECTED && fail=1
  printf '%-28s expect=%-10s exit=%d %s | %s\n' "$name" "$expect" "$code" "$verdict" "$(head -1 "$OUT/$name.txt")" | tee -a "$OUT/summary.txt"
}

: > "$OUT/summary.txt"
npx vitest run --config g2c/vitest.config.ts > "$OUT/vitest.txt" 2>&1 || { echo "vitest FAILED" | tee -a "$OUT/summary.txt"; fail=1; }
tail -4 "$OUT/vitest.txt" | tee -a "$OUT/summary.txt"
case_run literal-busy   clean      --rule literal --profile busy --sequences "$N"
case_run literal-idle   violations --rule literal --profile idle --sequences "$N"
case_run advance-busy   clean      --rule advance --profile busy --sequences "$N"
case_run advance-idle   clean      --rule advance --profile idle --sequences "$N"
for bug in stale-snapshots ignore-pending ignore-version ack-clobbers-pending; do
  case_run "mutant-$bug" violations --rule advance --profile idle --bug "$bug" --sequences 200
done
case_run mutant-no-gap-refetch violations --rule advance --profile busy --bug no-gap-refetch --sequences "$N"
case_run advance-idle-realtime clean --rule advance --profile idle --sequences 300 --realtime --concurrency 100
uptime > "$OUT/load-end.txt"
[ $fail -eq 0 ] && echo "G2C SUITE: every case matched its expectation" | tee -a "$OUT/summary.txt" || echo "G2C SUITE: a case did not match" | tee -a "$OUT/summary.txt"
exit $fail
