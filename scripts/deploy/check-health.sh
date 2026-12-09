#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"
services=(frontend api worker redis rabbitmq caddy)
if whatsapp_dispatch; then services+=(worker-whatsapp); fi
deadline=$((SECONDS + 180))
while (( SECONDS < deadline )); do
  all_healthy=true
  for service in "${services[@]}"; do
    id="$(compose ps -q "$service")"
    if [[ -z "$id" ]]; then all_healthy=false; break; fi
    health="$(docker_cli inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$id")"
    if [[ "$health" != healthy ]]; then all_healthy=false; break; fi
  done
  if [[ "$all_healthy" == true ]]; then echo "All ${#services[@]} services report healthy."; exit 0; fi
  sleep 3
done
echo "One or more services did not become healthy before the timeout." >&2
compose ps >&2
exit 1
