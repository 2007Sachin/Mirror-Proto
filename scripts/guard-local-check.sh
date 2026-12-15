#!/usr/bin/env bash
# Synthetic local-only Durable Object test. No account, provider, or deployment is used.
set -euo pipefail
state_dir=$(mktemp -d)
log_file=$(mktemp)
guard_pid=''
cleanup() { if [[ -n "$guard_pid" ]]; then kill "$guard_pid" 2>/dev/null || true; fi; rm -rf "$state_dir"; rm -f "$log_file"; }
trap cleanup EXIT
start_guard() {
  WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler dev --config wrangler.guard-test.jsonc --local --ip 127.0.0.1 --port 8790 --persist-to "$state_dir" >"$log_file" 2>&1 &
  guard_pid=$!
  for _ in {1..30}; do if curl -s http://127.0.0.1:8790/ >/dev/null 2>&1; then return; fi; sleep 1; done
  cat "$log_file" >&2; return 1
}
start_guard
node scripts/guard-local-check.mjs first
kill "$guard_pid"; wait "$guard_pid" 2>/dev/null || true; guard_pid=''
start_guard
node scripts/guard-local-check.mjs second
