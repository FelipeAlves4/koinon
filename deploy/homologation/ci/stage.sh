#!/usr/bin/env bash
# SOMENTE CI (homologation-validation.yml): etapas da validação da infraestrutura de homologação num runner descartável.
# Reaproveita as funções e os scripts REAIS de deploy/homologation (lib.sh, init.sh, up.sh, status.sh, down.sh): o que roda aqui é o que a fase 2 rodará.
# Uso (a partir de /opt/koinon-hml/app): bash deploy/homologation/ci/stage.sh <etapa>
# Etapas: cold-start | static | bundle | db-checks | auth-checks | verify-db | verify-auth-tls | verify-security | ui | ui-px06 | wa-lab | wa-meta | collect | down
# cold-start = instalação do zero com o up.sh REAL (sem imagens nem segredos prévios), exatamente como a 1ª subida na VPS.
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"
[ "${GITHUB_ACTIONS:-}" = "true" ] || die "este script só roda no GitHub Actions (runner descartável)."
CI_DIR="$HML_DIR/ci"
EVID="${HML_EVIDENCE_DIR:?defina HML_EVIDENCE_DIR}"
TMP="${HML_CI_TMP:?defina HML_CI_TMP}"
mkdir -p "$EVID"
stage="${1:?etapa}"
guard_identity
set_version
# Os comandos Docker de verificação seguem o MESMO acesso dos scripts reais: direto ou por sudo (sem herdar ambiente).
DOCKER_VIA_SUDO="$([ "${DOCKER[0]}" = "sudo" ] && echo 1 || echo 0)"
# Função LOCAL deste script (não exportada: os scripts reais chamados daqui decidem o acesso sozinhos).
docker() { if [ "${DOCKER_VIA_SUDO:-0}" = 1 ]; then sudo docker "$@"; else command docker "$@"; fi; }

FAILED=0
check() { # descrição comando...
  local desc="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$desc"; echo "PASS $desc" >> "$EVID/checks.log"
  else printf '%sFALHA%s %s\n' "$c_red" "$c_off" "$desc" >&2; echo "FAIL $desc" >> "$EVID/checks.log"; FAILED=1; fi
}
finish() { [ "$FAILED" -eq 0 ] || die "etapa $stage: há verificações reprovadas (veja acima)."; ok "etapa $stage concluída"; }

psql_db() { dc exec -T db psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
sql_true() { [ "$(psql_db -qAt -c "$1" 2>/dev/null | tr -d '[:space:]')" = "t" ]; }
sql_val() { psql_db -qAt -c "$1" | tr -d '[:space:]'; }

# Mede duração e os piores valores do host durante um comando (amostra a cada 4 s).
timed() {
  local name="$1"; shift
  local csv="$EVID/samples-$name.csv" t0=$SECONDS st=0 sampler
  echo "epoch,mem_avail_mb,disk_free_gb,load1" > "$csv"
  ( while :; do printf '%s,%s,%s,%s\n' "$(date +%s)" "$(mem_available_mb)" "$(disk_free_gb)" "$(load1)" >> "$csv"; sleep 4; done ) &
  sampler=$!
  "$@" || st=$?
  kill "$sampler" 2>/dev/null || true; wait "$sampler" 2>/dev/null || true
  awk -F, -v n="$name" -v d="$((SECONDS - t0))" 'NR>1 { if (min=="" || $2<min) min=$2; if (dmin=="" || $3<dmin) dmin=$3; if ($4>lmax) lmax=$4 }
    END { printf "%s: duração %ds | memória disponível mínima %s MB | disco livre mínimo %s GB | carga 1 min máxima %s\n", n, d, min, dmin, lmax }' "$csv" | tee -a "$EVID/resources.txt"
  return "$st"
}

secret_keys="HML_DB_PASSWORD HML_CENTER_DB_PASSWORD HML_JWT_SECRET HML_JWT_KEYS HML_JWKS HML_ANON_KEY HML_SERVICE_KEY HML_MEMORY_SECRET HML_TELEMETRY_SECRET HML_IDEMPOTENCY_SECRET HML_E2E_PASSWORD"

case "$stage" in
cold-start)
  # Pré-condição da prova: nenhuma imagem koinon-hml e nenhum segredo (estado de uma VPS que nunca rodou a homologação).
  imgs="$(docker image ls --format '{{.Repository}}' | grep -c '^koinon-hml/' || true)"
  echo "imagens koinon-hml antes: $imgs" | tee "$EVID/cold-start.txt"
  [ "$imgs" = "0" ] || die "cold start inválido: já existem imagens koinon-hml"
  for k in $secret_keys; do [ -z "$(envval "$k")" ] || die "cold start inválido: $k já preenchido"; done
  echo "segredos antes: nenhum (hml.env só com os campos do operador)" | tee -a "$EVID/cold-start.txt"
  # Prova negativa: com o checkout em umask 077, o preflight PRECISA barrar a subida antes de qualquer build.
  set +e; neg="$(bash "$HML_DIR/preflight.sh" --mode build 2>&1)"; nst=$?; set -e
  printf '%s\n' "$neg" | sed -E 's/\x1b\[[0-9;]*m//g' | grep -E 'arquivo montado|verificação' | tee -a "$EVID/cold-start.txt"
  [ "$nst" -ne 0 ] && printf '%s\n' "$neg" | grep -q 'arquivo montado db/jwt.sql com modo 600' \
    || die "o preflight NÃO barrou os arquivos montados ilegíveis (checkout umask 077)"
  echo "preflight barrou o checkout umask 077 antes do build: ok" | tee -a "$EVID/cold-start.txt"
  set +e; timed cold-start bash "$HML_DIR/up.sh" 2>&1 | tee "$EVID/up.log"; st="${PIPESTATUS[0]}"; set -e
  for k in $secret_keys; do v="$(envval "$k")"; [ -z "$v" ] || echo "::add-mask::$v"; done
  [ "$st" -eq 0 ] || die "up.sh (instalação do zero) falhou"
  sed -E 's/\x1b\[[0-9;]*m//g' "$EVID/up.log" | grep -E 'Preflight \(|build de .* concluído|segredos gerados' | tee -a "$EVID/cold-start.txt"
  grep -q 'Preflight (build) aprovado' "$EVID/up.log" && grep -q 'Preflight (run) aprovado' "$EVID/up.log" || die "up.sh não passou pelos dois preflights"
  for k in $secret_keys; do [ -n "$(envval "$k")" ] || die "segredo $k não foi gerado"; done
  # Depois: só os arquivos montados viraram 644; segredos e diretórios privados continuam fechados; a árvore git continua limpa.
  { while read -r rel _; do stat -c "%a %U $rel" "$HML_DIR/$rel"; done < <(bind_mount_files)
    stat -c '%a %U %n' "$HML_ENV" "$HML_CONFIG_DIR/contas-de-teste.txt" "$HML_ROOT" "$HML_CONFIG_DIR" "$HML_STATE_DIR"; } | tee -a "$EVID/cold-start.txt"
  while read -r rel _; do [ "$(stat -c %a "$HML_DIR/$rel")" = 644 ] || die "$rel não ficou 644"; done < <(bind_mount_files)
  for f in "$HML_ENV" "$HML_CONFIG_DIR/contas-de-teste.txt"; do [ "$(stat -c %a "$f")" = 600 ] || die "$f deixou de ser 600"; done
  for d in "$HML_ROOT" "$HML_CONFIG_DIR" "$HML_STATE_DIR"; do [ "$(stat -c %a "$d")" = 700 ] || die "$d deixou de ser 700"; done
  [ -z "$(git -C "$HML_REPO" status --porcelain)" ] || die "a correção de permissões sujou a árvore git"
  echo "permissões: montados 644, hml.env/contas 600, diretórios 700, árvore limpa: ok" | tee -a "$EVID/cold-start.txt"
  filled="$(grep -cE '^HML_[A-Z0-9_]+=.+$' "$HML_ENV")"
  echo "campos HML_* preenchidos em hml.env: $filled (modo $(stat -c '%a' "$HML_ENV"))" | tee -a "$EVID/secrets.txt"
  docker image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep '^koinon-hml/' | tee "$EVID/images.txt"
  docker system df | tee -a "$EVID/resources.txt"
  ;;

