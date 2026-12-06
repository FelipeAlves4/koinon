#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
temporary="$(mktemp -d "${TMPDIR:-/tmp}/koinon docker mocks.XXXXXX")"
trap 'rm -rf -- "$temporary"' EXIT
mock_bin="$temporary/bin"
mkdir -p "$mock_bin" "$temporary/config"
log="$temporary/calls.log"
export DOCKER_MOCK_LOG="$log"

cat > "$mock_bin/docker" <<'MOCK_DOCKER'
#!/usr/bin/env bash
set -euo pipefail
printf 'docker\n' >> "$DOCKER_MOCK_LOG"
printf 'env-version=%s\n' "${KOINON_VERSION-unset}" >> "$DOCKER_MOCK_LOG"
printf 'env-config=%s\n' "${KOINON_CONFIG_DIR-unset}" >> "$DOCKER_MOCK_LOG"
printf 'arg=<%s>\n' "$@" >> "$DOCKER_MOCK_LOG"
if [[ "${DOCKER_MOCK_FAIL:-false}" == true ]] || \
  { [[ "${DOCKER_MOCK_FAIL_INFO:-false}" == true && "${1:-}" == info && "${KOINON_VIA_SUDO:-false}" != true ]]; }; then
  echo "permission denied while connecting to docker.sock" >&2
  exit 13
fi
if [[ "${1:-}" == info ]]; then echo "mock engine"; fi
if [[ "${1:-}" == compose && "${2:-}" == version ]]; then
  if [[ "${3:-}" == --short ]]; then echo "v5.8.1"; else echo "Docker Compose version v5.8.1"; fi
fi
MOCK_DOCKER

cat > "$mock_bin/sudo" <<'MOCK_SUDO'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == -v ]]; then
  if [[ "${SUDO_MOCK_AUTH_FAIL:-false}" == true ]]; then exit 1; fi
  printf 'sudo-auth\n' >> "$DOCKER_MOCK_LOG"
  exit 0
fi
[[ "${1:-}" == env ]] || exit 90
shift
while [[ "${1:-}" == *=* ]]; do
  export "$1"
  shift
done
[[ "${1:-}" == docker ]] || exit 91
shift
export KOINON_VIA_SUDO=true
command docker "$@"
MOCK_SUDO

chmod +x "$mock_bin/docker" "$mock_bin/sudo"
for utility in curl openssl python3; do
  printf '#!/usr/bin/env bash\nexit 0\n' > "$mock_bin/$utility"
  chmod +x "$mock_bin/$utility"
