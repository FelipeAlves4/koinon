#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
if [[ $# -gt 1 ]]; then echo "Usage: $0 [service]" >&2; exit 2; fi
if [[ $# -eq 1 ]]; then
  case "$1" in frontend|api|worker|worker-whatsapp|redis|rabbitmq|caddy) ;; *) echo "Unknown service." >&2; exit 2 ;; esac
  compose logs --tail=200 "$1"
else
  compose logs --tail=200
fi