static)
  rendered="$(mktemp "$HML_STATE_DIR/rendered.XXXXXX")"; trap 'rm -f "$rendered"' EXIT
  check "docker compose config --quiet (interpolação completa)" dc config --quiet
  dc --profile tools config --format json > "$rendered"
  { python3 "$HML_DIR/policy-check.py" "$rendered" --env "$HML_DIR/env/hml.env.example" || true
    python3 "$HML_DIR/policy-check.py" --raw "$HML_DIR/compose.yaml" || true
    python3 "$HML_DIR/policy-check.py" --raw "$HML_DIR/Caddyfile" || true; } 2>&1 | tee "$EVID/policy-check.txt"
  check "policy-check.py: política cumprida (compose renderizado, compose.yaml, Caddyfile, env de exemplo)" [ "$(grep -c 'Política da homologação cumprida' "$EVID/policy-check.txt")" -eq 3 ]
  python3 "$HML_DIR/policy-selftest.py" "$rendered" 2>&1 | tee "$EVID/policy-selftest.txt" || FAILED=1
  check "policy-selftest.py: todas as mutações perigosas reprovadas" grep -q ' 0 falha(s) do verificador' "$EVID/policy-selftest.txt"
  python3 "$CI_DIR/summarize-compose.py" "$rendered" | tee "$EVID/compose-summary.txt"
  rm -f "$rendered"; trap - EXIT
  finish
  ;;

bundle)
  img="koinon-hml/frontend:$HML_VERSION"
  # A URL interna do Supabase não pode vazar para o código do navegador (o celular nunca a resolve); a chave anon é pública por desenho.
  hits="$(docker run --rm --network none --entrypoint sh "$img" -c 'grep -rl hml-supabase /app/.next/static 2>/dev/null | wc -l')"
  echo "arquivos de .next/static que citam hml-supabase: $hits" | tee -a "$EVID/bundle.txt"
  check "bundle do navegador (.next/static) não cita hml-supabase.internal" [ "$hits" = "0" ]
  anon="$(envval HML_ANON_KEY)"
  docker run --rm --network none -e K="$anon" --entrypoint sh "$img" -c \
    'echo "arquivos em .next/static com a chave anon: $(grep -rlF "$K" /app/.next/static 2>/dev/null | wc -l)"; echo "arquivos em .next/server com a chave anon: $(grep -rlF "$K" /app/.next/server 2>/dev/null | wc -l)"' | tee -a "$EVID/bundle.txt"
  finish
  ;;

db-checks)
  dc ps db --format 'table {{.Service}}\t{{.State}}\t{{.Health}}' | tee "$EVID/db-health.txt"
  check "PostgreSQL saudável (healthcheck)" sql_true "select true"
  roles="anon authenticated service_role authenticator supabase_auth_admin supabase_admin"
  for r in $roles; do check "papel $r existe" sql_true "select exists(select 1 from pg_roles where rolname='$r')"; done
  psql_db -c "select rolname, rolsuper, rolcanlogin, rolbypassrls, rolcreatedb, rolcreaterole from pg_roles where rolname in ('anon','authenticated','service_role','authenticator','supabase_auth_admin','postgres','supabase_admin') order by 1" | tee "$EVID/db-roles-initial.txt"
  check "authenticator entra com a senha do banco de homologação (99-roles.sql aplicado)" \
    dc exec -T db sh -c 'psql "postgresql://authenticator:${PGPASSWORD}@127.0.0.1:5432/postgres" -tAc "select current_user"'
  check "supabase_auth_admin entra com a senha do banco de homologação" \
    dc exec -T db sh -c 'psql "postgresql://supabase_auth_admin:${PGPASSWORD}@127.0.0.1:5432/postgres" -tAc "select current_user"'
  check "app.settings.jwt_secret definido no banco (99-jwt.sql aplicado)" sql_true "select current_setting('app.settings.jwt_secret', true) is not null and current_setting('app.settings.jwt_secret', true) <> ''"
  check "o Postgres NÃO publica porta no host" [ -z "$(docker port "$(dc ps -q db)" 2>/dev/null)" ]
  finish
  ;;

auth-checks)
  dc ps auth --format 'table {{.Service}}\t{{.State}}\t{{.Health}}' | tee "$EVID/auth-health.txt"
  check "GoTrue /health responde" dc exec -T auth wget -qO- http://127.0.0.1:9999/health
  dc exec -T auth wget -qO- http://127.0.0.1:9999/.well-known/jwks.json > "$TMP/jwks.json" || true
  if python3 - "$TMP/jwks.json" <<'PY' | tee "$EVID/auth-jwks-direct.txt"
import json, sys
keys = json.load(open(sys.argv[1]))["keys"]
print("JWKS do GoTrue:", [{"kty": k.get("kty"), "crv": k.get("crv"), "alg": k.get("alg"), "kid": bool(k.get("kid")), "tem_chave_privada": "d" in k} for k in keys])
assert keys and all(k.get("kty") == "EC" and "d" not in k for k in keys), "JWKS deve ter só chaves EC públicas"
PY
  then ok "JWKS do GoTrue: só chave EC pública (ES256), sem material privado"; echo "PASS jwks-direct" >> "$EVID/checks.log"
  else FAILED=1; echo "FAIL jwks-direct" >> "$EVID/checks.log"; fi
  psql_db -c "select to_regclass('auth.users') is not null as auth_schema, (select count(*) from auth.schema_migrations) as auth_migrations" | tee -a "$EVID/auth-health.txt"
  finish
  ;;


verify-db)
  files="$(find "$HML_REPO/supabase/migrations" -name '*.sql' | wc -l)"
  applied="$(sql_val "select count(*) from hml_ops.state where key like 'migration:%'")"
  echo "migrations no repositório: $files | registradas como aplicadas: $applied" | tee "$EVID/migrations.txt"
  psql_db -qAt -c "select key from hml_ops.state order by at, key" >> "$EVID/migrations.txt"
  check "todas as migrations do repositório foram aplicadas" [ "$files" = "$applied" ]
  check "migration da remediação do Codex registrada" sql_true "select exists(select 1 from hml_ops.state where key = 'migration:20261216120000_pre_launch_remediation_01.sql')"
  check "função enroll_care_journey_result existe" sql_true "select to_regprocedure('public.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid)') is not null"
  check "função save_person_checked existe" sql_true "select to_regprocedure('public.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean)') is not null"
  check "seed base e seed da igreja registrados" sql_true "select count(*) = 2 from hml_ops.state where key in ('seed:base','seed:church')"
  check "4 contas sintéticas (todas @koinon.invalid) e nenhuma outra" sql_true "select count(*) = 4 and bool_and(email like '%@koinon.invalid') from auth.users"
  A=11111111-1111-4111-8111-111111111111; B=22222222-2222-4222-8222-222222222222; ISS="$(envval HML_SUPABASE_URL)/auth/v1"
  check "emissor do Auth de homologação registrado em identity_issuers" sql_true "select exists(select 1 from koinon_private.identity_issuers where provider='supabase' and enabled and issuer='$ISS')"
  psql_db -c "select o.name as organizacao, count(p.*) as pessoas, count(*) filter (where p.status='membro') as membros, count(*) filter (where p.status='visitante') as visitantes, count(*) filter (where p.status='arquivado') as arquivados from public.organizations o left join public.people p on p.organization_id=o.id group by o.name order by 1" | tee "$EVID/seed-result.txt"
  psql_db -c "select (select count(*) from public.congregations) as congregacoes, (select count(*) from public.journeys) as jornadas_legadas, (select count(*) from public.care_tasks) as tarefas, (select count(*) from public.care_journey_history) as historico" | tee -a "$EVID/seed-result.txt"
  check "seed: igreja Alfa com 24 membros, 9 visitantes novos e 3 arquivados (rotina sintética integral)" \
    sql_true "select count(*) filter (where status='membro') >= 24 and count(*) filter (where status='visitante' and name like '% (visitante)') = 9 and count(*) filter (where status='arquivado') >= 3 from public.people where organization_id='$A'"
  check "seed: duas congregações em Alfa" sql_true "select count(*) >= 2 from public.congregations where organization_id='$A'"
  # Papéis com privilégio mínimo
  psql_db -c "select rolname, rolsuper, rolcanlogin, rolbypassrls, rolcreatedb, rolcreaterole, (select string_agg(g.rolname, ',') from pg_auth_members m join pg_roles g on g.oid=m.roleid where m.member=r.oid) as membro_de from pg_roles r where rolname in ('koinon_center_local','authenticator','anon','authenticated','service_role','postgres') order by 1" | tee "$EVID/db-roles-final.txt"
  check "koinon_center_local: sem superusuário, sem bypass de RLS, sem createdb/createrole" sql_true "select not rolsuper and not rolbypassrls and not rolcreatedb and not rolcreaterole and rolcanlogin from pg_roles where rolname='koinon_center_local'"
  check "koinon_center_local pertence só a koinon_whatsapp_gateway" sql_true "select string_agg(g.rolname, ',') = 'koinon_whatsapp_gateway' from pg_auth_members m join pg_roles g on g.oid=m.roleid join pg_roles r on r.oid=m.member where r.rolname='koinon_center_local'"
  check "koinon_center_local não lê auth.users" sql_true "select not has_table_privilege('koinon_center_local','auth.users','select')"
  check "koinon_center_local não altera public.people diretamente" sql_true "select not has_table_privilege('koinon_center_local','public.people','insert') and not has_table_privilege('koinon_center_local','public.people','delete')"
  check "anon e authenticated não têm login nem bypass de RLS" sql_true "select bool_and(not rolcanlogin and not rolbypassrls and not rolsuper) from pg_roles where rolname in ('anon','authenticated')"
  check "RLS ligada em public.people, journeys e care_tasks" sql_true "select bool_and(relrowsecurity) from pg_class where oid in ('public.people'::regclass,'public.journeys'::regclass,'public.care_tasks'::regclass)"
  # Isolamento entre organizações como o PostgREST o vê: papel authenticated + claims do gestor
  iso="$(psql_db -qAt -F'|' <<SQL