done
cat > "$mock_bin/stat" <<'MOCK_STAT'
#!/usr/bin/env bash
set -euo pipefail
[[ "${1:-}" == -c && "${2:-}" == %a && "${3:-}" == "$TEST_CONFIG_PATH"/*.env ]] || exit 92
printf '600\n'
MOCK_STAT
chmod +x "$mock_bin/stat"

run_cli() {
  PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$temporary/config with spaces" \
    KOINON_VERSION=abc123def456 KOINON_DOCKER_MODE="$1" bash "$SCRIPT_DIR/docker-cli.sh" "${@:2}"
}

run_cli direct compose config --quiet >/dev/null
grep -Fq 'env-version=abc123def456' "$log"
grep -Fq "env-config=$temporary/config with spaces" "$log"
grep -Fq 'arg=<config>' "$log"

: > "$log"
run_cli auto compose version >/dev/null
grep -Fq 'arg=<version>' "$log"
! grep -Fq 'sudo-auth' "$log"

: > "$log"
PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$temporary/config" KOINON_VERSION=abc123def456 \
  KOINON_DOCKER_MODE=auto DOCKER_MOCK_FAIL_INFO=true \
  bash "$SCRIPT_DIR/docker-cli.sh" compose config --quiet >/dev/null 2>&1
grep -Fq 'sudo-auth' "$log"
grep -Fq 'arg=<config>' "$log"

: > "$log"
run_cli sudo compose --project-directory "$temporary/project with spaces" config --quiet >/dev/null
grep -Fq 'sudo-auth' "$log"
grep -Fq "arg=<$temporary/project with spaces>" "$log"
grep -Fq 'env-version=abc123def456' "$log"

if PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$temporary/config" KOINON_DOCKER_MODE=sudo \
  SUDO_MOCK_AUTH_FAIL=true bash "$SCRIPT_DIR/docker-cli.sh" info >"$temporary/auth.out" 2>&1; then
  echo "Expected sudo authentication failure." >&2
  exit 1
fi
grep -Fq 'sudo authentication failed' "$temporary/auth.out"

config_path="$temporary/config with spaces"
mkdir -p "$config_path"
cat > "$config_path/production.env" <<'PRODUCTION_ENV'
KOINON_DOCKER_MODE=sudo
NEXT_PUBLIC_SUPABASE_URL=https://synthetic-project.supabase.test
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=synthetic-public-key
REDIS_PASSWORD=0000000000000000000000000000000000000000000000000000000000000000
RABBITMQ_DEFAULT_USER=synthetic_user
RABBITMQ_DEFAULT_PASS=1111111111111111111111111111111111111111111111111111111111111111
RABBITMQ_DEFAULT_VHOST=synthetic_vhost
KOINON_CORS_ALLOWED_ORIGINS=https://localhost:8443
NEXT_PUBLIC_FIREBASE_AUTH_ENABLED=false
PRODUCTION_ENV
cat > "$config_path/frontend.env" <<'FRONTEND_ENV'
FIREBASE_AUTH_ENABLED=false
KOINON_VISITORS_READ_ENABLED=false
KOINON_AI_CONNECT_ENABLED=false
WHATSAPP_CLOUD_ENABLED=false
WHATSAPP_OUTBOUND_ENABLED=false
FRONTEND_ENV
cat > "$config_path/api.env" <<'API_ENV'
SUPABASE_URL=https://synthetic-project.supabase.test
SUPABASE_PUBLISHABLE_KEY=synthetic-public-key
SUPABASE_JWT_ISSUER=https://synthetic-project.supabase.test/auth/v1
FIREBASE_AUTH_ENABLED=false
KOINON_VISITORS_READ_ENABLED=false
KOINON_AI_CONNECT_ENABLED=false
KOINON_GEMINI_REAL_ENABLED=false
KOINON_GEMINI_FREE_TIER_CONFIRMED=false
API_ENV
: > "$config_path/worker.env"
chmod 600 "$config_path"/*.env
PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$config_path" KOINON_DOCKER_MODE=sudo \
  TEST_CONFIG_PATH="$config_path" \
  bash "$SCRIPT_DIR/check-config.sh" >/dev/null
sed 's/^KOINON_AI_CONNECT_ENABLED=false$/KOINON_AI_CONNECT_ENABLED=true/' \
  "$config_path/frontend.env" > "$temporary/frontend.env"
cp "$temporary/frontend.env" "$config_path/frontend.env"
if PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$config_path" KOINON_DOCKER_MODE=sudo \
  TEST_CONFIG_PATH="$config_path" \
  bash "$SCRIPT_DIR/check-config.sh" >"$temporary/flag.out" 2>&1; then
  echo "Expected strict feature-flag validation failure." >&2
  exit 1
fi
grep -Fq 'requires exactly one KOINON_AI_CONNECT_ENABLED=false' "$temporary/flag.out"

PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$temporary/config" KOINON_DOCKER_MODE=sudo \
  bash "$SCRIPT_DIR/check-prerequisites.sh" >/dev/null

if PATH="$mock_bin:$PATH" KOINON_CONFIG_DIR="$temporary/config" KOINON_DOCKER_MODE=direct \
  DOCKER_MOCK_FAIL=true bash "$SCRIPT_DIR/docker-cli.sh" inspect container >"$temporary/direct.out" 2>&1; then
  echo "Expected direct Docker failure." >&2
  exit 1
fi
grep -Fq 'KOINON_DOCKER_MODE=sudo' "$temporary/direct.out"

echo "Docker CLI wrapper mocks passed (direct, sudo, paths with spaces, and failures)."
