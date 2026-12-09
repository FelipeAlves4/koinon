#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"

for file in production.env frontend.env api.env worker.env; do
  path="$CONFIG_DIR/$file"
  [[ -f "$path" ]] || { echo "Missing configuration file: $path" >&2; exit 1; }
  [[ "$(stat -c '%a' "$path")" == 600 ]] || { echo "Configuration file permissions must be 600: $path" >&2; exit 1; }
done

require_nonempty() {
  local raw value
  raw="$(grep -E "^$2=" "$CONFIG_DIR/$1" | tail -n1 || true)"
  [[ -n "$raw" && "$raw" != "$2=" ]] || { echo "Required value is missing in $1: $2" >&2; exit 1; }
  value="${raw#*=}"
  if [[ "${value,,}" == *replace* || "${value,,}" == *your-project* || "${value,,}" == *placeholder* || "${value,,}" == *change-me* ]]; then
    echo "A placeholder value remains in $1: $2" >&2
    exit 1
  fi
}
require_nonempty production.env NEXT_PUBLIC_SUPABASE_URL
require_nonempty production.env NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
require_nonempty production.env REDIS_PASSWORD
require_nonempty production.env RABBITMQ_DEFAULT_USER
require_nonempty production.env RABBITMQ_DEFAULT_PASS
require_nonempty production.env RABBITMQ_DEFAULT_VHOST
require_nonempty production.env KOINON_CORS_ALLOWED_ORIGINS
require_nonempty api.env SUPABASE_URL
require_nonempty api.env SUPABASE_PUBLISHABLE_KEY
require_nonempty api.env SUPABASE_JWT_ISSUER

docker_mode_count="$(grep -Ec '^KOINON_DOCKER_MODE=' "$CONFIG_DIR/production.env" || true)"
docker_mode="$(grep -E '^KOINON_DOCKER_MODE=' "$CONFIG_DIR/production.env" | tail -n1 | cut -d= -f2- || true)"
if [[ "$docker_mode_count" != 1 || ! "$docker_mode" =~ ^(auto|direct|sudo)$ ]]; then
  echo "Set KOINON_DOCKER_MODE exactly once to auto, direct, or sudo in production.env." >&2
  exit 1
fi

if ! grep -Eq '^REDIS_PASSWORD=[0-9a-fA-F]{64}$' "$CONFIG_DIR/production.env" || ! grep -Eq '^RABBITMQ_DEFAULT_PASS=[0-9a-fA-F]{64}$' "$CONFIG_DIR/production.env"; then
  echo "Redis and RabbitMQ passwords must each be 64 hexadecimal characters." >&2
  exit 1
fi
if ! grep -Eq '^RABBITMQ_DEFAULT_USER=[A-Za-z0-9_-]{1,64}$' "$CONFIG_DIR/production.env" || ! grep -Eq '^RABBITMQ_DEFAULT_VHOST=[A-Za-z0-9_-]{1,64}$' "$CONFIG_DIR/production.env"; then
  echo "RabbitMQ user and vhost must use URL-safe characters." >&2
  exit 1
fi
if ! grep -Eq '^KOINON_CORS_ALLOWED_ORIGINS=https://[^,[:space:]]+(,https://[^,[:space:]]+)*$' "$CONFIG_DIR/production.env"; then
  echo "CORS origins must be explicit HTTPS origins." >&2
  exit 1
fi
if ! grep -Eq '^NEXT_PUBLIC_SUPABASE_URL=https://[^/[:space:]]+/?$' "$CONFIG_DIR/production.env" || ! grep -Eq '^SUPABASE_URL=https://[^/[:space:]]+/?$' "$CONFIG_DIR/api.env" || ! grep -Eq '^SUPABASE_JWT_ISSUER=https://[^/[:space:]]+/auth/v1/?$' "$CONFIG_DIR/api.env"; then
  echo "Supabase URL and issuer must use HTTPS hostnames." >&2
  exit 1
fi
web_supabase_url="$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$CONFIG_DIR/production.env" | tail -n1 | cut -d= -f2-)"
web_supabase_key="$(grep '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=' "$CONFIG_DIR/production.env" | tail -n1 | cut -d= -f2-)"
api_supabase_url="$(grep '^SUPABASE_URL=' "$CONFIG_DIR/api.env" | tail -n1 | cut -d= -f2-)"
api_supabase_key="$(grep '^SUPABASE_PUBLISHABLE_KEY=' "$CONFIG_DIR/api.env" | tail -n1 | cut -d= -f2-)"
api_supabase_issuer="$(grep '^SUPABASE_JWT_ISSUER=' "$CONFIG_DIR/api.env" | tail -n1 | cut -d= -f2-)"
if [[ "${web_supabase_url%/}" != "${api_supabase_url%/}" ]]; then
  echo "Frontend and API Supabase URLs must point to the same project." >&2
  exit 1