select id as ma from auth.users where email='manager-alpha@koinon.invalid' \gset
select id as mb from auth.users where email='manager-beta@koinon.invalid' \gset
select id as co from auth.users where email='colleague-alpha@koinon.invalid' \gset
begin;
select set_config('request.jwt.claims', json_build_object('sub', :'ma', 'role', 'authenticated', 'aud', 'authenticated', 'iss', '$ISS')::text, true);
set local role authenticated;
select 'alfa_ve_alfa', count(*) from public.people where organization_id='$A';
select 'alfa_ve_beta', count(*) from public.people where organization_id='$B';
rollback;
begin;
select set_config('request.jwt.claims', json_build_object('sub', :'mb', 'role', 'authenticated', 'aud', 'authenticated', 'iss', '$ISS')::text, true);
set local role authenticated;
select 'beta_ve_alfa', count(*) from public.people where organization_id='$A';
select 'beta_ve_beta', count(*) from public.people where organization_id='$B';
rollback;
begin;
select set_config('request.jwt.claims', json_build_object('sub', :'co', 'role', 'authenticated', 'aud', 'authenticated', 'iss', '$ISS')::text, true);
set local role authenticated;
select 'colaborador_ve_beta', count(*) from public.people where organization_id='$B';
select 'colaborador_ve_alfa', count(*) from public.people where organization_id='$A';
rollback;
SQL
)"
  printf '%s\n' "$iso" | tee "$EVID/rls-isolation.txt"
  get() { printf '%s\n' "$iso" | awk -F'|' -v k="$1" '$1==k {print $2}'; }
  # manager-alpha tem vínculo de gestor nas DUAS organizações pelo seed oficial (auth_e2e_seed.sql); o isolamento da Alfa é provado com o colaborador, só da Alfa.
  [ "$(get alfa_ve_alfa)" -gt 0 ] && [ "$(get colaborador_ve_beta)" = "0" ] && echo "PASS RLS Alfa" >> "$EVID/checks.log" || { FAILED=1; echo "FAIL RLS Alfa" >> "$EVID/checks.log"; }
  [ "$(get beta_ve_beta)" -gt 0 ] && [ "$(get beta_ve_alfa)" = "0" ] && echo "PASS RLS Beta" >> "$EVID/checks.log" || { FAILED=1; echo "FAIL RLS Beta" >> "$EVID/checks.log"; }
  # Suítes SQL existentes do projeto (as mesmas do CI de auth-stack-smoke), todas transacionais (begin ... rollback), contra o banco de homologação
  ids="$(psql_db -qAt -F'|' -c "select (select id from auth.users where email='manager-alpha@koinon.invalid'), (select id from auth.users where email='manager-beta@koinon.invalid'), (select id from auth.users where email='colleague-alpha@koinon.invalid'), (select id from auth.users where email='admin@koinon.invalid')")"
  IFS='|' read -r ma mb co pa <<< "$ids"
  : > "$EVID/sql-suites.txt"
  # As suítes do projeto usam o emissor do Supabase CLI local (mesmo seed.sql do CI). Entra só durante as suítes e sai depois.
  psql_db -q -f - < "$HML_REPO/supabase/seed.sql"
  suites="auth_01a_identity auth_01b1_identity auth_01b2_identity auth_01b3_session care_journey_builder care_journey_step_options pre_launch_remediation forms_signup_links whatsapp_messaging whatsapp_channels whatsapp_communication_center whatsapp_cloud_channel px06_platform_membership px06_phone_connect px06_automation_remove"
  # Prova de atualização: os dados já foram usados (UI do commit base). Estas três suítes escolhem pessoas "sem jornada aberta" do seed intocado
  # e são provadas no job validate (instalação do zero); aqui rodam as demais sobre os dados preservados.
  if [ -f "$EVID/update-mode" ]; then for skip in care_journey_builder care_journey_step_options pre_launch_remediation; do suites="${suites/$skip/}"; done; echo "update-mode: suítes de seed intocado puladas (cobertas no job validate)" | tee -a "$EVID/sql-suites.txt"; fi
  for t in $suites; do
    if dc exec -T db psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 -v manager_a="$ma" -v manager_b="$mb" -v collaborator="$co" -v platform_admin="$pa" -f - < "$HML_REPO/supabase/tests/$t.sql" > "$EVID/sql-$t.log" 2>&1; then
      ok "suíte SQL $t"; echo "PASS $t" | tee -a "$EVID/sql-suites.txt" >> "$EVID/checks.log"
    else
      printf '%sFALHA%s suíte SQL %s (últimas linhas):\n' "$c_red" "$c_off" "$t" >&2; tail -n 8 "$EVID/sql-$t.log" >&2
      echo "FAIL $t" | tee -a "$EVID/sql-suites.txt" >> "$EVID/checks.log"; FAILED=1
    fi
  done
  psql_db -q -c "delete from koinon_private.identity_issuers where issuer = 'http://127.0.0.1:54321/auth/v1'"
  check "emissor local do CLI removido depois das suítes (só o de homologação fica)" sql_true "select count(*) = 1 and bool_and(issuer = '$ISS') from koinon_private.identity_issuers"
  finish
  ;;

