#!/usr/bin/env bash
# Disposable runtime compatibility proof. Starts the pinned Evolution 2.3.8,
# PostgreSQL and Redis images, with all networks internal and synthetic secrets.
# It never pairs a phone, configures an instance or sends a message.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp="$(mktemp -d)"
project="evolution-smoke-${GITHUB_RUN_ID:-local}-$$"
compose=(docker compose -p "$project" --env-file "$tmp/runtime.env" -f "$root/deploy/evolution/compose.yaml" -f "$tmp/ci-network.yaml")
cleanup() {
  rc=$?
  trap - EXIT
  if [ "$rc" -ne 0 ]; then
    "${compose[@]}" ps --all >&2 || true
    for service in postgres redis evolution; do
      id="$("${compose[@]}" ps --all -q "$service" 2>/dev/null || true)"
      if [ -n "$id" ]; then
        docker inspect --format '{{.State.Status}} {{.State.Error}} {{if .State.Health}}{{.State.Health.Status}} {{json .State.Health.Log}}{{end}}' "$id" >&2 || true
        if [ "$service" = evolution ]; then
          docker exec "$id" node -e "fetch('http://127.0.0.1:8080/instance/fetchInstances',{headers:{apikey:process.env.AUTHENTICATION_API_KEY,origin:process.env.CORS_ORIGIN}}).then(async r=>console.log(JSON.stringify({status:r.status,body:(await r.text()).slice(0,1200)}))).catch(e=>console.log(JSON.stringify({error:e.name,message:e.message})))" >"$tmp/evolution-probe.json" 2>&1 || true
          python3 - "$tmp/runtime.env" "$tmp/evolution-probe.json" <<'PY' >&2
import json, sys
from pathlib import Path
secrets = [line.split("=", 1)[1] for line in Path(sys.argv[1]).read_text().splitlines() if line.startswith(("EVOLUTION_API_KEY=", "EVOLUTION_POSTGRES_PASSWORD=", "EVOLUTION_DATABASE_URL="))]
probe = Path(sys.argv[2]).read_text(errors="replace")
for secret in secrets:
    if secret:
        probe = probe.replace(secret, "[REDACTED]")
print(probe, end="")
PY
          docker logs --tail 80 "$id" >"$tmp/evolution.log" 2>&1 || true
          python3 - "$tmp/runtime.env" "$tmp/evolution.log" <<'PY' >&2
import sys
from pathlib import Path
secrets = [line.split("=", 1)[1] for line in Path(sys.argv[1]).read_text().splitlines() if line.startswith(("EVOLUTION_API_KEY=", "EVOLUTION_POSTGRES_PASSWORD=", "EVOLUTION_DATABASE_URL="))]
log = Path(sys.argv[2]).read_text(errors="replace")
for secret in secrets:
    if secret:
        log = log.replace(secret, "[REDACTED]")
print(log, end="")
PY
        else
          docker logs --tail 60 "$id" >&2 || true
        fi
      fi
    done
  fi
  "${compose[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$tmp"
  exit "$rc"
}
trap cleanup EXIT

python3 - "$tmp/runtime.env" <<'PY'
import os
import secrets
import sys
from pathlib import Path

api_key = secrets.token_hex(32)
postgres_password = secrets.token_hex(32)
content = "\n".join(
    [
        f"EVOLUTION_API_KEY={api_key}",
        f"EVOLUTION_POSTGRES_PASSWORD={postgres_password}",
        f"EVOLUTION_DATABASE_URL=postgresql://evolution:{postgres_password}@postgres:5432/evolution",
        "EVOLUTION_SERVER_URL=http://evolution:8080",
        "EVOLUTION_ALLOWED_ORIGIN=http://127.0.0.1",
    ]
) + "\n"
fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as f:
    f.write(content)
PY

# Keep the normal network names and service topology while disabling all egress.
cat >"$tmp/ci-network.yaml" <<'YAML'
services:
  evolution: { networks: [evolution_private, evolution_egress] }
networks:
  evolution_egress: { internal: true }
YAML

# Quiet mode validates interpolation without rendering secrets to CI logs.
"${compose[@]}" config --quiet
"${compose[@]}" up --detach --wait --wait-timeout 240

docker exec "${project}-redis-1" redis-cli ping | grep -qx PONG
docker exec "${project}-postgres-1" pg_isready -U evolution -d evolution
docker exec "${project}-evolution-1" node -e "fetch('http://127.0.0.1:8080/instance/fetchInstances',{headers:{apikey:process.env.AUTHENTICATION_API_KEY,origin:process.env.CORS_ORIGIN}}).then(r=>{if(r.status!==200)process.exit(1)}).catch(()=>process.exit(1))"

