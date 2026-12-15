#!/usr/bin/env bash
# Exercise the checked-in homologation Compose overlays and operator entry point with real Docker.
set -Eeuo pipefail
: "${GITHUB_ACTIONS:?CI only}"
command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }
docker compose version >/dev/null

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TMP="$(mktemp -d "${RUNNER_TEMP:-/tmp}/wa-campaign-docker.XXXXXX")"
ROOT="$TMP/hml"
mkdir -p "$ROOT"
PROJECT=koinon-hml
VERSION="$(git -C "$REPO" rev-parse --short=12 HEAD)"
WORKTREE=0

cleanup() {
  local status=$?
  set +e
  if [ -f "$ROOT/app/deploy/homologation/compose.yaml" ]; then
    if [ "$status" -ne 0 ]; then
      echo "--- campaign runtime logs (synthetic CI only) ---" >&2
      docker inspect -f '{{json .State.Health}}' "$PROJECT-campaign-worker-1" 2>&1 >&2
      docker logs "$PROJECT-campaign-worker-1" 2>&1 | tail -n 80 >&2
      docker compose --project-name "$PROJECT" --project-directory "$ROOT/app/deploy/homologation" \
        --file "$ROOT/app/deploy/homologation/compose.yaml" --file "$ROOT/app/deploy/homologation/compose.wa-lab.yaml" \
        --file "$ROOT/app/deploy/homologation/compose.wa-campaigns.yaml" \
        --env-file "$ROOT/config/hml.env" --env-file "$ROOT/config/wa-lab.env" --env-file "$ROOT/config/wa-campaigns.env" \
        logs --no-color campaign-broker campaign-results campaign-worker campaign-scheduler wa-gw 2>&1 | tail -n 160 >&2
    fi
    docker compose --project-name "$PROJECT" --project-directory "$ROOT/app/deploy/homologation" \
      --file "$ROOT/app/deploy/homologation/compose.yaml" --env-file "$ROOT/config/hml.env" \
      down --remove-orphans >/dev/null 2>&1
  fi
  if [ "$WORKTREE" = 1 ]; then git -C "$REPO" worktree remove --force "$ROOT/app" >/dev/null 2>&1; fi
  rm -rf -- "$TMP"
  return "$status"
}
trap cleanup EXIT

git -C "$REPO" worktree add --detach "$ROOT/app" HEAD >/dev/null
WORKTREE=1
mkdir -p "$ROOT/config" "$ROOT/state"
cat > "$ROOT/config/hml.env" <<'ENV'
HML_EDGE_PORT=18081
HML_BIND_ADDR=127.0.0.1
HML_APP_ORIGIN=http://localhost:3000
HML_SUPABASE_URL=https://hml-supabase.internal
HML_DB_PASSWORD=ci_db_password_do_not_use
HML_JWT_SECRET=ci_jwt_secret_abcdefghijklmnopqrstuvwxyz123456
HML_JWT_KEYS={}
HML_JWKS={}
HML_ANON_KEY=ci_anon_key
HML_SERVICE_KEY=ci_service_key
HML_CENTER_DB_PASSWORD=ci_center_password
HML_MEMORY_SECRET=ci_memory_secret_abcdefghijklmnopqrstuvwxyz
HML_TELEMETRY_SECRET=ci_telemetry_secret_abcdefghijklmnopqrstuvwxyz
HML_IDEMPOTENCY_SECRET=ci_idempotency_secret_abcdefghijklmnopqrstuvwxyz
HML_E2E_PASSWORD=ci_e2e_password
HML_TRUSTED_PROXY_COUNT=1
ENV
cat > "$ROOT/config/wa-lab.env" <<'ENV'
HML_WA_LAB_CONTAINER=synthetic-evolution-not-started
HML_WA_EVOLUTION_ORIGIN=http://evolution-lab:8080
HML_WA_EVOLUTION_API_KEY=ci_evolution_api_key_123456
HML_WA_WEBHOOK_SECRET=ci_webhook_secret_abcdefghijklmnopqrstuvwxyz
ENV
cat > "$ROOT/config/wa-campaigns.env" <<'ENV'
HML_WA_CAMPAIGN_BROKER_PASSWORD=ci_campaign_broker_password_abcdefghijklmnopqrstuvwxyz
ENV
chmod 600 "$ROOT/config/wa-campaigns.env"

