#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
"$SCRIPT_DIR/check-config.sh"
source "$SCRIPT_DIR/common.sh"
compose up -d --no-build --remove-orphans
"$SCRIPT_DIR/check-health.sh"
"$SCRIPT_DIR/status.sh"