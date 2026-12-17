#!/usr/bin/env bash
# Disposable check of the WhatsApp deploy and rollback wiring, synthetic values only.
set -euo pipefail
REPO="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
export KOINON_CONFIG_DIR="$WORK/config" KOINON_DOCKER_MODE=direct
export KOINON_VERSION=composetest00
unset KOINON_ENV KOINON_CORS_ALLOWED_ORIGINS RABBITMQ_DEFAULT_USER RABBITMQ_DEFAULT_PASS RABBITMQ_DEFAULT_VHOST
mkdir -p "$KOINON_CONFIG_DIR" "$WORK/secrets"
chmod 700 "$WORK/secrets"
printf 'synthetic-ca\n' > "$WORK/secrets/ca.crt"
chmod 444 "$WORK/secrets/ca.crt"

set_value() { sed -i "s|^$2=.*|$2=$3|" "$KOINON_CONFIG_DIR/$1"; }
for name in production api frontend worker whatsapp-worker; do cp "$REPO/deploy/env/$name.env.example" "$KOINON_CONFIG_DIR/$name.env"; done
chmod 600 "$KOINON_CONFIG_DIR"/*.env
set_value production.env KOINON_DOCKER_MODE direct
set_value production.env KOINON_VERSION "$KOINON_VERSION"
set_value production.env NEXT_PUBLIC_SUPABASE_URL https://synthetic.supabase.co
set_value production.env NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY synthetic-key
set_value production.env REDIS_PASSWORD "$(printf 'a%.0s' {1..64})"
set_value production.env RABBITMQ_DEFAULT_PASS "$(printf 'b%.0s' {1..64})"
set_value api.env SUPABASE_URL https://synthetic.supabase.co
set_value api.env SUPABASE_PUBLISHABLE_KEY synthetic-key
set_value api.env SUPABASE_JWT_ISSUER https://synthetic.supabase.co/auth/v1

refused() { if bash "$REPO/scripts/deploy/check-config.sh"; then echo "expected refusal: $1" >&2; exit 1; fi; }
# Consume the complete Compose output before grep -q; a closed pipe can fail
# a healthy producer under pipefail (and previously made negative checks ambiguous).
services() { (source "$REPO/scripts/deploy/common.sh"; compose config --services); }
services_without_whatsapp() { (export KOINON_WHATSAPP_SUPPORTED=false; services); }

echo "1. disabled by default: no dispatch worker"
bash "$REPO/scripts/deploy/check-config.sh"
service_list="$(services)"
if grep -qx worker-whatsapp <<< "$service_list"; then echo "unexpected dispatch worker" >&2; exit 1; fi

echo "2. messaging without the dispatch opt-in is refused"
set_value api.env KOINON_WHATSAPP_MESSAGING_ENABLED true
refused "api flag alone"

echo "3. complete mock configuration"
set_value production.env KOINON_WHATSAPP_DISPATCH true
set_value production.env KOINON_DB_CA_HOST_FILE "$WORK/secrets/ca.crt"
dsn='postgresql://gateway:synthetic@db.example:5432/postgres?sslmode=verify-full\&sslrootcert=/run/secrets/db_ca'
set_value api.env KOINON_WHATSAPP_DATABASE_URL "$dsn"
set_value api.env WHATSAPP_APP_SECRET synthetic-app-secret
set_value frontend.env KOINON_WHATSAPP_MESSAGING_ENABLED true
set_value frontend.env WHATSAPP_APP_SECRET synthetic-app-secret
set_value frontend.env WHATSAPP_WEBHOOK_VERIFY_TOKEN synthetic-verify-token
set_value whatsapp-worker.env KOINON_WHATSAPP_MESSAGING_ENABLED true
set_value whatsapp-worker.env KOINON_WHATSAPP_DATABASE_URL "$dsn"
set_value whatsapp-worker.env KOINON_WHATSAPP_CREDENTIAL_KEY "$(head -c 32 /dev/zero | base64 | tr '+/' '-_')"
bash "$REPO/scripts/deploy/check-config.sh"
service_list="$(services)"
grep -qx worker-whatsapp <<< "$service_list"

echo "4. real sending needs its own opt-in"
set_value whatsapp-worker.env KOINON_WHATSAPP_PROVIDER cloud
refused "cloud provider without opt-in"
set_value whatsapp-worker.env KOINON_WHATSAPP_PROVIDER mock

echo "5. topology and secrets"
(source "$REPO/scripts/deploy/common.sh"; compose config --format json) |
  python3 "$REPO/scripts/deploy/tests/test-whatsapp-compose.py"

echo "6. a rollback to a revision without the worker drops the override"
service_list="$(services_without_whatsapp)"
if grep -qx worker-whatsapp <<< "$service_list"; then echo "override kept" >&2; exit 1; fi

echo "7. the operator command and the CA are available in the dispatch container"
(
  source "$REPO/scripts/deploy/common.sh"
  compose build api
  compose run --rm --no-deps -T worker-whatsapp sh -c 'test -r /run/secrets/db_ca && flask --app app:create_app whatsapp --help'
  compose down --remove-orphans
)
echo "WhatsApp deploy configuration checks passed."
