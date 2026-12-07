#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
for command in docker git curl openssl python3; do
  if [[ "$command" != docker ]]; then
    command -v "$command" >/dev/null 2>&1 || { echo "Missing required command: $command" >&2; exit 1; }
  fi
done
docker_cli info >/dev/null
docker_cli compose version >/dev/null
compose_version="$(docker_cli compose version --short | sed 's/^[vV]//; s/[^0-9.].*$//')"
if [[ "$(printf '%s\n' 2.24.0 "$compose_version" | sort -V | head -n1)" != "2.24.0" ]]; then
  echo "Docker Compose 2.24.0 or newer is required." >&2
  exit 1
fi
echo "Docker Engine and Compose are available."