HML_DIR="$ROOT/app/deploy/homologation"
dc() {
  HML_VERSION="$VERSION" docker compose --project-name "$PROJECT" --project-directory "$HML_DIR" \
    --file "$HML_DIR/compose.yaml" --env-file "$ROOT/config/hml.env" "$@"
}
dc_lab() {
  HML_VERSION="$VERSION" docker compose --project-name "$PROJECT" --project-directory "$HML_DIR" \
    --file "$HML_DIR/compose.yaml" --file "$HML_DIR/compose.wa-lab.yaml" \
    --env-file "$ROOT/config/hml.env" --env-file "$ROOT/config/wa-lab.env" "$@"
}

# Render the exact campaign stack and verify every tmpfs target plus its retained hardening options.
dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" \
  config --format json > "$TMP/homologation.json"
python3 - "$TMP/homologation.json" <<'PY'
import json, sys
c=json.load(open(sys.argv[1], encoding="utf-8"))
for name in ("campaign-broker", "campaign-results", "campaign-worker", "campaign-scheduler", "wa-gw"):
    service=c["services"][name]
    mounts=service.get("tmpfs", []) or []
    if isinstance(mounts, dict): mounts=[{"target":k, "options":v} for k,v in mounts.items()]
    assert mounts, f"{name}: expected hardened tmpfs"
    for mount in mounts:
        if isinstance(mount, str): path, _, options=mount.partition(":")
        else:
            path=mount.get("target", "")
            options=mount.get("options", "")
            if isinstance(options, list): options=",".join(options)
        assert path.startswith("/"), f"{name}: non-absolute rendered tmpfs target {mount!r}"
        assert all(flag in options for flag in ("rw", "noexec", "nosuid")), f"{name}:{path}: lost tmpfs hardening ({options})"
assert "mode=0770" in str(c["services"]["campaign-broker"].get("tmpfs")), "RabbitMQ data tmpfs permissions changed"
print("PASS rendered campaign Compose tmpfs targets are absolute and retain security options")
PY

# Reuse one approved-version API/frontend build; worker, scheduler, and subsequent `on` reuse it with --no-build.
dc up -d --wait --wait-timeout 180 db edge
dc --profile tools run --rm -T pki-export
dc build api web
dc up -d --no-build --wait --wait-timeout 180 api web
dc_lab up -d --no-build --wait --wait-timeout 180 api wa-gw
[ "$(dc exec -T web printenv MEMBER_DAILY_SCRIPTURE_ENABLED | tr -d '\r')" = false ] \
  || { echo "base HML must keep the daily scripture feature disabled unless explicitly approved" >&2; exit 1; }
[ "$(dc exec -T web printenv SCRIPTURE_LICENSE_APPROVED | tr -d '\r')" = false ] \
  || { echo "base HML must keep the Scripture license gate disabled unless explicitly approved" >&2; exit 1; }
[ "$(dc exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED | tr -d '\r')" = false ] \
  || { echo "base web unexpectedly has campaign drafts enabled" >&2; exit 1; }

# Call the production operator script from the clean, identity-checked worktree.
run_operator() {
  env -u COMPOSE_PROJECT_NAME -u COMPOSE_FILE -u COMPOSE_PATH_SEPARATOR -u COMPOSE_PROFILES \
    -u COMPOSE_ENV_FILES -u HML_WA_LAB -u HML_WA_META -u HML_WA_CAMPAIGNS \
    HML_ROOT="$ROOT" bash "$HML_DIR/wa-campaigns.sh" "$1"
}
run_operator check

# Simulate the reported partial startup (broker exists, remaining runtime is absent); on recovers without rebuilding.
dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" \
  up -d --no-build --wait --wait-timeout 90 campaign-broker
run_operator on
run_operator status
[ "$(dc exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED | tr -d '\r')" = true ] \
  || { echo "campaign operator did not apply the draft-enabled web overlay" >&2; exit 1; }