# Check the effective container hardening without exposing its environment.
docker inspect "${project}-evolution-1" | python3 -c '
import json, sys
import subprocess
c=json.load(sys.stdin)[0]
assert c["HostConfig"]["ReadonlyRootfs"] is True
assert "ALL" in (c["HostConfig"].get("CapDrop") or [])
assert not c["HostConfig"].get("CapAdd")
assert "no-new-privileges:true" in c["HostConfig"].get("SecurityOpt", [])
assert "b2712c06caf333c7a7ade3bbbdd25f70c32abb74537ec75f786c24c99675deb3" in c["Config"]["Image"]
assert not any(p and any(b.get("HostPort") for b in p) for p in (c["NetworkSettings"].get("Ports") or {}).values())
mounts={m["Destination"]:m for m in c["Mounts"]}
assert mounts["/evolution/instances"]["Type"] == "volume" and mounts["/evolution/instances"]["RW"] is True
assert mounts["/evolution/prisma"]["Type"] == "volume" and mounts["/evolution/prisma"]["RW"] is True
assert mounts["/evolution/node_modules/.prisma"]["Type"] == "volume" and mounts["/evolution/node_modules/.prisma"]["RW"] is True
assert "/tmp" in (c["HostConfig"].get("Tmpfs") or {})
assert c["State"]["Health"]["Status"] == "healthy"
for network in c["NetworkSettings"]["Networks"]:
    info=json.loads(subprocess.check_output(["docker", "network", "inspect", network], text=True))[0]
    assert info["Internal"] is True, network
env=dict(item.split("=",1) for item in c["Config"]["Env"] if "=" in item)
assert "CONFIG_SESSION_PHONE_VERSION" not in env
assert env["TELEMETRY_ENABLED"] == "false"
assert env["DATABASE_SAVE_DATA_INSTANCE"] == "true"
for name in ("DATABASE_SAVE_DATA_NEW_MESSAGE", "DATABASE_SAVE_MESSAGE_UPDATE", "DATABASE_SAVE_DATA_CONTACTS", "DATABASE_SAVE_DATA_CHATS", "DATABASE_SAVE_DATA_HISTORIC", "DATABASE_SAVE_DATA_LABELS", "CACHE_REDIS_SAVE_INSTANCES"):
    assert env[name] == "false", name
'
docker exec "${project}-evolution-1" node -e "require('fs').accessSync('/tmp',require('fs').constants.W_OK)"

for service in redis postgres; do
  docker inspect "${project}-${service}-1" | python3 -c '
import json, sys
c=json.load(sys.stdin)[0]
assert c["HostConfig"]["ReadonlyRootfs"] is True
assert "ALL" in (c["HostConfig"].get("CapDrop") or [])
assert not c["HostConfig"].get("CapAdd")
assert "no-new-privileges:true" in c["HostConfig"].get("SecurityOpt", [])
if "redis" in c["Name"]: assert c["Config"]["User"] == "redis"
assert c["State"]["Health"]["Status"] == "healthy"
assert not any(p and any(b.get("HostPort") for b in p) for p in (c["NetworkSettings"].get("Ports") or {}).values())
'
  if [ "$service" = redis ]; then
    docker inspect "${project}-redis-1" | python3 -c 'import json,sys; c=json.load(sys.stdin)[0]; assert "02419de7eddf55aa5bcf49efb74e88fa8d931b4d77c07eff8a6b2144472b6952" in c["Config"]["Image"]; m={x["Destination"]:x for x in c["Mounts"]}; assert m["/data"]["Type"]=="volume" and m["/data"]["RW"]; assert "/tmp" in (c["HostConfig"].get("Tmpfs") or {})'
    docker exec --user redis "${project}-redis-1" sh -c 'test -w /data && test -w /tmp'
  else
    docker inspect "${project}-postgres-1" | python3 -c 'import json,sys; c=json.load(sys.stdin)[0]; assert c["Config"]["User"]=="70:70"; assert "6567bca8d7bc8c82c5922425a0baee57be8402df92bae5eacad5f01ae9544daa" in c["Config"]["Image"]; m={x["Destination"]:x for x in c["Mounts"]}; assert m["/var/lib/postgresql/data"]["Type"]=="volume" and m["/var/lib/postgresql/data"]["RW"]; t=c["HostConfig"].get("Tmpfs") or {}; assert "/tmp" in t and "/var/run/postgresql" in t'
    docker exec --user postgres "${project}-postgres-1" sh -c 'test -w /var/lib/postgresql/data && test -w /tmp && test -w /var/run/postgresql'
  fi
done

# Prove that the session directory is writable and survives container recreation.
docker exec "${project}-evolution-1" node -e "require('fs').writeFileSync('/evolution/instances/.runtime-smoke', 'ok')"
"${compose[@]}" up --detach --wait --wait-timeout 240 --force-recreate evolution >/dev/null
docker exec "${project}-evolution-1" node -e "if(require('fs').readFileSync('/evolution/instances/.runtime-smoke','utf8')!=='ok')process.exit(1);require('fs').unlinkSync('/evolution/instances/.runtime-smoke')"
printf '%s\n' 'Evolution runtime smoke passed (pinned services, isolated networks, persistent sessions, no pairing or sends).'
