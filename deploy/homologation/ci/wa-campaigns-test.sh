#!/usr/bin/env bash
# Run the real wa-campaigns.sh entry point against a disposable checkout and a mocked Docker CLI.
# Covers effective command flow, secret-file checks, temporary-render permissions and cleanup.
set -Eeuo pipefail
umask 077

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf -- "$TMP"' EXIT
ROOT="$TMP/hml"
APP="$ROOT/app"
CONFIG="$ROOT/config"
STATE="$ROOT/state"
BIN="$TMP/bin"
mkdir -p "$APP/deploy" "$CONFIG" "$STATE" "$BIN"
cp -a "$REPO/deploy/homologation" "$APP/deploy/"
cp -a "$REPO/backend" "$APP/"

git -C "$APP" init -q
git -C "$APP" -c core.autocrlf=false -c user.name='CI fixture' -c user.email='ci@localhost' add deploy/homologation
git -C "$APP" -c core.autocrlf=false -c user.name='CI fixture' -c user.email='ci@localhost' add backend
git -C "$APP" -c user.name='CI fixture' -c user.email='ci@localhost' commit -qm 'fixture'
MOCK_APPROVED_IMAGE="$(git -C "$APP" rev-parse --short=12 HEAD)"
printf 'operational-only-fixture-change\n' > "$APP/deploy/homologation/.image-reuse-test"
git -C "$APP" add deploy/homologation/.image-reuse-test
git -C "$APP" -c user.name='CI fixture' -c user.email='ci@localhost' commit -qm 'fixture: ops-only revision'

printf 'HML_TEST=1\n' > "$CONFIG/hml.env"
printf 'HML_WA_TEST=1\n' > "$CONFIG/wa-lab.env"
BROKER_PASSWORD='syntheticcampaignsecretvalue123456789012'
printf 'HML_WA_CAMPAIGN_BROKER_PASSWORD=%s\n' "$BROKER_PASSWORD" > "$CONFIG/wa-campaigns.env"
chmod 600 "$CONFIG/wa-campaigns.env"

cat > "$TMP/compose.json" <<'JSON'
{
  "services": {
    "api": {"networks": {"data": {}}},
    "web": {"environment": {
      "KOINON_WHATSAPP_CENTER_UI_ENABLED": "true",
      "KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED": "true",
      "KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED": "false"
    }},
    "wa-gw": {"networks": {"wa-api": {}, "wa-lab": {}, "wa-worker-gateway": {}}},
    "campaign-broker": {"networks": {"wa-campaign-broker": {}}},
    "campaign-results": {"networks": {"wa-campaign-broker": {}}},
    "campaign-worker": {
      "networks": {"data": {}, "wa-campaign-broker": {}, "wa-worker-gateway": {}},
      "environment": {
        "KOINON_EVOLUTION_CAMPAIGNS_ENABLED": "true",
        "WHATSAPP_OUTBOUND_ENABLED": "true",
        "CELERY_BROKER_URL": "amqp://worker:syntheticsecret@campaign-broker:5672/campaigns",
        "CELERY_RESULT_BACKEND": "redis://campaign-results:6379/1",
        "KOINON_EVOLUTION_BASE_URL": "http://wa-gw:9100"
      }
    },
    "campaign-scheduler": {"networks": {"wa-campaign-broker": {}}}
  },
  "networks": {
    "data": {"internal": true},
    "wa-api": {"internal": true},
    "wa-lab": {"internal": true},
    "wa-worker-gateway": {"internal": true},
    "wa-campaign-broker": {"internal": true}
  }
}
JSON

cat > "$BIN/docker" <<'DOCKER'
#!/usr/bin/env bash
set -Eeuo pipefail
printf '%s\n' "$*" >> "$MOCK_DOCKER_LOG"
if [ "${1:-}" = info ]; then exit 0; fi
if [ "${1:-}" = image ] && [ "${2:-}" = inspect ]; then
  if [ "${MOCK_IMAGE_REUSE:-}" = 1 ]; then
    target="${!#}"
    if [[ "$*" == *"--format"* || "$*" == *" -f "* ]]; then printf '%s\n' "$MOCK_APPROVED_IMAGE"; exit 0; fi
    [ "$target" != "koinon-hml/backend:${HML_VERSION}" ] || exit 1
  fi
  exit 0
