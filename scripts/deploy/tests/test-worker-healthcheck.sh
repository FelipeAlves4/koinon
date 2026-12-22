#!/usr/bin/env bash
# Regression test: the Celery worker accumulated zombie processes until it hit its
# pids limit. When Docker times a healthcheck out it kills only the shell; the
# `celery inspect` child is adopted by PID 1 (the Celery master), which never
# reaps processes it did not spawn. Runs the production worker service with real
# Docker and synthetic values only.
set -euo pipefail

REPO="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)"
WORK="$(mktemp -d)"
project="koinon-zombie-$$"
export KOINON_CONFIG_DIR="$WORK/config" KOINON_VERSION=zombietest00
unset KOINON_ENV KOINON_CORS_ALLOWED_ORIGINS RABBITMQ_DEFAULT_USER RABBITMQ_DEFAULT_PASS RABBITMQ_DEFAULT_VHOST

mkdir -p "$KOINON_CONFIG_DIR"
for name in production api frontend worker; do cp "$REPO/deploy/env/$name.env.example" "$KOINON_CONFIG_DIR/$name.env"; done
set_value() { sed -i "s|^$2=.*|$2=$3|" "$KOINON_CONFIG_DIR/$1"; }
set_value production.env KOINON_VERSION "$KOINON_VERSION"
set_value production.env NEXT_PUBLIC_SUPABASE_URL https://synthetic.supabase.co
set_value production.env NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY synthetic-key
set_value production.env REDIS_PASSWORD "$(printf 'a%.0s' {1..64})"
set_value production.env RABBITMQ_DEFAULT_PASS "$(printf 'b%.0s' {1..64})"

# Same broken probe as before the fix, forced to time out on every run.
cat > "$WORK/timeout.yml" <<'YAML'
services:
  worker:
    healthcheck:
      interval: 3s
      timeout: 1s
      start_period: 1s
YAML
cat > "$WORK/before.yml" <<'YAML'
services:
  worker:
    init: false
    healthcheck:
      test: ["CMD-SHELL", "celery -A app.celery_app.celery inspect ping --timeout=3 2>/dev/null | grep -q pong"]
YAML

compose() {
  docker compose -p "$project" --env-file "$KOINON_CONFIG_DIR/production.env" \
    -f "$REPO/docker-compose.production.yml" "$@"
}
cleanup() {
  compose down --volumes >/dev/null 2>&1 || true
  docker rmi -f "koinon/backend:$KOINON_VERSION" >/dev/null 2>&1 || true
  rm -rf -- "$WORK"
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; compose logs --no-color --tail 50 worker >&2 || true; exit 1; }
worker() { compose ps -q worker; }
# The slim image has no ps: read the process states from /proc.
zombies() { docker exec "$(worker)" sh -c "cat /proc/[0-9]*/stat 2>/dev/null | sed 's/.*) //' | grep -c '^Z' || true"; }

echo "1. production worker starts and its healthcheck passes"
# The worker reuses the backend image; only the api service builds it.
compose build api || fail "backend image did not build"
compose up -d --no-build --wait --wait-timeout 180 redis rabbitmq worker || fail "worker never became healthy"
[[ "$(docker inspect -f '{{.HostConfig.Init}}' "$(worker)")" == true ]] || fail "worker must run with init"

echo "2. an orphaned process is reaped"
docker exec "$(worker)" sh -c 'for i in 1 2 3 4 5; do (sleep 1 &); done'
sleep 4
[[ "$(zombies)" == 0 ]] || fail "orphans were left as zombies: $(zombies)"

echo "3. control: without the fix, timed-out healthchecks leave zombies"
compose -f "$WORK/before.yml" -f "$WORK/timeout.yml" up -d --no-deps --force-recreate worker
sleep 60
before="$(zombies)"
echo "   zombies without the fix: $before"
(( before > 0 )) || fail "the control did not reproduce the leak; this test proves nothing"

echo "4. with the fix, timed-out healthchecks leave none"
compose -f "$WORK/timeout.yml" up -d --no-deps --force-recreate worker
sleep 60
after="$(zombies)"
echo "   zombies with the fix: $after"
[[ "$after" == 0 ]] || fail "zombies with the fix: $after"

echo "5. without a broker the probe ends itself and leaves no process behind"
compose up -d --no-deps --force-recreate --wait --wait-timeout 180 worker || fail "worker did not recover"
probe="$(docker inspect -f '{{index .Config.Healthcheck.Test 1}}' "$(worker)")"
compose stop rabbitmq
started=$SECONDS
if docker exec "$(worker)" sh -c "$probe"; then fail "probe passed without a broker"; fi
elapsed=$((SECONDS - started))
echo "   probe failed after ${elapsed}s"
(( elapsed <= 14 )) || fail "probe outlived its own limit: ${elapsed}s"
left="$(docker exec "$(worker)" sh -c "cat /proc/[0-9]*/cmdline 2>/dev/null | tr '\0' ' ' | grep -o 'inspect ping -[d]' | wc -l")"
(( left == 0 )) || fail "probe processes left running: $left"

echo "PASS: worker healthcheck leaves no zombie or orphan"
