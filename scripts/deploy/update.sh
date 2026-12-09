#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"
if [[ $# -ne 1 ]]; then echo "Usage: $0 <already-fetched-commit-or-tag>" >&2; exit 2; fi
[[ -z "$(git -C "$REPO_ROOT" status --porcelain)" ]] || { echo "Refusing update because the checkout has local changes." >&2; exit 1; }
# Working-tree files become the Docker build context, so they must not inherit a
# restrictive operator umask (e.g. 077). Only the checkout is relaxed: secrets
# live in $CONFIG_DIR and are explicitly chmod-ed, never created by git. The
# Dockerfiles also normalize modes, so an already-restrictive tree still builds.
checkout_revision() { ( umask 022; git -C "$REPO_ROOT" checkout --detach "$1" >/dev/null ); }
previous="$(git -C "$REPO_ROOT" rev-parse HEAD)"
target="$(git -C "$REPO_ROOT" rev-parse --verify "$1^{commit}")"
mkdir -p "$CONFIG_DIR/deploy-history"
printf '%s\n' "$previous" > "$CONFIG_DIR/deploy-history/previous-commit"
chmod 600 "$CONFIG_DIR/deploy-history/previous-commit"
rollback_on_failure() {
  local code=$?
  if (( code != 0 )); then
    echo "Update failed; restoring the previous image revision." >&2
    checkout_revision "$previous"
    export KOINON_VERSION="$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)"
    if compose up -d --no-build --remove-orphans && "$SCRIPT_DIR/check-health.sh"; then
      echo "Previous revision is healthy again: $KOINON_VERSION" >&2
    else
      echo "Automatic rollback needs operator attention; inspect service status." >&2
    fi
  fi
  exit "$code"
}
trap rollback_on_failure EXIT
checkout_revision "$target"
export KOINON_VERSION="$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)"
"$SCRIPT_DIR/check-config.sh"
compose pull redis rabbitmq caddy
compose build --pull frontend api
"$SCRIPT_DIR/check-image-secrets.sh"
compose up -d --no-build --remove-orphans
"$SCRIPT_DIR/check-health.sh"
"$SCRIPT_DIR/smoke-test.sh"
trap - EXIT
echo "Updated to revision $KOINON_VERSION. Previous revision is recorded for rollback."