verify-auth-tls)
  url="$(envval HML_SUPABASE_URL)"; pw="$(envval HML_E2E_PASSWORD)"
  check "Node do web confia na CA interna do Caddy (HTTPS ao Auth interno)" \
    dc exec -T web node -e "fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + '/auth/v1/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
  neg="$(dc exec -T -e NODE_EXTRA_CA_CERTS= web node -e "fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + '/auth/v1/health').then(() => { console.log('ACEITOU'); process.exit(1); }).catch(e => { console.log(e.cause && e.cause.code); process.exit(0); })" 2>&1 || true)"
  echo "controle negativo (Node sem a CA): $neg" | tee "$EVID/tls-negative.txt"
  if [ -n "$neg" ] && [ "$neg" != "ACEITOU" ]; then ok "controle negativo: sem a CA o Node RECUSA o certificado ($neg)"; echo "PASS neg-node" >> "$EVID/checks.log"
  else FAILED=1; echo "FAIL neg-node" >> "$EVID/checks.log"; printf '%sFALHA%s Node sem a CA não recusou\n' "$c_red" "$c_off" >&2; fi
  pyok="$(dc exec -T api python -c "from urllib.request import urlopen; r = urlopen('$url/auth/v1/.well-known/jwks.json', timeout=5); print(r.status)" 2>&1 | tail -n 1 || true)"
  echo "Flask (urlopen com SSL_CERT_FILE) -> JWKS: $pyok" | tee -a "$EVID/tls-negative.txt"
  check "Flask confia na CA interna (JWKS por HTTPS interno responde 200)" [ "$pyok" = "200" ]
  pyneg="$(dc exec -T api env -u SSL_CERT_FILE python -c "from urllib.request import urlopen; urlopen('$url/auth/v1/.well-known/jwks.json', timeout=5); print('ACEITOU')" 2>&1 | tail -n 1 || true)"
  echo "controle negativo (Flask sem a CA): $pyneg" | tee -a "$EVID/tls-negative.txt"
  case "$pyneg" in *CERTIFICATE_VERIFY_FAILED*|*SSLCertVerificationError*) echo "PASS neg-flask" >> "$EVID/checks.log"; ok "controle negativo: sem a CA o Flask RECUSA o certificado" ;; *) FAILED=1; echo "FAIL neg-flask" >> "$EVID/checks.log"; printf '%sFALHA%s Flask sem a CA não recusou como esperado\n' "$c_red" "$c_off" >&2 ;; esac
  { echo "# informativo: postgrest --ready dentro do contêiner"; dc exec -T rest postgrest --ready; echo "saída=$?"; } > "$EVID/postgrest-ready-probe.txt" 2>&1 || true
  echo "== sonda de Auth, PostgREST e Flask (dentro do contêiner web, rede interna)"
  if dc exec -T -e E2E_PASSWORD="$pw" web node --input-type=module - < "$CI_DIR/auth-probe.mjs" > "$EVID/auth-probe.txt" 2>&1; then
    echo "PASS auth-probe" >> "$EVID/checks.log"
  else
    FAILED=1; echo "FAIL auth-probe" >> "$EVID/checks.log"
  fi
  cat "$EVID/auth-probe.txt"
  finish
  ;;

verify-security)
  ids="$(dc --profile tools ps -aq)"
  [ -n "$ids" ] || die "nenhum contêiner do projeto"
  {
    echo "# contêineres do projeto $HML_PROJECT"
    docker inspect --format '{{.Name}} projeto={{index .Config.Labels "com.docker.compose.project"}} ro={{.HostConfig.ReadonlyRootfs}} cpus={{.HostConfig.NanoCpus}} mem={{.HostConfig.Memory}} pids={{.HostConfig.PidsLimit}} capdrop={{.HostConfig.CapDrop}} capadd={{.HostConfig.CapAdd}} sec={{.HostConfig.SecurityOpt}} privileged={{.HostConfig.Privileged}} user={{.Config.User}} restart={{.HostConfig.RestartPolicy.Name}}' $ids
    echo; echo "# redes"; docker network ls --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Name}}' | while read -r n; do docker network inspect --format '{{.Name}} internal={{.Internal}} driver={{.Driver}}' "$n"; done
    echo; echo "# volumes"; docker volume ls --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Name}}'
    echo; echo "# portas publicadas"; docker ps --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Names}} {{.Ports}}'
    echo; echo "# montagens"; docker inspect --format '{{.Name}}: {{range .Mounts}}{{.Type}}:{{.Source}}->{{.Destination}}({{if .RW}}rw{{else}}ro{{end}}) {{end}}' $ids | sed -E "s#$HML_REPO#<repo>#g"
    echo; echo "# escutas do host na porta da borda"; ss -ltnH "( sport = :$(envval HML_EDGE_PORT) )"
  } | tee "$EVID/security-inspect.txt"
  check "todos os contêineres pertencem ao projeto koinon-hml" [ -z "$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' $ids | grep -vx "$HML_PROJECT")" ]
  check "nenhum contêiner privilegiado" [ -z "$(docker inspect --format '{{.HostConfig.Privileged}}' $ids | grep -x true)" ]
  check "nenhum socket do Docker montado em nenhum contêiner" [ -z "$(docker inspect --format '{{range .Mounts}}{{.Source}} {{end}}' $ids | grep -F docker.sock)" ]
  check "todos com limite de CPU, memória e processos" [ -z "$(docker inspect --format '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.PidsLimit}}' $ids | awk '$1==0 || $2==0 || $3=="<nil>" || $3<=0 {print}')" ]
  check "contêineres read_only (todos menos o Postgres do Supabase)" [ -z "$(docker inspect --format '{{.Name}} {{.HostConfig.ReadonlyRootfs}}' $ids | awk '$2!="true" && $1 !~ /-db-/ {print}')" ]
  check "cap_drop ALL e no-new-privileges (todos menos o Postgres)" [ -z "$(docker inspect --format '{{.Name}} {{.HostConfig.CapDrop}} {{.HostConfig.SecurityOpt}}' $ids | awk '$1 !~ /-db-/ && ($2 !~ /ALL/ || $0 !~ /no-new-privileges/) {print}')" ]
  nets="$(for n in data core ingress; do printf '%s=%s ' "$n" "$(docker network inspect --format '{{.Internal}}' "koinon-hml_$n")"; done)"
  echo "redes: $nets" | tee -a "$EVID/security-inspect.txt"
  check "redes data e core são internas; só ingress tem rota externa" [ "$nets" = "data=true core=true ingress=false " ]
  check "volumes exclusivos com prefixo do projeto" [ "$(docker volume ls --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Name}}' | grep -c '^koinon-hml_')" -ge 4 ]
  published="$(docker ps --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Ports}}' | tr ',' '\n' | grep -- '->' | sed -E 's/^ +//; s/->.*$//' | sort -u | tr '\n' ' ')"
  echo "portas publicadas: $published" | tee -a "$EVID/security-inspect.txt"
  check "única porta publicada: borda em 127.0.0.1" [ "$published" = "127.0.0.1:$(envval HML_EDGE_PORT) " ]
  nonloop="$(hostname -I | awk '{print $1}')"
  check "a borda recusa conexões pelo endereço não-loopback do host ($nonloop)" bash -c "! curl -s -m 3 -o /dev/null http://$nonloop:$(envval HML_EDGE_PORT)/healthz"
  check "web roda sem root" [ "$(dc exec -T web id -u | tr -d '\r')" != "0" ]
  check "api roda sem root" [ "$(dc exec -T api id -u | tr -d '\r')" != "0" ]
  prov="$(dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER | tr -d '\r')"; mock="$(dc exec -T api printenv KOINON_WHATSAPP_MOCK_ENABLED | tr -d '\r')"
  echo "api: provedor=$prov mock=$mock KOINON_ENV=$(dc exec -T api printenv KOINON_ENV | tr -d '\r')" | tee -a "$EVID/security-inspect.txt"
  if [ "$prov" = "mock" ] && [ "$mock" = "true" ]; then ok "WhatsApp exclusivamente Mock (provedor mock, Mock ligado)"; echo "PASS whatsapp-mock" >> "$EVID/checks.log"
  else FAILED=1; echo "FAIL whatsapp-mock" >> "$EVID/checks.log"; printf '%sFALHA%s provedor=%s mock=%s\n' "$c_red" "$c_off" "$prov" "$mock" >&2; fi
  api_env_names="$(docker exec "$(dc ps -q api)" env | cut -d= -f1)"
  check "api sem variáveis de provedores reais (Evolution, Meta, Gemini, Redis, RabbitMQ)" bash -c '! printf "%s\n" "$1" | grep -qE "^(KOINON_EVOLUTION_|WHATSAPP_|META_|GEMINI_|REDIS_|RABBITMQ_|CELERY_)"' _ "$api_env_names"
  # Sem saída para a internet a partir de web, api e db
  egress_web="$(dc exec -T web node -e "fetch('https://example.com',{signal:AbortSignal.timeout(6000)}).then(r=>{console.log('SAIU '+r.status)}).catch(e=>console.log('bloqueado '+(e.cause&&e.cause.code||e.name)))" 2>&1 | tail -n 1)"
  egress_api="$(dc exec -T api python -c "import urllib.request as u
try:
    u.urlopen('https://example.com', timeout=6); print('SAIU')
except Exception as e:
    print('bloqueado', type(e).__name__)" 2>&1 | tail -n 1)"
  egress_db="$(dc exec -T db bash -c 'timeout 5 bash -c "echo > /dev/tcp/1.1.1.1/443" && echo SAIU || echo bloqueado' 2>&1 | tail -n 1)"
  printf 'web: %s\napi: %s\ndb: %s\n' "$egress_web" "$egress_api" "$egress_db" | tee "$EVID/egress.txt"
  check "web sem saída para a internet" bash -c '[[ "$1" == bloqueado* ]]' _ "$egress_web"
  check "api sem saída para a internet" bash -c '[[ "$1" == bloqueado* ]]' _ "$egress_api"
  check "db sem saída para a internet" bash -c '[[ "$1" != *SAIU* && -n "$1" ]]' _ "$egress_db"
  finish
  ;;

