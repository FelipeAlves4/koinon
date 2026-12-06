#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
python3 "$REPO_ROOT/scripts/deploy/check-image-secrets.py"