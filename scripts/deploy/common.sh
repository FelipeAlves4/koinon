#!/usr/bin/env bash
set -euo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$DEPLOY_DIR/../.." && pwd)"
CONFIG_DIR="${KOINON_CONFIG_DIR:-/opt/koinon/config}"
COMPOSE_FILE="$REPO_ROOT/docker-compose.production.yml"
export KOINON_CONFIG_DIR="$CONFIG_DIR"

if [[ -d "$REPO_ROOT/.git" ]]; then
  KOINON_VERSION="${KOINON_VERSION:-$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)}"
fi
export KOINON_VERSION

# Read only this non-secret selector from production.env; never source env files.
if [[ -z "${KOINON_DOCKER_MODE:-}" && -f "$CONFIG_DIR/production.env" ]]; then
  mode_lines="$(grep -E '^KOINON_DOCKER_MODE=' "$CONFIG_DIR/production.env" || true)"
  if [[ -n "$mode_lines" ]]; then
    [[ "$(printf '%s\n' "$mode_lines" | wc -l | tr -d ' ')" == 1 ]] || {
      echo "KOINON_DOCKER_MODE must appear exactly once in production.env." >&2
      exit 2
    }
    KOINON_DOCKER_MODE="${mode_lines#*=}"
  fi
fi
KOINON_DOCKER_MODE="${KOINON_DOCKER_MODE:-auto}"
case "$KOINON_DOCKER_MODE" in
  auto|direct|sudo) ;;
  *) echo "Invalid KOINON_DOCKER_MODE; use auto, direct, or sudo." >&2; exit 2 ;;
esac
export KOINON_DOCKER_MODE

docker_sudo_env() {
  local name
  local -a forwarded=("KOINON_VERSION=$KOINON_VERSION" "KOINON_CONFIG_DIR=$CONFIG_DIR")
  # Forward only Docker/Compose controls that may be intentionally configured.
  for name in DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH DOCKER_CONFIG \
    DOCKER_DEFAULT_PLATFORM BUILDX_BUILDER BUILDKIT_PROGRESS COMPOSE_PROFILES COMPOSE_PARALLEL_LIMIT; do
    if [[ -v $name ]]; then forwarded+=("$name=${!name}"); fi
  done
  sudo -v || {
    echo "sudo authentication failed; authenticate as the current operator, then rerun the deployment script." >&2
    return 1
  }
  sudo env "${forwarded[@]}" docker "$@"
}

docker_cli() {
  local mode="$KOINON_DOCKER_MODE"
  if [[ "$mode" == auto ]]; then
    if command docker info >/dev/null 2>&1; then
      mode=direct
    else
      mode=sudo
    fi
  fi

  if [[ "$mode" == sudo ]]; then
    command -v sudo >/dev/null 2>&1 || {
      echo "Docker sudo mode is selected, but sudo is not installed or unavailable." >&2
      return 127
    }
    if docker_sudo_env "$@"; then return 0; else return $?; fi
  fi

  command -v docker >/dev/null 2>&1 || {
    echo "Docker CLI was not found in PATH." >&2
    return 127
  }
  local result=0
  if command docker "$@"; then return 0; else result=$?; fi
  if (( result != 0 )); then
    echo "Docker command failed in direct mode. If the Docker socket is restricted, set KOINON_DOCKER_MODE=sudo in production.env." >&2
  fi
  return "$result"
}

firebase_homologation() {
  [[ -f "$CONFIG_DIR/production.env" ]] && grep -qx 'KOINON_FIREBASE_HOMOLOGATION=true' "$CONFIG_DIR/production.env"
}

# Opt-in dispatch worker. rollback.sh sets KOINON_WHATSAPP_SUPPORTED=false for a
# revision without it, and a checkout without the override file never uses it.
whatsapp_dispatch() {
  [[ "${KOINON_WHATSAPP_SUPPORTED:-true}" == true && -f "$REPO_ROOT/docker-compose.whatsapp.example.yml" \
    && -f "$CONFIG_DIR/production.env" ]] && grep -qx 'KOINON_WHATSAPP_DISPATCH=true' "$CONFIG_DIR/production.env"
}

compose() {
  local -a files=(-f "$COMPOSE_FILE")
  if firebase_homologation; then files+=(-f "$REPO_ROOT/docker-compose.firebase.example.yml"); fi
  if whatsapp_dispatch; then files+=(-f "$REPO_ROOT/docker-compose.whatsapp.example.yml"); fi
  docker_cli compose --project-directory "$REPO_ROOT" --env-file "$CONFIG_DIR/production.env" "${files[@]}" "$@"
}