ui|ui-px06)
  cd "$HML_REPO"
  origin="$(envval HML_APP_ORIGIN)"
  # Borda HTTPS simulada (o que o `tailscale serve` fará na fase 2)
  node "$CI_DIR/edge-sim.mjs" 8443 "$(envval HML_EDGE_PORT)" "$TMP/edge/srv.key" "$TMP/edge/srv.pem" > "$EVID/edge-sim.log" 2>&1 &
  echo $! > "$TMP/edge-sim.pid"
  for _ in $(seq 1 20); do curl -s --cacert "$TMP/edge/ca.pem" -o /dev/null "$origin/healthz" && break; sleep 1; done
  {
    echo "== GET $origin/login (verificação TLS ligada, CA da simulação)"; curl -sS --cacert "$TMP/edge/ca.pem" -D - -o /dev/null "$origin/login" | grep -iE '^(HTTP|x-content-type|x-frame|referrer|permissions|x-robots|content-security|server)'
    echo; echo "== GET $origin/area sem sessão"; curl -sS --cacert "$TMP/edge/ca.pem" -D - -o /dev/null "$origin/area" | grep -iE '^(HTTP|location)'
    echo; echo "== sem a CA a conexão é recusada:"; curl -sS -m 5 -o /dev/null "$origin/login" 2>&1 | tail -n 1 || true
  } | tee "$EVID/edge-https.txt"
  check "borda HTTPS simulada serve /login com certificado verificado" curl -fsS --cacert "$TMP/edge/ca.pem" -o /dev/null "$origin/login"
  # Dados sintéticos exigidos pelo teste existente da Central de Comunicação (iguais aos do CI)
  psql_db -q <<'SQL'
insert into public.people (id, organization_id, congregation_id, name, status, phone) values
  ('e3000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111', 'Pessoa Central Sintética', 'membro', '+5511961110001'),
  ('e3000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111', 'Sem Consentimento Central', 'membro', '+5511961110002') on conflict do nothing;
insert into public.communication_preferences (organization_id, person_id, channel, purpose, allowed, recorded_at)
values ('11111111-1111-4111-8111-111111111111', 'e3000000-0000-4000-8000-000000000001', 'whatsapp', 'comunicados', true, now()) on conflict do nothing;
SQL
  # Diagnóstico informativo: o mesmo caminho do app, com o SDK oficial, e o estado do banco no momento dos testes
  { psql_db -c "select provider, issuer, audience, enabled from koinon_private.identity_issuers" 2>&1 || true
    psql_db -c "select count(*) as memberships_ativas from public.organization_memberships where active" 2>&1 || true
  } > "$EVID/ui-diag.txt" 2>&1
  # Consumo dos contêineres durante os testes
  ( echo "t,name,cpu,mem,pids" > "$EVID/docker-stats-ui.csv"
    while :; do docker stats --no-stream --format "$(date +%s),{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.PIDs}}" $(dc ps -q) >> "$EVID/docker-stats-ui.csv" 2>/dev/null; sleep 10; done ) &
  stats=$!
  export E2E_PASSWORD="$(envval HML_E2E_PASSWORD)" E2E_ORIGIN="$origin" NODE_EXTRA_CA_CERTS="$TMP/edge/ca.pem"
  export API_URL="$(envval HML_SUPABASE_URL)" ANON_KEY="$(envval HML_ANON_KEY)" KOINON_WHATSAPP_CENTER_UI_ENABLED=true
  st=0
  # ui-px06 (prova de atualização): só os fluxos da PX 06, sobre os dados preservados da instalação anterior.
  specs="tests/homologation/hml-flows.spec.ts tests/communication-center.spec.ts tests/px05-journeys-persisted.spec.ts"
  [ "$stage" = "ui-px06" ] && specs="tests/px06-access.spec.ts tests/px06-people-connect.spec.ts"
  timed ui-tests npx playwright test -c playwright.homologation.config.ts \
    $specs 2>&1 | tee "$EVID/playwright.txt" || st=$?
  [ "${PIPESTATUS[0]}" -eq 0 ] || st=1
  kill "$stats" 2>/dev/null || true; wait "$stats" 2>/dev/null || true
  [ -f test-results/hml-report.json ] && cp test-results/hml-report.json "$EVID/playwright-report.json"
  [ -d test-results/hml-evidence ] && cp -r test-results/hml-evidence "$EVID/ui-evidence"
  kill "$(cat "$TMP/edge-sim.pid")" 2>/dev/null || true
  [ "$st" -eq 0 ] && echo "PASS playwright" >> "$EVID/checks.log" || { FAILED=1; echo "FAIL playwright" >> "$EVID/checks.log"; }
  finish
  ;;

