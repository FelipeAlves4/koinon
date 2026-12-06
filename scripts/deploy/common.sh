#!/usr/bin/env bash
set -euo pipefail
DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$DEPLOY_DIR/../.." && pwd)"
CONFIG_DIR="${KOINON_CONFIG_DIR:-/opt/koinon/config}"
COMPOSE_FILE="$REPO_ROOT/docker-compose.production.yml"
export KOINON_CONFIG_DIR="$CONFIG_DIR"
if [[ -d "$REPO_ROOT/.git" ]]; then KOINON_VERSION="${KOINON_VERSION:-$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)}"; fi
export KOINON_VERSION
compose() { docker compose --project-directory "$REPO_ROOT" --env-file "$CONFIG_DIR/production.env" -f "$COMPOSE_FILE" "$@"; }