fi
if [ "${1:-}" = inspect ]; then printf 'koinon-hml/backend:%s\n' "$MOCK_APPROVED_IMAGE"; exit 0; fi
[ "${1:-}" = compose ] || { echo "unexpected docker command" >&2; exit 90; }
shift
args=" $* "
case "$args" in
  *" version "*) exit 0 ;;
  *" ps --format "*) echo running; exit 0 ;;
  *" ps -q --status running api "*|*" ps -q --status running wa-gw "*) echo synthetic-container-id; exit 0 ;;
  *" ps -q "*) echo synthetic-container-id; exit 0 ;;
  *" config --format json "*)
    shopt -s nullglob
    rendered=("$HML_ROOT"/state/wa-campaign-rendered.*)
    [ "${#rendered[@]}" -eq 1 ] || { echo "rendered Compose temp missing" >&2; exit 91; }
    [ "$(stat -c '%a' "${rendered[0]}")" = 600 ] || { echo "rendered Compose temp is not 600" >&2; exit 92; }
    case "${MOCK_CONFIG_MODE:-valid}" in
      fail) echo "synthetic compose failure" >&2; exit 42 ;;
      invalid-json) printf '{invalid json\n'; exit 0 ;;
      *) cat "$MOCK_COMPOSE_JSON" ;;
    esac
    ;;
  *" exec -T campaign-worker celery -A app.celery_app.celery inspect ping "*)
    echo '-> campaign@synthetic: OK pong'
    exit 0
    ;;
  *" exec -T campaign-worker python -c "*)
    if [[ "$args" == *beat_schedule* ]]; then echo 'PASS scheduler agenda fila whatsapp_evolution'
    else echo 'PASS flags efetivas do worker'; fi
    exit 0
    ;;
  *" exec -T web printenv KOINON_WHATSAPP_CENTER_UI_ENABLED "*) echo true; exit 0 ;;
  *" exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED "*) echo true; exit 0 ;;
  *" exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED "*) echo false; exit 0 ;;
  *" up "*|*" stop "*|*" rm "*) exit 0 ;;
  *) echo "unhandled mock compose call: $args" >&2; exit 93 ;;
esac
DOCKER
chmod 700 "$BIN/docker"

# Windows Git Bash can resolve python3 to the Microsoft Store app-execution alias. Use the
# installed Python launcher in local runs; Linux CI already provides a real python3 binary.
if ! command -v python3 >/dev/null 2>&1 || ! python3 -c 'import json' >/dev/null 2>&1; then
  command -v py >/dev/null 2>&1 || { echo "python3 (or py launcher) is required" >&2; exit 1; }
  cat > "$BIN/python3" <<'PYTHON'
#!/usr/bin/env bash
exec py -3.12 "$@"
PYTHON
  chmod 700 "$BIN/python3"
fi

REAL_STAT="$(command -v stat)"
cat > "$BIN/stat" <<'STAT'
#!/usr/bin/env bash
if [ "${MOCK_STAT_OWNER_FOR:-}" = "${3:-}" ] && [ "${1:-}" = -c ] && [ "${2:-}" = %U ]; then
  printf '%s\n' "${MOCK_STAT_OWNER:-somebody-else}"
  exit 0
fi
if [ "${MOCK_STAT_MODE_FOR:-}" = "${3:-}" ] && [ "${1:-}" = -c ] && [ "${2:-}" = %a ]; then
  printf '%s\n' "${MOCK_STAT_MODE:-644}"
  exit 0
fi
exec "$REAL_STAT" "$@"
STAT
chmod 700 "$BIN/stat"

export HML_ROOT="$ROOT" MOCK_COMPOSE_JSON="$TMP/compose.json" MOCK_DOCKER_LOG="$TMP/docker.log" REAL_STAT
export PATH="$BIN:$PATH"
SCRIPT="$APP/deploy/homologation/wa-campaigns.sh"
PASSWORD_FILE="$CONFIG/wa-campaigns.env"

fail() { echo "FAIL: $*" >&2; exit 1; }
no_rendered_temp() {
  local matches=("$STATE"/wa-campaign-rendered.*)
  [ ! -e "${matches[0]:-}" ] || fail "Compose render temp left behind"
}
expect_failure() {
  local label="$1"; shift
  if "$@" > "$TMP/expected-failure.out" 2>&1; then
    cat "$TMP/expected-failure.out" >&2
    fail "$label unexpectedly succeeded"
  fi
  echo "PASS $label"
}

# Valid credentials exercise the real script, Compose policy, worker activation and teardown path.
[ "$(stat -c '%a' "$PASSWORD_FILE")" = 600 ] || fail "fixture secret mode"
bash "$SCRIPT" check > "$TMP/check.out" 2>&1 || { cat "$TMP/check.out" >&2; fail "check with valid credentials"; }
grep -q 'PASS: flags efetivas, broker/backend exclusivos, redes internas, sem portas publicadas' "$TMP/check.out" || fail "check policy result"
! grep -q "$BROKER_PASSWORD" "$TMP/check.out" || fail "check printed broker secret"
no_rendered_temp
echo "PASS check with valid credentials, private worker gateway network, and redacted output"
python3 - "$APP/deploy/homologation/wa-lab.sh" <<'PY'
import pathlib, sys
probe = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
assert any("if eq $k" in line and "$NET_API" in line for line in probe), \
    "WA-LAB probe must select the gateway IP on wa-api by network name"