wa-lab)
  # Prova do perfil OPCIONAL WA-LAB (laboratório WhatsApp) com um DUBLÊ da Evolution (ci/evolution-stub.mjs): sem WhatsApp, sem internet.
  # (1) política estática do overlay e do portão; (2) recusas do wa-lab.sh; (3) ligar; (4) isolamento (rede wa-lab, api, portão);
  # (5) adaptador REAL da api -> portão -> dublê, e o dublê -> portão -> api com o webhook que a própria api registrou; (6) desligar restaura o Mock.
  WA="$HML_DIR/wa-lab.sh"
  STUB=hml-ci-evolution-stub; OPENC=hml-ci-evolution-open; EVONET=hml-ci-evo-net; NODE_IMG=node:24-alpine
  [ ! -e "$HML_WA_LAB_ENV" ] || die "wa-lab.env já existe: esta etapa só roda numa instalação sem laboratório."
  wa_cleanup() {
    set +e
    [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=wa-gw")" ] || bash "$WA" off >/dev/null 2>&1
    docker rm -f "$STUB" "$OPENC" >/dev/null 2>&1
    docker network rm "$EVONET" >/dev/null 2>&1
    rm -f "$HML_WA_LAB_ENV" "$TMP/stub.env" "$TMP/evolution-stub.mjs" "$TMP/wa-rendered-plain.json" "$TMP/wa-rendered-overlay.json"
  }
  trap wa_cleanup EXIT
  hml_sha="$(sha256sum "$HML_ENV" | cut -d' ' -f1)"; edge_port="$(envval HML_EDGE_PORT)"
  echo "borda da homologação antes: 127.0.0.1:$edge_port" | tee -a "$EVID/wa-lab.txt"

  # --- (2a) recusas antes de existir qualquer laboratório ------------------------------------------------------------------
  check "wa-lab.sh check recusa sem wa-lab.env" bash -c '! bash "$1" check' _ "$WA"
  key="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"; sec="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  echo "::add-mask::$key"; echo "::add-mask::$sec"
  ORIGIN="http://127.0.0.1:18080"
  write_env() { printf 'HML_WA_LAB_CONTAINER=%s\nHML_WA_EVOLUTION_ORIGIN=%s\nHML_WA_EVOLUTION_API_KEY=%s\nHML_WA_WEBHOOK_SECRET=%s\n' "$1" "$ORIGIN" "$key" "$sec" > "$HML_WA_LAB_ENV"; chmod 600 "$HML_WA_LAB_ENV"; }
  write_env "$STUB"
  chmod 644 "$HML_WA_LAB_ENV"
  check "wa-lab.sh check recusa wa-lab.env com modo 644" bash -c '! bash "$1" check' _ "$WA"
  chmod 600 "$HML_WA_LAB_ENV"
  check "wa-lab.sh check recusa contêiner da Evolution inexistente" bash -c '! bash "$1" check' _ "$WA"

  # --- (1) política estática: Compose renderizado com o overlay, portão, selftest com mutações -----------------------------
  dc --profile tools config --format json > "$TMP/wa-rendered-plain.json"
  HML_WA_LAB=1 dc --profile tools config --format json > "$TMP/wa-rendered-overlay.json"
  { python3 "$HML_DIR/policy-check.py" --wa-lab "$TMP/wa-rendered-overlay.json" --wa-caddy "$HML_DIR/wa-lab/Caddyfile" \
      --raw "$HML_DIR/compose.wa-lab.yaml" --raw "$HML_DIR/wa-lab/Caddyfile" --env "$HML_DIR/env/wa-lab.env.example" || true
    echo "--- a política PADRÃO deve reprovar o overlay:"; python3 "$HML_DIR/policy-check.py" "$TMP/wa-rendered-overlay.json" | head -n 3 || true; } 2>&1 | tee "$EVID/wa-lab-policy.txt"
  check "policy-check.py --wa-lab: overlay renderizado, portão e env de exemplo cumprem a política" grep -q 'Política da homologação cumprida' "$EVID/wa-lab-policy.txt"
  check "a política padrão REPROVA o overlay (o perfil não vaza para a homologação convencional)" grep -q 'POLÍTICA VIOLADA' "$EVID/wa-lab-policy.txt"
  python3 "$HML_DIR/policy-selftest.py" "$TMP/wa-rendered-plain.json" "$TMP/wa-rendered-overlay.json" 2>&1 | tee "$EVID/wa-lab-policy-selftest.txt" || true
  check "policy-selftest.py (padrão + WA-LAB): todas as mutações reprovadas" grep -q ' 0 falha(s) do verificador' "$EVID/wa-lab-policy-selftest.txt"
  rm -f "$TMP/wa-rendered-plain.json" "$TMP/wa-rendered-overlay.json"

  # --- dublê da Evolution: rede própria (interna), loopback do contêiner, nenhuma porta publicada ----------------------------
  install -m 644 "$CI_DIR/evolution-stub.mjs" "$TMP/evolution-stub.mjs"
  ( umask 077; printf 'STUB_ORIGIN=%s\nSTUB_KEY=%s\n' "$ORIGIN" "$key" > "$TMP/stub.env" )
  docker network create --internal "$EVONET" >/dev/null
  docker run -d --name "$STUB" --network "$EVONET" --read-only --cap-drop ALL --security-opt no-new-privileges:true --memory 128m --pids-limit 64 \
    --user 1000:1000 --env-file "$TMP/stub.env" -v "$TMP/evolution-stub.mjs:/stub.mjs:ro" "$NODE_IMG" node /stub.mjs >/dev/null
  for _ in $(seq 1 20); do docker exec "$STUB" node -e "fetch('http://127.0.0.1:8080/__seen').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && break; sleep 1; done
  check "dublê da Evolution no ar" docker exec "$STUB" node -e "fetch('http://127.0.0.1:8080/__seen').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
  stub_started="$(docker inspect -f '{{.State.StartedAt}}' "$STUB")"
  # recusa: contêiner que publica fora do loopback
  docker run -d --name "$OPENC" -p 0.0.0.0:19099:8080 --read-only --cap-drop ALL --memory 64m --pids-limit 32 "$NODE_IMG" node -e "setInterval(()=>{},1e6)" >/dev/null
  write_env "$OPENC"
  check "wa-lab.sh check recusa Evolution que publica porta fora do loopback" bash -c '! bash "$1" check' _ "$WA"
  docker rm -f "$OPENC" >/dev/null
  write_env "$STUB"

  # --- (3) ligar ---------------------------------------------------------------------------------------------------------------
  bash "$WA" check 2>&1 | tee -a "$EVID/wa-lab.txt" | sed -E 's/\x1b\[[0-9;]*m//g' | tail -n 3
  check "wa-lab.sh check aprova a configuração do laboratório" bash "$WA" check
  bash "$WA" on 2>&1 | tee -a "$EVID/wa-lab.txt" | sed -E 's/\x1b\[[0-9;]*m//g' | tail -n 6
  prov="$(dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER | tr -d '\r')"
  check "seletor global legado fica inerte (a Central resolve provider pelo canal)" [ "$prov" = "mock" ]
  check "perfil Evolution real mantém Mock e simulação desligados" bash -c '[ "$1" = false ] && [ "$2" = false ]' _ "$(dc exec -T api printenv KOINON_WHATSAPP_MOCK_ENABLED | tr -d '\r')" "$(dc exec -T api printenv KOINON_WHATSAPP_SIMULATION_ENABLED | tr -d '\r')"
  check "perfil Evolution real mantém simulação desligada no BFF" [ "$(dc exec -T web printenv KOINON_WHATSAPP_SIMULATION_ENABLED | tr -d '\r')" = "false" ]
  check "perfil Evolution real habilita a Central no BFF" [ "$(dc exec -T web printenv KOINON_WHATSAPP_CENTER_UI_ENABLED | tr -d '\r')" = "true" ]
  check "flag Evolution comercial explicitamente ativa só no perfil" bash -c '[ "$1" = true ] && [ "$2" = true ]' _ "$(dc exec -T api printenv KOINON_EVOLUTION_ENABLED | tr -d '\r')" "$(dc exec -T api printenv KOINON_EVOLUTION_COMMERCIAL_ENABLED | tr -d '\r')"
  check "o portão está saudável" [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=wa-gw")")" = healthy ]
  check "borda da homologação continua na mesma porta com o perfil ligado" [ "$(envval HML_EDGE_PORT)" = "$edge_port" ]
  check "a borda continua respondendo" curl -fsS -m 8 -o /dev/null "http://127.0.0.1:$edge_port/healthz"

  # --- (4) isolamento: a partir da rede wa-lab, a partir da api, redes internas ----------------------------------------------
  set +e; bash "$WA" probe 2>&1 | sed -E 's/\x1b\[[0-9;]*m//g' | tee "$EVID/wa-lab-probe.txt"; probe_rc="${PIPESTATUS[0]}"; set -e
  echo "probe: $(grep -c '^PASS' "$EVID/wa-lab-probe.txt") PASS, $(grep -c '^FAIL' "$EVID/wa-lab-probe.txt" || true) FAIL" | tee -a "$EVID/wa-lab.txt"
  check "probe: todas as verificações de isolamento passaram (código de saída 0)" [ "$probe_rc" -eq 0 ]
  check "probe: nenhuma linha FAIL e ao menos 40 PASS" bash -c '[ "$(grep -c "^FAIL" "$1" || true)" = 0 ] && [ "$(grep -c "^PASS" "$1")" -ge 40 ]' _ "$EVID/wa-lab-probe.txt"
  # o dublê, já conectado como a Evolution real, enxerga SÓ o portão
  dns_api="$(docker exec "$STUB" node -e "require('dns').lookup('api',(e)=>console.log(e?'unresolved':'resolved'))")"
  check "a partir do dublê (já na rede wa-lab) o nome api não resolve" [ "$dns_api" = unresolved ]
  # --- (5) caminho real, nos dois sentidos -------------------------------------------------------------------------------------
  api_py() { docker exec -i "$(dc ps -q api)" python -; }
  api_py > "$EVID/wa-lab-adapter.txt" 2>&1 <<'PY' || true