fi
if [[ "$web_supabase_key" != "$api_supabase_key" ]]; then
  echo "Frontend and API Supabase publishable keys must match." >&2
  exit 1
fi
if [[ "${api_supabase_issuer%/}" != "${api_supabase_url%/}/auth/v1" ]]; then
  echo "Supabase JWT issuer must match the configured project URL." >&2
  exit 1
fi
if grep -Eq '^SUPABASE_SERVICE_ROLE_KEY=' "$CONFIG_DIR/production.env" "$CONFIG_DIR/api.env" "$CONFIG_DIR/frontend.env" "$CONFIG_DIR/worker.env"; then
  echo "SUPABASE_SERVICE_ROLE_KEY is not accepted by this deployment." >&2
  exit 1
fi

require_disabled_flag() {
  local file="$1" key="$2" matches count
  matches="$(grep -E "^${key}([[:space:]]|=)" "$CONFIG_DIR/$file" || true)"
  count="$(printf '%s\n' "$matches" | sed '/^$/d' | wc -l | tr -d ' ')"
  if [[ "$count" != 1 || "$matches" != "$key=false" ]]; then
    echo "This deployment phase requires exactly one ${key}=false entry in $file." >&2
    exit 1
  fi
}

disabled=(
  frontend.env:KOINON_VISITORS_READ_ENABLED
  frontend.env:KOINON_AI_CONNECT_ENABLED
  frontend.env:WHATSAPP_CLOUD_ENABLED
  frontend.env:WHATSAPP_OUTBOUND_ENABLED
  api.env:KOINON_VISITORS_READ_ENABLED
  api.env:KOINON_AI_CONNECT_ENABLED
  api.env:KOINON_GEMINI_REAL_ENABLED
  api.env:KOINON_GEMINI_FREE_TIER_CONFIRMED
)

require_line() {
  local matches
  matches="$(grep -E "^$2([[:space:]]|=)" "$CONFIG_DIR/$1" || true)"
  [[ "$matches" == "$2=$3" ]] || { echo "Firebase homologation requires exactly one $2=$3 entry in $1." >&2; exit 1; }
}

value_of() { grep -E "^$2=" "$CONFIG_DIR/$1" | tail -n1 | cut -d= -f2-; }