assert any("docker_ network inspect -f '{{.Internal}}' \"$n\"" in line for line in probe), \
    "WA-LAB probe must verify every attached gateway network remains internal"
PY
echo "PASS WA-LAB probe remains compatible with the additional internal worker-gateway network"

# A wrong owner is simulated at the stat boundary while the actual script still runs as this user.
export MOCK_STAT_OWNER_FOR="$PASSWORD_FILE" MOCK_STAT_OWNER='unrelated-user'
expect_failure "credential owner mismatch rejected" bash "$SCRIPT" check
unset MOCK_STAT_OWNER_FOR MOCK_STAT_OWNER

export MOCK_STAT_MODE_FOR="$PASSWORD_FILE" MOCK_STAT_MODE=640
expect_failure "credential mode 640 rejected" bash "$SCRIPT" check
unset MOCK_STAT_MODE_FOR MOCK_STAT_MODE

export MOCK_CONFIG_MODE=fail
expect_failure "Compose CLI failure handled" bash "$SCRIPT" check
no_rendered_temp
export MOCK_CONFIG_MODE=invalid-json
expect_failure "invalid rendered Compose handled" bash "$SCRIPT" check
no_rendered_temp
unset MOCK_CONFIG_MODE

bash "$SCRIPT" on > "$TMP/on.out" 2>&1 || { cat "$TMP/on.out" >&2; fail "on command"; }
grep -q 'PASS flags efetivas do worker' "$TMP/on.out" || fail "on effective worker flags"
grep -q 'worker confirmou comunicação pelo broker' "$TMP/on.out" || fail "on did not verify the Celery worker against the broker"
grep -q 'PASS scheduler agenda fila whatsapp_evolution' "$TMP/on.out" || fail "on scheduler queue"
grep -q 'up -d --no-build --no-deps --wait --wait-timeout 180 web' "$MOCK_DOCKER_LOG" \
  || fail "on did not apply the draft-enabled campaign overlay to the web container without rebuilding"
grep -q 'up -d --no-build --wait --wait-timeout 180 campaign-broker campaign-results wa-gw campaign-worker campaign-scheduler' "$MOCK_DOCKER_LOG" \
  || fail "on did not start the expected services without rebuilding the approved backend image"
grep -q 'image inspect koinon-hml/backend:' "$MOCK_DOCKER_LOG" || fail "on did not verify the approved backend image"
no_rendered_temp
echo "PASS on starts and verifies worker and scheduler"

bash "$SCRIPT" status > "$TMP/status.out" 2>&1 || { cat "$TMP/status.out" >&2; fail "status command"; }
grep -q 'campaign-worker: running' "$TMP/status.out" || fail "status worker result"
! grep -q "$BROKER_PASSWORD" "$TMP/status.out" || fail "status printed broker secret"
echo "PASS status is read-only and redacts credentials"

bash "$SCRIPT" off > "$TMP/off.out" 2>&1 || { cat "$TMP/off.out" >&2; fail "off command"; }
grep -q 'stop campaign-scheduler campaign-worker' "$MOCK_DOCKER_LOG" || fail "off did not stop worker and scheduler"
grep -q 'rm -f campaign-scheduler campaign-worker campaign-broker campaign-results' "$MOCK_DOCKER_LOG" || fail "off did not remove campaign services"
grep -q 'up -d --no-build --no-deps --wait --wait-timeout 180 wa-gw' "$MOCK_DOCKER_LOG" || fail "off did not restore WA-LAB gateway"
echo "PASS off stops campaign runtime and restores the WA-LAB gateway network"

export MOCK_IMAGE_REUSE=1
export MOCK_APPROVED_IMAGE
bash "$SCRIPT" check > "$TMP/reuse.out" 2>&1 || { cat "$TMP/reuse.out" >&2; fail "reuse of an approved backend image with unchanged backend tree"; }
grep -q "reutilizando imagem backend aprovada $MOCK_APPROVED_IMAGE" "$TMP/reuse.out" || fail "approved unchanged backend image was not selected"
no_rendered_temp
echo "PASS an operational-only commit reuses the active approved backend image without rebuild"
printf '\n# synthetic backend drift for image reuse test\n' >> "$APP/backend/app/__init__.py"
git -C "$APP" add backend/app/__init__.py
git -C "$APP" -c user.name='CI fixture' -c user.email='ci@localhost' commit -qm 'fixture: backend changed'
expect_failure "backend image with a different source tree is rejected" bash "$SCRIPT" check
grep -q 'não corresponde ao conteúdo atual de backend/' "$TMP/expected-failure.out" || fail "backend image mismatch did not fail closed"
no_rendered_temp
