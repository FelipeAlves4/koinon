#!/usr/bin/env bash
# Salmo23 v1 · backup do Supabase de produção, prova de restauração e ensaio das migrations novas numa CÓPIA descartável.
# No banco de produção só LÊ. Qualquer erro de restauração ou diferença de conteúdo/estrutura interrompe o script.
# Uso (VPS): sudo bash rc2-backup-rehearsal.sh
#      retomar o ensaio a partir de um dump já feito, sem conectar à produção e sem alterar a pasta original:
#            sudo bash rc2-backup-rehearsal.sh --retomar /srv/backups/salmo23/pre-salmo23-v1-<data>
set -euo pipefail
umask 077

# A cópia precisa ser do mesmo minor do servidor ou mais novo: o 17.12 grava a opção de coluna pg_attver, que o 17.11 recusa.
IMAGE=public.ecr.aws/supabase/postgres:17.12.0.006
BASE="${S23_MIGRATION_BASE:-23fbc9fc59212c72259ab576e890c951be3f5b90}"
TARGET="${S23_MIGRATION_TARGET:-HEAD}"
EXPECTED_MIGRATION_COUNT="${S23_EXPECTED_MIGRATION_COUNT:-5}"
APP=/opt/koinon/app
PRODENV=/opt/koinon/config/production.env
ENVFILE=/etc/koinon/db.env
BACKUPS=/srv/backups/salmo23
NET=bridge
CI_MODE=0
# Só o teste automatizado (banco sintético local) pode trocar origem e caminhos.
if [ "${GITHUB_ACTIONS:-}" = true ] && [ -n "${S23_CI_ENVFILE:-}" ] && grep -qx 'PGHOST=127.0.0.1' "$S23_CI_ENVFILE"; then
  CI_MODE=1; APP="$S23_CI_APP"; ENVFILE="$S23_CI_ENVFILE"; BACKUPS="$S23_CI_BACKUPS"; NET=host
  IMAGE="${S23_CI_IMAGE:-$IMAGE}"
fi
RESUME=""
if [ "${1:-}" = "--retomar" ]; then RESUME="${2:?informe a pasta do backup}"; fi
OUT="$BACKUPS/${RESUME:+retomada-}pre-salmo23-v1-$(date -u +%Y%m%dT%H%M%SZ)"
NAME="s23-ensaio-$$"

die() { echo "PARE: $*" >&2; exit 1; }
cleanup() {
  docker rm -f -v "$NAME" >/dev/null 2>&1 || true   # a cópia e o volume dela somem
  rm -f "$ENVFILE"                                   # a senha não fica no disco
}
[ "$(id -u)" = 0 ] || die "rode com sudo."
repo() { git -c safe.directory="$APP" -C "$APP" "$@"; }
repo cat-file -e "$TARGET^{commit}" || die "o commit $TARGET não está em $APP (faça o fetch antes)."
install -d -m 700 "$(dirname "$ENVFILE")" "$BACKUPS" "$OUT"
trap cleanup EXIT

