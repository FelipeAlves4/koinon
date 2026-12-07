#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
"$SCRIPT_DIR/check-prerequisites.sh"
"$SCRIPT_DIR/check-config.sh"
source "$SCRIPT_DIR/common.sh"
compose pull redis rabbitmq caddy
compose build --pull frontend api
"$SCRIPT_DIR/check-image-secrets.sh"
echo "Images built for revision $KOINON_VERSION."
