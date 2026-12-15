#!/usr/bin/env bash
# Encrypted, consistent snapshot of Evolution's database and session volume. Never run against HML.
set -Eeuo pipefail
umask 077
die() { echo "ERRO: $*" >&2; exit 1; }
: "${KOINON_EVOLUTION_ENV_FILE:?set path to the 0600 production Evolution env file}"
: "${KOINON_EVOLUTION_BACKUP_DIR:?set encrypted backup directory}"
: "${KOINON_EVOLUTION_AGE_RECIPIENT:?set an age public recipient (age1...) }"
[ "$(stat -c '%a' "$KOINON_EVOLUTION_ENV_FILE")" = 600 ] || die "Evolution env file must be mode 600"
[[ "$KOINON_EVOLUTION_AGE_RECIPIENT" =~ ^age1[0-9a-z]+$ ]] || die "invalid age recipient"
command -v age >/dev/null || die "age binary is required"
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
project=salmo23-evolution-production
compose=(docker compose --project-directory "$repo" --project-name "$project" \
  --env-file "$KOINON_EVOLUTION_ENV_FILE" -f "$repo/deploy/evolution/compose.yaml" \
  -f "$repo/deploy/evolution/compose.production.yaml")
mkdir -p "$KOINON_EVOLUTION_BACKUP_DIR"
chmod 700 "$KOINON_EVOLUTION_BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
db_file="$KOINON_EVOLUTION_BACKUP_DIR/evolution-$stamp.pgdump.age"
session_file="$KOINON_EVOLUTION_BACKUP_DIR/evolution-sessions-$stamp.tar.gz.age"
pg_id="$("${compose[@]}" ps -q postgres)"
[ -n "$pg_id" ] || die "production Evolution PostgreSQL container is missing"
image_id="$(docker inspect -f '{{.Image}}' "$pg_id")"
volume="$project"_evolution_instances
docker volume inspect "$volume" >/dev/null 2>&1 || die "production Evolution instance volume is missing"
was_running=0
if [ -n "$("${compose[@]}" ps -q --status running evolution)" ]; then
  was_running=1
  "${compose[@]}" stop evolution >/dev/null
fi
restart_evolution() { [ "$was_running" = 1 ] && "${compose[@]}" start evolution >/dev/null || true; }
trap restart_evolution EXIT

"${compose[@]}" exec -T postgres pg_dump -U evolution -d evolution --format=custom --no-owner \
  | age -r "$KOINON_EVOLUTION_AGE_RECIPIENT" -o "$db_file"
docker run --rm --network none --read-only --cap-drop ALL --cap-add DAC_READ_SEARCH \
  --security-opt no-new-privileges:true \
  --mount "type=volume,source=$volume,target=/source,readonly" \
  --entrypoint /bin/sh "$image_id" -c 'tar -czf - -C /source .' \
  | age -r "$KOINON_EVOLUTION_AGE_RECIPIENT" -o "$session_file"
(
  cd "$KOINON_EVOLUTION_BACKUP_DIR"
  sha256sum "$(basename "$db_file")" "$(basename "$session_file")" > "evolution-$stamp.sha256"
)
chmod 600 "$db_file" "$session_file" "$KOINON_EVOLUTION_BACKUP_DIR/evolution-$stamp.sha256"
echo "Encrypted Evolution database and session backups created: $stamp"