if [ "$CI_MODE" = 0 ]; then
  url="$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$PRODENV" | tail -n1 | cut -d= -f2- | tr -d '\r"' | sed 's#/*$##')"
  [[ "$url" =~ ^https://([a-z0-9]{20})\.supabase\.co$ ]] || die "a URL do Supabase em production.env não é https://<ref>.supabase.co."
  ref="${BASH_REMATCH[1]}"
  issuer="$url/auth/v1"
else
  issuer=http://127.0.0.1:54321/auth/v1
fi
if [ "$CI_MODE" = 0 ] && [ -z "$RESUME" ]; then
  echo "Projeto de produção, segundo $PRODENV: $ref"
  read -rp "Confira no painel do Supabase e digite o ref para continuar: " typed
  [ "$typed" = "$ref" ] || die "ref não confere; nada foi feito."
  echo "Dados de conexão (painel do projeto $ref > Connect > Session pooler)."
  read -rp "Host: " h; read -rp "Usuário (postgres.$ref): " u; read -rsp "Senha do banco: " s; echo
  { [[ "$h" == *.pooler.supabase.com && "$u" == "postgres.$ref" ]] || [[ "$h" == "db.$ref.supabase.co" && "$u" == postgres ]]; } \
    || die "host/usuário não pertencem ao projeto $ref; nada foi feito."
  printf 'PGHOST=%s\nPGPORT=5432\nPGUSER=%s\nPGPASSWORD=%s\nPGDATABASE=postgres\nPGSSLMODE=require\n' "$h" "$u" "$s" > "$ENVFILE"
  unset s
fi
[ -n "$RESUME" ] || chmod 600 "$ENVFILE"

src() { docker run --rm -i --network "$NET" --env-file "$ENVFILE" "$IMAGE" "$@"; }
S="('public','auth','koinon_private','koinon_whatsapp','supabase_migrations')"
APPS="('public','koinon_private','koinon_whatsapp')"

# Impressão digital: conteúdo de cada tabela, funções, políticas, RLS, gatilhos, restrições, índices, permissões e identidades.
cat > "$OUT/fingerprint.sql" <<SQL
set search_path = '';
set timezone = 'UTC';
set datestyle = 'ISO, YMD';
set intervalstyle = 'postgres';
set extra_float_digits = 1;
set bytea_output = 'hex';
select format('select %L || ''|'' || count(*) || ''|'' || coalesce(md5(string_agg(h, '''' order by h)), ''-'') from (select md5(zz_row::text) as h from %I.%I as zz_row) s;',
              'linhas:' || schemaname || '.' || tablename, schemaname, tablename)
  from pg_tables where schemaname in $S order by schemaname, tablename
\gexec
select 'funcao:' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')|' || md5(pg_get_functiondef(p.oid))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in $S and p.prokind in ('f','p')
   and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
 order by 1;
select 'politica:' || schemaname || '.' || tablename || '.' || policyname || '|' || md5(concat_ws('#', permissive, roles::text, cmd, qual, with_check))
  from pg_policies where schemaname in $S order by 1;
select 'rls:' || n.nspname || '.' || c.relname || '|' || c.relrowsecurity || '|' || c.relforcerowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in $S and c.relkind in ('r','p') order by 1;
select 'gatilho:' || n.nspname || '.' || c.relname || '.' || t.tgname || '|' || md5(pg_get_triggerdef(t.oid)) || '|' || t.tgenabled::text
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in $S and not t.tgisinternal order by 1;
select 'restricao:' || n.nspname || '.' || c.relname || '.' || k.conname || '|' || k.contype::text || '|' || k.convalidated
  from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname in $S order by 1;
select 'indice:' || schemaname || '.' || indexname || '|' || md5(indexdef) from pg_indexes where schemaname in $S order by 1;
select distinct 'permissao:' || n.nspname || '.' || c.relname || '|' || coalesce(r.rolname, 'PUBLIC') || '|' || a.privilege_type
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee
 where n.nspname in $APPS and a.grantee <> c.relowner and coalesce(r.rolname, 'PUBLIC') not in ('postgres','supabase_admin') order by 1;
select distinct 'execucao:' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')|' || coalesce(r.rolname, 'PUBLIC')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles r on r.oid = a.grantee
 where n.nspname in $APPS and a.grantee <> p.proowner and coalesce(r.rolname, 'PUBLIC') not in ('postgres','supabase_admin') order by 1;
select 'identidade:usuarios_sem_identidade|' || count(*) from auth.users u left join koinon_private.identities i on i.id = u.id where i.id is null;
select 'identidade:usuarios_sem_vinculo|' || count(*) from auth.users u
  where not exists (select 1 from koinon_private.identity_links l where l.identity_id = u.id and l.provider = 'supabase');
SQL

if [ -z "$RESUME" ]; then
echo "== 1/5 identidade do banco e estado atual (somente leitura)"
ok="$(src psql -v ON_ERROR_STOP=1 -qAt -c "select count(*) from koinon_private.identity_issuers where provider = 'supabase' and enabled and issuer = '$issuer'")"
[ "$ok" = 1 ] || die "o banco conectado não tem o emissor $issuer habilitado: confirme o projeto. Nenhum dump foi feito."
src psql -v ON_ERROR_STOP=1 -c "select current_setting('server_version') as postgres" \
  -c "select (select count(*) from auth.users) as usuarios, (select count(*) from public.organizations) as igrejas, (select count(*) from public.platform_administrators where active) as admins_globais" \
  -c "select count(*) as migrations, max(version) as ultima from supabase_migrations.schema_migrations"

origem_num="$(src psql -v ON_ERROR_STOP=1 -qAt -c "show server_version_num")"
copia_ver="$(docker run --rm "$IMAGE" postgres --version | grep -oE '[0-9]+\.[0-9]+' | head -n1)"
copia_num=$(( ${copia_ver%.*} * 10000 + ${copia_ver#*.} ))
[[ "$origem_num" =~ ^[0-9]+$ ]] && (( origem_num / 10000 == copia_num / 10000 && copia_num >= origem_num )) \
  || die "a imagem de ensaio ($copia_ver) é mais antiga ou de outra versão que o servidor ($origem_num). Nenhum dump foi feito."

echo "== 2/5 backup"
src psql -v ON_ERROR_STOP=1 -qAt -f - < "$OUT/fingerprint.sql" > "$OUT/origem.txt"
src pg_dump -Fc --schema=public --schema=auth --schema=koinon_private --schema=koinon_whatsapp --schema=supabase_migrations > "$OUT/db.dump"
src psql -v ON_ERROR_STOP=1 -qAt -f - < "$OUT/fingerprint.sql" > "$OUT/origem-depois.txt"
diff -q "$OUT/origem.txt" "$OUT/origem-depois.txt" >/dev/null || die "houve escrita no banco durante o backup; rode de novo."
src psql -v ON_ERROR_STOP=1 -qAt -c "select format('do \$r\$ begin create role %I nologin; exception when duplicate_object or unique_violation then null; end \$r\$;', rolname) from pg_roles where rolname !~ '^pg_'" > "$OUT/roles.sql"
(cd "$OUT" && sha256sum db.dump > db.dump.sha256 && sha256sum -c --quiet db.dump.sha256)
else
  echo "== 1-2/5 retomando o backup $RESUME (somente leitura; produção não é acessada)"
  for f in db.dump db.dump.sha256 origem.txt origem-depois.txt roles.sql; do
    [ -s "$RESUME/$f" ] || die "falta $f em $RESUME."
  done
  (cd "$RESUME" && sha256sum -c --quiet db.dump.sha256) || die "o checksum do dump não confere."
  diff -q "$RESUME/origem.txt" "$RESUME/origem-depois.txt" >/dev/null || die "a impressão digital da origem não é estável."
  cp "$RESUME/db.dump" "$RESUME/db.dump.sha256" "$RESUME/origem.txt" "$RESUME/roles.sql" "$OUT/"
  (cd "$OUT" && sha256sum -c --quiet db.dump.sha256) || die "a cópia do dump não confere."
fi

echo "== 3/5 restaurando numa cópia descartável, sem rede"
pw="$(head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \n')"
docker run -d --name "$NAME" --network none --memory 1g -e POSTGRES_PASSWORD="$pw" -e PGPASSWORD="$pw" \
  -e POSTGRES_HOST=/var/run/postgresql "$IMAGE" postgres -c config_file=/etc/postgresql/postgresql.conf >/dev/null
for _ in $(seq 1 90); do docker exec "$NAME" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 2; done
docker exec "$NAME" pg_isready -h 127.0.0.1 -U postgres >/dev/null || die "o Postgres descartável não subiu."
adm() { docker exec -i "$NAME" psql -h 127.0.0.1 -U supabase_admin -v ON_ERROR_STOP=1 -q "$@"; }
adm -d postgres -f - < "$OUT/roles.sql"
adm -d postgres -c "create database ensaio owner postgres template template0" </dev/null
adm -d ensaio -c 'create schema extensions; create extension pgcrypto with schema extensions; create extension "uuid-ossp" with schema extensions; grant usage on schema extensions to public' </dev/null
docker cp "$OUT/db.dump" "$NAME:/tmp/db.dump"
# Privilégios padrão pertencem a papéis internos do Supabase e não fazem parte dos dados; todo o resto é restaurado.
docker exec "$NAME" sh -c 'pg_restore -l /tmp/db.dump > /tmp/toc && grep -v " DEFAULT ACL " /tmp/toc > /tmp/toc.use'
if docker exec "$NAME" grep -q ' SCHEMA - public ' /tmp/toc.use; then adm -d ensaio -c "drop schema public" </dev/null; fi
docker exec "$NAME" pg_restore -h 127.0.0.1 -U supabase_admin -d ensaio --no-owner --role=postgres --exit-on-error \
  -L /tmp/toc.use /tmp/db.dump > "$OUT/restore.log" 2>&1 || { tail -n 20 "$OUT/restore.log" >&2; die "pg_restore falhou (log: $OUT/restore.log)."; }
if grep -qE 'error:|ERROR:' "$OUT/restore.log"; then tail -n 20 "$OUT/restore.log" >&2; die "o pg_restore registrou erros."; fi

echo "== 4/5 comparando conteúdo, funções, políticas, permissões e identidades"
adm -d ensaio -At -f - < "$OUT/fingerprint.sql" > "$OUT/copia.txt"
diff "$OUT/origem.txt" "$OUT/copia.txt" > "$OUT/diferencas.txt" || { head -n 30 "$OUT/diferencas.txt" >&2; die "a cópia difere da origem (lista completa: $OUT/diferencas.txt)."; }
n="$(adm -d ensaio -At -c "select count(*) from koinon_private.identity_issuers where provider = 'supabase' and enabled and issuer = '$issuer'" </dev/null)"
[ "$n" = 1 ] || die "a cópia não tem o emissor $issuer: o dump não é deste projeto."
grep -qx 'identidade:usuarios_sem_identidade|0' "$OUT/copia.txt" || die "há usuários sem identidade canônica."
grep -qx 'identidade:usuarios_sem_vinculo|0' "$OUT/copia.txt" || die "há usuários sem vínculo de identidade."
for kind in linhas funcao politica rls gatilho restricao indice permissao execucao; do
  n="$(grep -c "^$kind:" "$OUT/copia.txt" || true)"; [ "$n" -gt 0 ] || die "nenhum item do tipo $kind: a verificação não vale."
  echo "  igual: $kind ($n)"
done

echo "== 5/5 ensaiando as migrations na cópia"
# Conteúdo anterior, coluna a coluna, para provar que as migrations não o alteram.
cat > "$OUT/preservar.sql" <<SQL
select format('select %L || ''|'' || count(*) || ''|'' || coalesce(md5(string_agg(h, '''' order by h)), ''-'') from (select md5(row(%s)::text) as h from %I.%I) s;',
              c.table_schema || '.' || c.table_name, string_agg(quote_ident(c.column_name), ',' order by c.ordinal_position), c.table_schema, c.table_name)
  from information_schema.columns c join pg_tables t on t.schemaname = c.table_schema and t.tablename = c.table_name
 where c.table_schema in ('public','auth','koinon_private','koinon_whatsapp')
 group by c.table_schema, c.table_name order by c.table_schema, c.table_name;
SQL
adm -d ensaio -At -f - < "$OUT/preservar.sql" > "$OUT/preservar-consultas.sql"
adm -d ensaio -At -f - < "$OUT/preservar-consultas.sql" > "$OUT/antes.txt"
mapfile -t files < <(repo diff --name-only --diff-filter=A "$BASE" "$TARGET" -- supabase/migrations)
[ "${#files[@]}" = "$EXPECTED_MIGRATION_COUNT" ] || die "esperava $EXPECTED_MIGRATION_COUNT migrations novas entre $BASE e $TARGET, achei ${#files[@]}."
for f in "${files[@]}"; do
  repo show "$TARGET:$f" | docker exec -i "$NAME" psql -h 127.0.0.1 -U postgres -d ensaio -v ON_ERROR_STOP=1 -q -1 -f - \
    > "$OUT/ensaio.log" 2>&1 || { tail -n 15 "$OUT/ensaio.log" >&2; die "falhou no ensaio: $f. A produção NÃO foi alterada."; }
  echo "  ok $(basename "$f")"
done
adm -d ensaio -At -f - < "$OUT/preservar-consultas.sql" > "$OUT/depois.txt"
diff "$OUT/antes.txt" "$OUT/depois.txt" || die "as migrations alteraram conteúdo que já existia."
sem_rls="$(adm -d ensaio -At -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity" </dev/null)"
[ "$sem_rls" = 0 ] || die "$sem_rls tabela(s) pública(s) sem RLS depois das migrations."
orphans="$(adm -d ensaio -At -c "select count(*) from auth.users u left join koinon_private.identities i on i.id = u.id where i.id is null" </dev/null)"
[ "$orphans" = 0 ] || die "identidades perdidas depois das migrations."
chmod 600 "$OUT"/*
echo
echo "ENSAIO APROVADO. Conteúdo anterior preservado. Backup: $OUT/db.dump (copie para fora da VPS)."
