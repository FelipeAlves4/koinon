#!/usr/bin/env bash
# Regression test for the P0 "PermissionError: /app/app/infrastructure/auth.py".
# A checkout made under umask 077 yields 600/700 files; COPY preserved them and
# the unprivileged production user could not read the code. This builds the
# images from such a context and runs them as the image's DEFAULT user.
# Usage: test-image-permissions.sh [backend|frontend|all]   (needs Docker)
set -euo pipefail

REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)"
target="${1:-all}"
work="$(mktemp -d "${TMPDIR:-/tmp}/koinon-image-perms.XXXXXX")"
tag="koinon-perm-test-$$"
container=""
cleanup() {
  [[ -z "$container" ]] || docker rm -f "$container" >/dev/null 2>&1 || true
  docker rmi -f "$tag-backend" "$tag-frontend" >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

# The operator checkout: copy tracked and new files, then force what umask 077
# does (no group/other bits; directories 700), so the result is deterministic.
restrictive_context() { # <source dir relative to repo> <destination>
  local src="$1" dest="$2"
  mkdir -p "$dest"
  ( cd "$REPO_ROOT/$src" && git ls-files -z --cached --others --exclude-standard . ) \
    | ( umask 077; cd "$REPO_ROOT/$src" && tar --null -T - -cf - ) \
    | ( umask 077; cd "$dest" && tar -xf - --no-same-permissions )
  find "$dest" -type d -exec chmod 700 {} +
  find "$dest" -type f -exec chmod go-rwx {} +
  [[ -z "$(find "$dest" -type f \( -perm -g=r -o -perm -o=r \) -print -quit)" ]] \
    || fail "test setup: context is not restrictive"
}

test_update_umask() {
  grep -q 'umask 022' "$REPO_ROOT/scripts/deploy/update.sh" \
    || fail "update.sh must relax umask for the git checkout"
  ! grep -E '^[[:space:]]*git .* checkout' "$REPO_ROOT/scripts/deploy/update.sh" \
    || fail "update.sh must checkout only through checkout_revision"
  echo "ok update.sh checkout umask"
}

test_backend() {
  local ctx="$work/backend"
  restrictive_context backend "$ctx"
  [[ "$(stat -c %a "$ctx/wsgi.py")" == 600 || "$(stat -c %a "$ctx/wsgi.py")" == 700 ]] \
    || fail "context wsgi.py is not restrictive"
  docker build --quiet --build-arg KOINON_VERSION=permtest -t "$tag-backend" "$ctx" >/dev/null
  # Default user, no --user override.
  docker run --rm -i -e KOINON_ENV=test -e KOINON_CORS_ALLOWED_ORIGINS=http://localhost:3000 \
    --entrypoint python "$tag-backend" -I - <<'PY'
import os, subprocess, sys
assert os.getuid() != 0, "must not run as root"
for path in ("/app/wsgi.py", "/app/app/infrastructure/auth.py", "/app/rulebook"):
    assert os.access(path, os.R_OK), f"unreadable: {path}"
for root in ("/app/app", "/app/rulebook"):
    for d, dirs, files in os.walk(root):
        for n in dirs + files:
            p = os.path.join(d, n)
            assert os.access(p, os.R_OK), f"unreadable: {p}"
            if os.path.isdir(p):
                assert os.access(p, os.X_OK), f"not traversable: {p}"
# Code stays root-owned and immutable for the application user.
for p in ("/app", "/app/app", "/app/wsgi.py", "/app/app/infrastructure/auth.py"):
    st = os.stat(p)
    assert st.st_uid == 0, f"{p} must be owned by root"
    assert not os.access(p, os.W_OK), f"{p} must not be writable by the app user"
try:
    open("/app/should_not_exist", "w")
    raise SystemExit("app user could create a file in /app")
except PermissionError:
    pass
sys.path.insert(0, "/app")
import app  # noqa: E402
from app import create_app  # noqa: E402
import wsgi  # noqa: E402
assert create_app() is not None and wsgi.app is not None
print("imports ok as uid", os.getuid())
PY
  # Gunicorn with the image CMD and the health endpoints.
  # Read-only root filesystem, as in the hardened homologation: gunicorn must start without trying to write to /app.
  container="$(docker run -d --read-only --tmpfs /tmp:rw,noexec,nosuid,size=16m -e KOINON_ENV=test -e KOINON_CORS_ALLOWED_ORIGINS=http://localhost:3000 "$tag-backend")"
  local ok=false
  for _ in $(seq 1 30); do
    if docker exec "$container" python -c "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/health/live', timeout=3)" 2>/dev/null; then ok=true; break; fi
    [[ "$(docker inspect -f '{{.State.Running}}' "$container")" == true ]] || break
    sleep 1
  done
  if [[ "$ok" != true ]]; then docker logs "$container" >&2 || true; fail "gunicorn /health/live did not answer as the default user"; fi
  [[ "$(docker exec "$container" id -u)" != 0 ]] || fail "container runs as root"
  if docker logs "$container" 2>&1 | grep -q "Control server error"; then docker logs "$container" >&2 || true; fail "gunicorn control socket tried to write to a read-only filesystem"; fi
  docker exec "$container" python -c "from urllib.request import urlopen; print(urlopen('http://127.0.0.1:8000/api/v1/status', timeout=3).status)" >/dev/null \
    || fail "/api/v1/status failed"
  docker rm -f "$container" >/dev/null; container=""
  echo "ok backend image under umask 077 context"
}

test_frontend() {
  local ctx="$work/frontend"
  restrictive_context . "$ctx"
  docker build --quiet --build-arg KOINON_VERSION=permtest \
    --build-arg NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
    --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=permtest-public-key \
    -t "$tag-frontend" "$ctx" >/dev/null
  # Runtime files must be readable/traversable by group and other as well.
  docker run --rm --entrypoint sh "$tag-frontend" -c '
    test "$(id -u)" != 0 &&
    test -z "$(find /app/server.js /app/.next /app/public \( -type d ! -perm -o=rx \) -o \( -type f ! -perm -o=r \) | head -n 1)" &&
    node -e "require(\"fs\").accessSync(\"/app/server.js\", 4)"' \
    || fail "frontend runtime files are not readable under a restrictive context"
  echo "ok frontend image under umask 077 context"
}

command -v docker >/dev/null || fail "docker is required"
test_update_umask
case "$target" in
  backend) test_backend ;;
  frontend) test_frontend ;;
  all) test_backend; test_frontend ;;
  *) fail "usage: $0 [backend|frontend|all]" ;;
esac
echo "All image permission checks passed."