for svc in campaign-broker campaign-results campaign-worker campaign-scheduler wa-gw; do
  id="$(dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" ps -q "$svc")"
  [ -n "$id" ] || { echo "missing real container: $svc" >&2; exit 1; }
  [ "$(docker inspect -f '{{.State.Status}}' "$id")" = running ] || { echo "$svc is not running" >&2; exit 1; }
done
dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" exec -T campaign-broker rabbitmq-diagnostics -q ping
redis_ping="$(dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" exec -T campaign-results redis-cli ping)"
[ "$redis_ping" = PONG ] || { echo "Redis ping failed: $redis_ping" >&2; exit 1; }
worker_ping="$(dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" \
  exec -T campaign-worker celery -A app.celery_app.celery inspect ping --timeout=20)"
grep -qi pong <<< "$worker_ping" || { echo "Celery worker ping failed: $worker_ping" >&2; exit 1; }
dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" \
  exec -T campaign-worker python -c "from app.celery_app import beat_schedule; assert 'whatsapp-evolution-campaign-dispatch' in beat_schedule"
dc_lab --file "$HML_DIR/compose.wa-campaigns.yaml" --env-file "$ROOT/config/wa-campaigns.env" exec -T wa-gw wget -q --spider http://127.0.0.1:9001/healthz
echo "PASS real RabbitMQ, Redis, Celery worker, Beat, and Evolution gateway containers"

volumes_before="$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT" | sort)"
run_operator off
volumes_after="$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT" | sort)"
[ "$volumes_before" = "$volumes_after" ] || { echo "campaign off changed the base volume set" >&2; exit 1; }
echo "PASS real wa-campaigns.sh check/on/status/off and recovery from partial startup; no volumes removed"

# Render the production overlay with synthetic values and a disposable base carrying its declared dependencies.
mkdir -p "$ROOT/config/prod"
for f in evolution-campaign-api.env evolution-campaign-worker.env evolution-campaign-scheduler.env; do : > "$ROOT/config/prod/$f"; chmod 600 "$ROOT/config/prod/$f"; done
: > "$ROOT/config/prod/db-ca.crt"
cat > "$TMP/prod.env" <<ENV
KOINON_CONFIG_DIR=$ROOT/config/prod
KOINON_VERSION=$VERSION
KOINON_CORS_ALLOWED_ORIGINS=https://salmo23.tech
REDIS_PASSWORD=ci_redis_password
RABBITMQ_DEFAULT_USER=ci_user
RABBITMQ_DEFAULT_PASS=ci_broker_password
RABBITMQ_DEFAULT_VHOST=campaigns
KOINON_DB_CA_HOST_FILE=$ROOT/config/prod/db-ca.crt
ENV
cat > "$TMP/prod-base.yaml" <<'YAML'
services:
  api: {image: busybox:1.36}
  redis: {image: redis:7.4-alpine}
  rabbitmq: {image: rabbitmq:4.1-alpine}
networks:
  ingress: {}
  frontend_api: {}
  services: {}
  egress: {}
YAML
docker compose --project-name production-overlay-check --file "$TMP/prod-base.yaml" \
  --file "$REPO/deploy/production/docker-compose.evolution-campaigns.example.yml" \
  --env-file "$TMP/prod.env" config --format json > "$TMP/production.json"
python3 - "$TMP/production.json" <<'PY'
import json, sys
c=json.load(open(sys.argv[1], encoding="utf-8"))
for name in ("worker-whatsapp-evolution", "worker-evolution-scheduler", "evolution-gateway"):
    service=c["services"][name]
    for mount in service.get("tmpfs", []):
        if isinstance(mount,str):
            path, _, options=mount.partition(":")
        else:
            path=mount.get("target","")
            options=mount.get("options", "")
            if isinstance(options, list): options=",".join(options)
        assert path.startswith("/"), f"production {name}: non-absolute tmpfs target: {mount!r}"
        assert all(flag in options for flag in ("rw", "noexec", "nosuid")), f"production {name}:{path}: tmpfs security options changed ({options})"
    assert service.get("read_only") is True and "ALL" in service.get("cap_drop",[])
    assert "no-new-privileges:true" in service.get("security_opt",[])
print("PASS rendered production overlay tmpfs targets and container hardening")
PY
