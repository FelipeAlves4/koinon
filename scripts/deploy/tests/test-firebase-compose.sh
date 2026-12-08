#!/usr/bin/env bash
# Disposable check of the deploy configuration with synthetic values only.
set -euo pipefail
REPO="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
export KOINON_CONFIG_DIR="$WORK/config" KOINON_DOCKER_MODE=direct
export KOINON_VERSION=composetest00
# The job environment must not override the synthetic env files.
unset KOINON_ENV KOINON_CORS_ALLOWED_ORIGINS RABBITMQ_DEFAULT_USER RABBITMQ_DEFAULT_PASS RABBITMQ_DEFAULT_VHOST
mkdir -p "$KOINON_CONFIG_DIR" "$WORK/secrets"
chmod 700 "$WORK/secrets"
printf '{"synthetic":true}\n' > "$WORK/secrets/firebase.json"
printf 'synthetic-ca\n' > "$WORK/secrets/ca.crt"
chmod 444 "$WORK"/secrets/*

set_value() { sed -i "s|^$2=.*|$2=$3|" "$KOINON_CONFIG_DIR/$1"; }
for name in production api frontend worker; do cp "$REPO/deploy/env/$name.env.example" "$KOINON_CONFIG_DIR/$name.env"; done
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

echo "1. default configuration keeps Firebase disabled"
bash "$REPO/scripts/deploy/check-config.sh"

echo "2. a Firebase flag without the homologation opt-in is refused"
set_value api.env FIREBASE_AUTH_ENABLED true
if bash "$REPO/scripts/deploy/check-config.sh"; then echo "expected refusal" >&2; exit 1; fi

echo "3. complete homologation configuration"
set_value production.env KOINON_FIREBASE_HOMOLOGATION true
set_value production.env NEXT_PUBLIC_FIREBASE_AUTH_ENABLED true
set_value production.env NEXT_PUBLIC_FIREBASE_API_KEY synthetic-api-key
set_value production.env NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN synthetic.firebaseapp.com
set_value production.env NEXT_PUBLIC_FIREBASE_PROJECT_ID koinon-synthetic
set_value production.env NEXT_PUBLIC_FIREBASE_APP_ID 1:0:web:synthetic
set_value production.env NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS google,password
set_value production.env FIREBASE_ADMIN_CREDENTIALS_HOST_FILE "$WORK/secrets/firebase.json"
set_value production.env KOINON_DB_CA_HOST_FILE "$WORK/secrets/ca.crt"
set_value frontend.env FIREBASE_AUTH_ENABLED true
set_value frontend.env KOINON_APP_ORIGIN https://synthetic.example
set_value api.env KOINON_FIREBASE_ADMIN_ENABLED true
set_value api.env FIREBASE_PROJECT_ID koinon-synthetic
set_value api.env KOINON_IDENTITY_BROKER_DATABASE_URL 'postgresql://broker:synthetic@db.example:5432/postgres?sslmode=verify-full\&sslrootcert=/run/secrets/db_ca'
bash "$REPO/scripts/deploy/check-config.sh"

source "$REPO/scripts/deploy/common.sh"
echo "4. topology: no new network, only Caddy publishes ports"
compose config --format json | python3 -c '
import json, sys
config = json.load(sys.stdin)
services = config["services"]
assert set(config["networks"]) == {"ingress", "frontend_api", "services", "egress"}
assert [name for name, s in services.items() if s.get("ports")] == ["caddy"]
assert set(services["api"]["networks"]) == {"frontend_api", "services", "egress"}
assert set(services["worker"]["networks"]) == {"services"}
assert {s["source"] for s in services["api"]["secrets"]} == {"firebase_admin", "db_ca"}
assert not any(s.get("secrets") for name, s in services.items() if name != "api")
assert services["frontend"]["build"]["args"]["NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS"] == "google,password"
'

echo "5. the unprivileged, read-only api container reads the mounted secrets"
compose build api
compose run --rm --no-deps -T api python -c "import firebase_admin, os; assert os.getuid() != 0; open('/run/secrets/firebase_admin').read(); open('/run/secrets/db_ca').read()"
compose down --remove-orphans
echo "Firebase deploy configuration checks passed."