require_host_file() {
  local host_file
  host_file="$(value_of production.env "$1")"
  [[ "$host_file" == /* && -f "$host_file" ]] || { echo "$1 must be an existing absolute file path." >&2; exit 1; }
  [[ "$(realpath "$host_file")" != "$REPO_ROOT"/* ]] || { echo "$1 must be outside the repository." >&2; exit 1; }
  [[ "$(stat -c '%a' "$(dirname "$host_file")")" == 700 ]] || { echo "The directory of $1 must have mode 700." >&2; exit 1; }
}

if firebase_homologation; then
  require_line production.env NEXT_PUBLIC_FIREBASE_AUTH_ENABLED true
  require_line frontend.env FIREBASE_AUTH_ENABLED true
  require_line api.env FIREBASE_AUTH_ENABLED true
  require_line api.env KOINON_FIREBASE_ADMIN_ENABLED true
  for key in NEXT_PUBLIC_FIREBASE_API_KEY NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN NEXT_PUBLIC_FIREBASE_PROJECT_ID \
    NEXT_PUBLIC_FIREBASE_APP_ID NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS FIREBASE_ADMIN_CREDENTIALS_HOST_FILE KOINON_DB_CA_HOST_FILE; do
    require_nonempty production.env "$key"
  done
  require_nonempty api.env FIREBASE_PROJECT_ID
  require_nonempty api.env KOINON_IDENTITY_BROKER_DATABASE_URL
  require_nonempty frontend.env KOINON_APP_ORIGIN
  [[ "$(value_of api.env FIREBASE_PROJECT_ID)" == "$(value_of production.env NEXT_PUBLIC_FIREBASE_PROJECT_ID)" ]] || {
    echo "Web and Admin Firebase project IDs must match." >&2; exit 1; }
  [[ "$(value_of frontend.env KOINON_APP_ORIGIN)" =~ ^https://[^/[:space:]]+$ ]] || {
    echo "KOINON_APP_ORIGIN must be an HTTPS origin without a path." >&2; exit 1; }
  broker="$(value_of api.env KOINON_IDENTITY_BROKER_DATABASE_URL)"
  [[ "$broker" == *sslmode=verify-full* && "$broker" == *sslrootcert=/run/secrets/db_ca* ]] || {
    echo "The identity broker DSN must use sslmode=verify-full and sslrootcert=/run/secrets/db_ca." >&2; exit 1; }
  for key in FIREBASE_ADMIN_CREDENTIALS_HOST_FILE KOINON_DB_CA_HOST_FILE; do
    require_host_file "$key"
  done
else
  disabled+=(
    production.env:NEXT_PUBLIC_FIREBASE_AUTH_ENABLED
    frontend.env:FIREBASE_AUTH_ENABLED
    api.env:FIREBASE_AUTH_ENABLED
  )
fi

require_database_dsn() {
  local dsn
  dsn="$(value_of "$1" "$2")"
  [[ "$dsn" == *sslmode=verify-full* && "$dsn" == *sslrootcert=/run/secrets/db_ca* ]] || {
    echo "$2 in $1 must use sslmode=verify-full and sslrootcert=/run/secrets/db_ca." >&2; exit 1; }
}

if whatsapp_dispatch; then
  [[ -f "$CONFIG_DIR/whatsapp-worker.env" ]] || { echo "Missing configuration file: $CONFIG_DIR/whatsapp-worker.env" >&2; exit 1; }
  [[ "$(stat -c '%a' "$CONFIG_DIR/whatsapp-worker.env")" == 600 ]] || { echo "whatsapp-worker.env permissions must be 600." >&2; exit 1; }
  for file in api.env frontend.env whatsapp-worker.env; do
    require_line "$file" KOINON_WHATSAPP_MESSAGING_ENABLED true
  done
  require_nonempty production.env KOINON_DB_CA_HOST_FILE
  require_nonempty api.env KOINON_WHATSAPP_DATABASE_URL
  require_nonempty api.env WHATSAPP_APP_SECRET
  require_nonempty frontend.env WHATSAPP_APP_SECRET
  require_nonempty frontend.env WHATSAPP_WEBHOOK_VERIFY_TOKEN
  require_nonempty whatsapp-worker.env KOINON_WHATSAPP_DATABASE_URL
  require_nonempty whatsapp-worker.env KOINON_WHATSAPP_CREDENTIAL_KEY
  require_database_dsn api.env KOINON_WHATSAPP_DATABASE_URL
  require_database_dsn whatsapp-worker.env KOINON_WHATSAPP_DATABASE_URL
  require_host_file KOINON_DB_CA_HOST_FILE
  if grep -Eq '^KOINON_WHATSAPP_(CREDENTIAL_KEY|DATABASE_URL)=.' "$CONFIG_DIR/worker.env"; then
    echo "WhatsApp secrets belong in whatsapp-worker.env, not in the general worker.env." >&2
    exit 1
  fi
  # Real sending needs its own explicit opt-in; everything else is mock only.
  if grep -qx 'KOINON_WHATSAPP_REAL_SENDING=true' "$CONFIG_DIR/production.env"; then
    require_line whatsapp-worker.env KOINON_WHATSAPP_PROVIDER cloud
  else
    require_line whatsapp-worker.env KOINON_WHATSAPP_PROVIDER mock
    require_line whatsapp-worker.env WHATSAPP_OUTBOUND_ENABLED false
  fi
else
  for file in api.env frontend.env; do
    if grep -Eq '^KOINON_WHATSAPP_MESSAGING_ENABLED=[Tt][Rr][Uu][Ee]' "$CONFIG_DIR/$file"; then
      echo "KOINON_WHATSAPP_MESSAGING_ENABLED=true in $file requires KOINON_WHATSAPP_DISPATCH=true in production.env." >&2
      exit 1
    fi
  done
fi

for item in "${disabled[@]}"; do
  file="${item%%:*}"
  key="${item#*:}"
  require_disabled_flag "$file" "$key"
done

compose config --quiet
echo "Configuration files, permissions, required values, feature flags, and Compose syntax are valid."
