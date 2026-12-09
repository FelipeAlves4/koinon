#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
if [[ $# -gt 7 ]]; then echo "Usage: $0 [frontend|api|worker|redis|rabbitmq|caddy ...]" >&2; exit 2; fi
if [[ $# -gt 0 ]]; then
  for service in "$@"; do
    case "$service" in frontend|api|worker|worker-whatsapp|redis|rabbitmq|caddy) ;; *) echo "Unknown service." >&2; exit 2 ;; esac
  done
  compose stop "$@"
else
  compose stop
fi
echo "Services stopped. Persistent volumes were kept."
