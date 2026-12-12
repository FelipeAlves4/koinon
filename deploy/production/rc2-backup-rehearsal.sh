#!/usr/bin/env bash
# RC2 · backup do Supabase de produção, prova de restauração e ensaio das 15 migrations numa CÓPIA descartável.
# No banco de produção só LÊ (pg_dump e select). Não aplica nada nele. NÃO foi executado antes de chegar à VPS.
# Uso (VPS): sudo bash rc2-backup-rehearsal.sh
set -euo pipefail
umask 077

IMAGE=public.ecr.aws/supabase/postgres:17.11.0.018
APP=/opt/koinon/app
BASE=cb462460d66cd960797053febf2e05d6b2f34694
TARGET=3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
ENVFILE=/etc/koinon/db.env
OUT="/srv/backups/salmo23/pre-rc2-$(date -u +%Y%m%dT%H%M%SZ)"
NAME="s23-ensaio-$$"

die() { echo "PARE: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "rode com sudo."
repo() { git -c safe.directory="$APP" -C "$APP" "$@"; }
repo cat-file -e "$TARGET^{commit}" || die "o commit $TARGET não está em $APP (faça o fetch antes)."

install -d -m 700 /etc/koinon /srv/backups/salmo23 "$OUT"
if [ ! -f "$ENVFILE" ]; then
  echo "Dados do Supabase de PRODUÇÃO (painel > Connect > Session pooler)."
  read -rp "Host: " h; read -rp "Usuário (postgres.<ref>): " u; read -rsp "Senha do banco: " s; echo
  printf 'PGHOST=%s\nPGPORT=5432\nPGUSER=%s\nPGPASSWORD=%s\nPGDATABASE=postgres\nPGSSLMODE=require\n' "$h" "$u" "$s" > "$ENVFILE"
  unset s
fi
chmod 600 "$ENVFILE"

src() { docker run --rm -i --env-file "$ENVFILE" -v "$OUT:/backup" "$IMAGE" "$@"; }

cat > "$OUT/counts.sql" <<'SQL'
select format('select %L || ''|'' || count(*) from %I.%I;', schemaname || '.' || tablename, schemaname, tablename)
  from pg_tables where schemaname in ('public','auth','koinon_private','koinon_whatsapp','supabase_migrations')
  order by schemaname, tablename
\gexec
SQL

echo "== 1/5 estado atual (somente leitura)"
src psql -v ON_ERROR_STOP=1 -c "select provider, issuer, audience, enabled from koinon_private.identity_issuers" \
  -c "select count(*) as admins_globais from public.platform_administrators where active" \
  -c "select (select count(*) from auth.users) as usuarios, (select count(*) from public.organizations) as igrejas" \
  -c "select count(*) as migrations, max(version) as ultima from supabase_migrations.schema_migrations" \
  -c "select to_regclass('storage.objects') is not null as tem_storage"

echo "== 2/5 backup"
src pg_dump -Fc --no-owner --schema=public --schema=auth --schema=koinon_private --schema=koinon_whatsapp \
  --schema=supabase_migrations -f /backup/db.dump
src psql -v ON_ERROR_STOP=1 -qAt -f - < "$OUT/counts.sql" > "$OUT/counts.source"
src psql -v ON_ERROR_STOP=1 -qAt -c "select rolname from pg_roles where rolname like 'koinon%'" > "$OUT/roles.txt"
(cd "$OUT" && sha256sum db.dump > db.dump.sha256 && sha256sum -c --quiet db.dump.sha256)

echo "== 3/5 restaurando numa cópia descartável"
pw="$(head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \n')"
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$NAME" --network none --memory 1g -e POSTGRES_PASSWORD="$pw" -e PGPASSWORD="$pw" \
  -e POSTGRES_HOST=/var/run/postgresql "$IMAGE" postgres -c config_file=/etc/postgresql/postgresql.conf >/dev/null
for _ in $(seq 1 90); do docker exec "$NAME" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 2; done
docker exec "$NAME" pg_isready -h 127.0.0.1 -U postgres >/dev/null || die "o Postgres descartável não subiu."
adm() { docker exec -i "$NAME" psql -h 127.0.0.1 -U supabase_admin -v ON_ERROR_STOP=1 -q "$@"; }
while read -r role; do
  [[ "$role" =~ ^koinon[a-z0-9_]*$ ]] && adm -d postgres -c "create role $role nologin" </dev/null || true
done < "$OUT/roles.txt"
adm -d postgres -c "create database ensaio owner postgres template template0"
adm -d ensaio -c "create schema extensions; create extension pgcrypto with schema extensions; grant usage on schema extensions to postgres, anon, authenticated, service_role"
docker exec -i "$NAME" pg_restore -h 127.0.0.1 -U supabase_admin -d ensaio --no-owner --no-privileges --role=postgres \
  < "$OUT/db.dump" > "$OUT/restore.log" 2>&1 || true
echo "avisos/erros do pg_restore: $(grep -c 'error:' "$OUT/restore.log" || true) (log: $OUT/restore.log)"

echo "== 4/5 conferindo contagem de linhas por tabela"
adm -d ensaio -At -f - < "$OUT/counts.sql" > "$OUT/counts.restored"
diff "$OUT/counts.source" "$OUT/counts.restored" || die "a cópia restaurada difere da origem. NÃO siga."
echo "OK: $(wc -l < "$OUT/counts.source") tabelas com a mesma contagem."

echo "== 5/5 ensaiando as migrations na cópia"
mapfile -t files < <(repo diff --name-only --diff-filter=A "$BASE" "$TARGET" -- supabase/migrations)
[ "${#files[@]}" = 15 ] || die "esperava 15 migrations, achei ${#files[@]}."
for f in "${files[@]}"; do
  repo show "$TARGET:$f" | docker exec -i "$NAME" psql -h 127.0.0.1 -U postgres -d ensaio -v ON_ERROR_STOP=1 -q -1 -f - \
    > "$OUT/ensaio.log" 2>&1 || { tail -n 15 "$OUT/ensaio.log" >&2; die "falhou no ensaio: $f. A produção NÃO foi alterada."; }
  echo "ok $(basename "$f")"
done
echo
echo "ENSAIO APROVADO. Backup: $OUT/db.dump (copie para fora da VPS). Ao terminar o dia, apague $ENVFILE."