import os
from app.infrastructure.whatsapp_providers.evolution import EvolutionProvider
p = EvolutionProvider(os.environ["KOINON_EVOLUTION_BASE_URL"], os.environ["KOINON_EVOLUTION_API_KEY"], os.environ["KOINON_EVOLUTION_ORIGIN"])
print("health", p.health_check())
p.configure_webhook("probe-instance", os.environ["KOINON_EVOLUTION_WEBHOOK_URL"], os.environ["KOINON_EVOLUTION_WEBHOOK_SECRET"])
print("webhook registrado")
PY
  check "adaptador real da api: health_check pelo portão (Origin + apikey) = True" grep -qx 'health True' "$EVID/wa-lab-adapter.txt"
  check "adaptador real da api: webhook registrado na Evolution pelo portão" grep -qx 'webhook registrado' "$EVID/wa-lab-adapter.txt"
  fire() { docker exec "$STUB" node -e "fetch('http://127.0.0.1:8080/__fire$1').then(r=>r.json()).then(j=>console.log(j.status))"; }
  check "Evolution -> portão -> api com o webhook registrado pela própria api: 200" [ "$(fire '')" = "200" ]
  check "o mesmo evento com segredo adulterado: 401" [ "$(fire '?bad=1')" = "401" ]
  docker exec "$STUB" node -e "fetch('http://127.0.0.1:8080/__seen').then(r=>r.json()).then(j=>console.log(j.join('\n')))" | sort | uniq -c > "$EVID/wa-lab-stub-seen.txt"
  check "o que chegou à Evolution: só operações permitidas (nenhum /instance/delete, /chat, /settings)" [ -z "$(grep -E 'instance/delete|/chat|/settings' "$EVID/wa-lab-stub-seen.txt")" ]
  check "o que chegou à Evolution inclui fetchInstances e webhook/set" [ "$(grep -cE 'GET /instance/fetchInstances|POST /webhook/set' "$EVID/wa-lab-stub-seen.txt")" = "2" ]
  # segredos fora dos logs
  for s in api wa-gw; do
    leaks="$(HML_WA_LAB=1 dc logs --no-color "$s" 2>&1 | grep -cF -e "$key" -e "$sec" || true)"
    check "logs de $s sem a chave da API nem o segredo do webhook" [ "${leaks:-0}" = "0" ]
  done
  # --- (6) desligar restaura a configuração convencional ------------------------------------------------------------------------
  bash "$WA" off 2>&1 | tee -a "$EVID/wa-lab.txt" | sed -E 's/\x1b\[[0-9;]*m//g' | tail -n 8
  check "off: api voltou ao Mock" [ "$(dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER | tr -d '\r')" = "mock" ]
  check "off: BFF voltou às flags convencionais" bash -c '[ "$1" = true ] && [ "$2" = true ]' _ "$(dc exec -T web printenv KOINON_WHATSAPP_SIMULATION_ENABLED | tr -d '\r')" "$(dc exec -T web printenv KOINON_WHATSAPP_CENTER_UI_ENABLED | tr -d '\r')"
  api_names="$(docker exec "$(dc ps -q api)" env | cut -d= -f1)"
  check "off: api sem variáveis KOINON_EVOLUTION_*" bash -c '! printf "%s\n" "$1" | grep -q "^KOINON_EVOLUTION_"' _ "$api_names"
  check "off: nenhum portão wa-gw" [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=wa-gw")" ]
  check "off: nenhuma rede wa-* restou" [ -z "$(docker network ls --format '{{.Name}}' | grep -E '^koinon-hml_wa-')" ]
  check "off: o contêiner da Evolution não foi parado nem recriado" [ "$(docker inspect -f '{{.State.Running}} {{.State.StartedAt}}' "$STUB")" = "true $stub_started" ]
  check "off: a Evolution não está mais em nenhuma rede do projeto" [ -z "$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$STUB" | tr ' ' '\n' | grep '^koinon-hml_')" ]
  check "off: hml.env idêntico ao de antes (porta da borda e segredos intactos)" [ "$(sha256sum "$HML_ENV" | cut -d' ' -f1)" = "$hml_sha" ]
  dc --profile tools config --format json > "$TMP/wa-rendered-plain.json"
  check "off: a política PADRÃO volta a ser cumprida pelo Compose convencional" python3 "$HML_DIR/policy-check.py" "$TMP/wa-rendered-plain.json"
  rm -f "$TMP/wa-rendered-plain.json"
  check "off: a api está saudável" [ "$(docker inspect -f '{{.State.Health.Status}}' "$(dc ps -q api)")" = healthy ]
  check "off: o status continua utilizável" bash "$WA" status
  finish
  ;;
wa-meta)
  # Prova do ambiente OPCIONAL WA-META (Meta Cloud API na Central): sem WhatsApp e sem mensagem real. A única chamada externa é UMA verificação de
  # número com um token FALSO (a Meta o recusa), só para provar que o caminho api -> meta-out -> graph.facebook.com existe e que nada mais sai.
  # (1) política estática e selftest; (2) recusas do wa-meta.sh; (3) ligar; (4) isolamento (probe); (5) adaptador REAL da api pela saída;
  # (6) segredos fora dos logs; (7) desligar restaura o Mock.
  WM="$HML_DIR/wa-meta.sh"
  [ ! -e "$HML_WA_META_ENV" ] || die "wa-meta.env já existe: esta etapa só roda numa instalação sem o ambiente WA-META."
  meta_cleanup() {
    set +e
    [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=meta-in")" ] || bash "$WM" off >/dev/null 2>&1
    rm -f "$HML_WA_META_ENV" "$TMP/meta-rendered-plain.json" "$TMP/meta-rendered-overlay.json"
  }
  trap meta_cleanup EXIT
  hml_sha="$(sha256sum "$HML_ENV" | cut -d' ' -f1)"; edge_port="$(envval HML_EDGE_PORT)"
  echo "borda da homologação antes: 127.0.0.1:$edge_port" | tee -a "$EVID/wa-meta.txt"
  check "wa-meta.sh check recusa sem wa-meta.env" bash -c '! bash "$1" check' _ "$WM"
  ckey="$(python3 -c 'import os,base64; print(base64.b64encode(os.urandom(32)).decode())')"
  asec="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"; vtok="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
  echo "::add-mask::$ckey"; echo "::add-mask::$asec"; echo "::add-mask::$vtok"
  mport=18090
  write_menv() { printf 'HML_META_PORT=%s\nHML_META_CREDENTIAL_KEY=%s\nHML_META_APP_SECRET=%s\nHML_META_VERIFY_TOKEN=%s\n' "${1:-$mport}" "${2:-$ckey}" "${3:-$asec}" "${4:-$vtok}" > "$HML_WA_META_ENV"; chmod 600 "$HML_WA_META_ENV"; }
  write_menv
  chmod 644 "$HML_WA_META_ENV"
  check "wa-meta.sh check recusa wa-meta.env com modo 644" bash -c '! bash "$1" check' _ "$WM"
  chmod 600 "$HML_WA_META_ENV"
  write_menv "$mport" "nao-e-base64"
  check "wa-meta.sh check recusa chave de credenciais inválida" bash -c '! bash "$1" check' _ "$WM"
  write_menv "$mport" "$ckey" "curto"
  check "wa-meta.sh check recusa App Secret curto" bash -c '! bash "$1" check' _ "$WM"
  write_menv "$mport" "$ckey" "$asec" "$asec"
  check "wa-meta.sh check recusa App Secret igual ao token de verificação" bash -c '! bash "$1" check' _ "$WM"
  write_menv "$edge_port"
  check "wa-meta.sh check recusa a porta da borda da homologação" bash -c '! bash "$1" check' _ "$WM"
  write_menv

  # --- (1) política estática: Compose renderizado com o overlay, portões, selftest com mutações -----------------------------------
  dc --profile tools config --format json > "$TMP/meta-rendered-plain.json"
  HML_WA_META=1 dc --profile tools config --format json > "$TMP/meta-rendered-overlay.json"
  { python3 "$HML_DIR/policy-check.py" --wa-meta "$TMP/meta-rendered-overlay.json" --meta-caddy "$HML_DIR/wa-meta/Caddyfile" --meta-egress "$HML_DIR/wa-meta/egress.conf" \
      --raw "$HML_DIR/compose.wa-meta.yaml" --raw "$HML_DIR/wa-meta/Caddyfile" --raw "$HML_DIR/wa-meta/egress.conf" --env "$HML_DIR/env/wa-meta.env.example" || true
    echo "--- a política PADRÃO deve reprovar o overlay:"; python3 "$HML_DIR/policy-check.py" "$TMP/meta-rendered-overlay.json" | head -n 3 || true; } 2>&1 | tee "$EVID/wa-meta-policy.txt"
  check "policy-check.py --wa-meta: overlay renderizado, portões e env de exemplo cumprem a política" grep -q 'Política da homologação cumprida' "$EVID/wa-meta-policy.txt"
  check "a política padrão REPROVA o overlay (o perfil não vaza para a homologação convencional)" grep -q 'POLÍTICA VIOLADA' "$EVID/wa-meta-policy.txt"
  python3 "$HML_DIR/policy-selftest.py" "$TMP/meta-rendered-plain.json" - "$TMP/meta-rendered-overlay.json" 2>&1 | tee "$EVID/wa-meta-policy-selftest.txt" || true
  check "policy-selftest.py (padrão + WA-META): todas as mutações reprovadas" grep -q ' 0 falha(s) do verificador' "$EVID/wa-meta-policy-selftest.txt"
  rm -f "$TMP/meta-rendered-plain.json" "$TMP/meta-rendered-overlay.json"

  # --- (3) ligar -------------------------------------------------------------------------------------------------------------------
  bash "$WM" check 2>&1 | tee -a "$EVID/wa-meta.txt" | sed -E 's/\x1b\[[0-9;]*m//g' | tail -n 3
  check "wa-meta.sh check aprova a configuração" bash "$WM" check
  bash "$WM" on 2>&1 | tee -a "$EVID/wa-meta.txt" | sed -E 's/\x1b\[[0-9;]*m//g' | tail -n 6
  check "api com provedor Cloud" [ "$(dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER | tr -d '\r')" = "cloud" ]
  check "meta-in saudável" [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker ps -q --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=meta-in")")" = healthy ]
  check "meta-out saudável" [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker ps -q --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=meta-out")")" = healthy ]
  check "a borda da homologação continua em 127.0.0.1:$edge_port" bash -c 'curl -sk -o /dev/null --max-time 8 "https://127.0.0.1:$1/" || curl -s -o /dev/null --max-time 8 "http://127.0.0.1:$1/"' _ "$edge_port"

  # --- (4) isolamento -------------------------------------------------------------------------------------------------------------
  set +e; bash "$WM" probe 2>&1 | sed -E 's/\x1b\[[0-9;]*m//g' | tee "$EVID/wa-meta-probe.txt"; probe_rc="${PIPESTATUS[0]}"; set -e
  echo "probe: $(grep -c '^PASS' "$EVID/wa-meta-probe.txt") PASS, $(grep -c '^FAIL' "$EVID/wa-meta-probe.txt" || true) FAIL" | tee -a "$EVID/wa-meta.txt"
  check "probe terminou com sucesso" [ "$probe_rc" = 0 ]
  check "probe: nenhuma linha FAIL e ao menos 20 PASS" bash -c '[ "$(grep -c "^FAIL" "$1" || true)" = 0 ] && [ "$(grep -c "^PASS" "$1")" -ge 20 ]' _ "$EVID/wa-meta-probe.txt"

  # --- (4b) credencial administrativa do operador: efêmera, sem segredo guardado, revogada ao final -------------------------------------
  check "wa-meta.sh operator recusa subcomando fora da lista" bash -c '! bash "$1" operator shell' _ "$WM"
  set +e; bash "$WM" operator pause-all > "$EVID/wa-meta-operator.txt" 2>&1; op_rc=$?
  bash "$WM" operator resume-all >> "$EVID/wa-meta-operator.txt" 2>&1; op2_rc=$?; set -e
  check "operator pause-all e resume-all funcionam com a credencial efêmera" bash -c '[ "$1" = 0 ] && [ "$2" = 0 ]' _ "$op_rc" "$op2_rc"
  check "operator: a pausa global voltou a falso" [ "$(sql_val "select paused from koinon_whatsapp.settings")" = "f" ]
  check "operator: o papel koinon_wa_operator ficou sem login e sem senha" [ "$(dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d postgres -qAt -c "select (not r.rolcanlogin) and a.rolpassword is null from pg_roles r left join pg_authid a on a.rolname = r.rolname where r.rolname='koinon_wa_operator'" | tr -d '[:space:]')" = "t" ]
  check "operator: papel sem superusuário e sem bypass de RLS" [ "$(sql_val "select not r.rolsuper and not r.rolbypassrls from pg_roles r where r.rolname='koinon_wa_operator'")" = "t" ]
  check "operator: o arquivo efêmero do DSN não restou no api" [ -z "$(dc exec -T api sh -c 'ls /tmp/.wa-operator-dsn 2>/dev/null' | tr -d '[:space:]')" ]
  check "operator: a saída não imprime o DSN nem a senha" bash -c '! grep -qE "postgresql://|password" "$1"' _ "$EVID/wa-meta-operator.txt"

  # --- (5) adaptador REAL da api pela saída: um token FALSO é recusado pela própria Meta (prova o caminho; nenhuma mensagem) ---------
  dc exec -T api python - > "$EVID/wa-meta-adapter.txt" 2>&1 <<'PY' || true
