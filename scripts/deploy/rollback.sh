#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"
if [[ $# -gt 1 ]]; then echo "Usage: $0 [commit]" >&2; exit 2; fi
if [[ $# -eq 1 ]]; then
  revision="$(git -C "$REPO_ROOT" rev-parse --verify "$1^{commit}")"
else
  history="$CONFIG_DIR/deploy-history/previous-commit"
  [[ -f "$history" ]] || { echo "No previous revision has been recorded." >&2; exit 1; }
  revision="$(git -C "$REPO_ROOT" rev-parse --verify "$(cat "$history")^{commit}")"
fi
export KOINON_VERSION="$(git -C "$REPO_ROOT" rev-parse --short=12 "$revision")"
docker_cli image inspect "koinon/frontend:$KOINON_VERSION" "koinon/backend:$KOINON_VERSION" >/dev/null
if ! git -C "$REPO_ROOT" cat-file -e "$revision:docker-compose.whatsapp.example.yml" 2>/dev/null; then
  export KOINON_WHATSAPP_SUPPORTED=false
fi
# Removes the dispatch worker when it was disabled or the revision lacks it.
compose up -d --no-build --remove-orphans
"$SCRIPT_DIR/check-health.sh"
echo "Rolled back image selection to revision $KOINON_VERSION. Persistent volumes were kept."