from app.infrastructure.whatsapp import CloudWhatsAppProvider
info = CloudWhatsAppProvider("v27.0", timeout_seconds=15).check("token-falso-de-teste", "100000000000001", "200000000000002")
print("ok", info.ok)
print("code", info.error_code)
PY
  check "adaptador real: a Meta respondeu (token falso recusado), não houve falha de rede" bash -c 'grep -qx "ok False" "$1" && grep -qE "^code [0-9]+$" "$1"' _ "$EVID/wa-meta-adapter.txt"

  # --- (6) segredos fora dos logs ---------------------------------------------------------------------------------------------------
  for s in api meta-in meta-out; do
    leaks="$(HML_WA_META=1 dc logs --no-color "$s" 2>&1 | grep -cF -e "$ckey" -e "$asec" -e "$vtok" || true)"
    check "logs de $s sem a chave de credenciais, o App Secret nem o token de verificação" [ "${leaks:-0}" = "0" ]
  done

  # --- (7) desligar restaura a configuração convencional ----------------------------------------------------------------------------
  bash "$WM" off 2>&1 | tee -a "$EVID/wa-meta.txt" | sed -E 's/\x1b\[[0-9;]*m//g' | tail -n 8
  check "off: api voltou ao Mock" [ "$(dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER | tr -d '\r')" = "mock" ]
  api_names="$(docker exec "$(dc ps -q api)" env | cut -d= -f1)"
  check "off: api sem variáveis da Meta" bash -c '! printf "%s\n" "$1" | grep -qE "^(WHATSAPP_APP_SECRET|WHATSAPP_WEBHOOK_VERIFY_TOKEN|KOINON_WHATSAPP_CLOUD_ENABLED|KOINON_WHATSAPP_CREDENTIAL_KEY)$"' _ "$api_names"
  check "off: nenhuma entrada nem saída" [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=meta-in" --filter "label=com.docker.compose.service=meta-out")" ]
  check "off: nenhuma rede meta-* restou" [ -z "$(docker network ls --format '{{.Name}}' | grep -E '^koinon-hml_meta-')" ]
  check "off: hml.env idêntico ao de antes" [ "$(sha256sum "$HML_ENV" | cut -d' ' -f1)" = "$hml_sha" ]
  dc --profile tools config --format json > "$TMP/meta-rendered-plain.json"
  check "off: a política PADRÃO volta a ser cumprida pelo Compose convencional" python3 "$HML_DIR/policy-check.py" "$TMP/meta-rendered-plain.json"
  rm -f "$TMP/meta-rendered-plain.json"
  check "off: a api está saudável" [ "$(docker inspect -f '{{.State.Health.Status}}' "$(dc ps -q api)")" = healthy ]
  check "off: o status continua utilizável" bash "$WM" status
  finish
  ;;
collect)
  mkdir -p "$EVID/logs"
  dc --profile tools ps -a --format 'table {{.Service}}\t{{.State}}\t{{.Health}}\t{{.Ports}}' > "$EVID/ps-final.txt" 2>&1 || true
  bash "$HML_DIR/status.sh" --smoke > "$EVID/status-smoke.txt" 2>&1 || true
  for s in db auth rest edge web api; do docker inspect --format '{{.Name}} {{json .State.Health}}' "$(dc ps -q "$s" 2>/dev/null)" >> "$EVID/health-log.txt" 2>&1 || true; done
  for s in db auth rest edge web api; do dc logs --no-color --timestamps --tail 300 "$s" > "$EVID/logs/$s.log" 2>&1 || true; done
  docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.PIDs}}' $(dc ps -q 2>/dev/null) > "$EVID/docker-stats-final.txt" 2>&1 || true
  { echo "# host depois"; free -m; df -h /; } > "$EVID/host-after.txt" 2>&1 || true
  ;;

down)
  # O script REAL de encerramento, com a confirmação digitada que ele exige; depois confirma que não restou nada do projeto.
  echo "$HML_PROJECT" | bash "$HML_DIR/down.sh" --purge --images 2>&1 | tee "$EVID/down.log"
  left="$(docker ps -a --filter "label=com.docker.compose.project=$HML_PROJECT" -q | wc -l) contêineres, $(docker volume ls --filter "label=com.docker.compose.project=$HML_PROJECT" -q | wc -l) volumes, $(docker network ls --filter "label=com.docker.compose.project=$HML_PROJECT" -q | wc -l) redes"
  echo "restante do projeto depois do down: $left" | tee -a "$EVID/down.log"
  check "nada do projeto restou depois do down --purge" [ "$left" = "0 contêineres, 0 volumes, 0 redes" ]
  finish
  ;;

*) die "etapa desconhecida: $stage" ;;
esac
