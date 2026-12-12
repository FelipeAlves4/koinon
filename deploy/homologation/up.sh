#!/usr/bin/env bash
# Inicia a homologação (koinon-hml). Aborta, sem deixar nada pela metade, se qualquer verificação obrigatória falhar.
# Ordem: preflight(build) -> build do backend (vigiado) -> segredos -> build do frontend (vigiado) -> preflight(run)
#        -> db+auth -> migrations -> contas sintéticas e dados (só na 1ª vez) -> rest+edge+api+web -> fumaça -> saúde da produção.
# Uso: up.sh            (tudo)
#      up.sh --no-build (reaproveita as imagens da versão atual; falha se não existirem)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
BUILD=1; [ "${1:-}" = "--no-build" ] && BUILD=0

guard_identity
set_version
mkdir -p "$HML_STATE_DIR"
[ -f "$HML_ENV" ] || die "falta $HML_ENV: copie env/hml.env.example (modo 600), preencha HML_EDGE_PORT e HML_APP_ORIGIN e rode de novo."

fail_hint() { printf '\n%sFalhou. Nada de produção foi tocado. Para desfazer o que subiu: %s/down.sh (e %s/status.sh para diagnosticar).%s\n' "$c_red" "$HML_DIR" "$HML_DIR" "$c_off" >&2; }
trap fail_hint ERR

image_exists() { "${DOCKER[@]}" image inspect "$1" >/dev/null 2>&1; }

# Build com vigia: se a memória disponível cair abaixo do piso, cancela o build (o daemon descarta o trabalho) e aborta.
build_service() {
  local svc="$1" floor watcher status
  floor="$(envval HML_ABORT_BUILD_BELOW_MB)"; floor="${floor:-1500}"
  local t0=$SECONDS
  log "construindo $svc (piso de segurança: ${floor} MB de memória disponível)..."
  dc build "$svc" &
  local pid=$!
  ( while kill -0 "$pid" 2>/dev/null; do
      if [ "$(mem_available_mb)" -lt "$floor" ]; then kill "$pid" 2>/dev/null; echo "memória abaixo de ${floor} MB" > "$HML_STATE_DIR/build-aborted"; break; fi
      sleep 3
    done ) &
  watcher=$!
  status=0; wait "$pid" || status=$?
  kill "$watcher" 2>/dev/null || true; wait "$watcher" 2>/dev/null || true
  if [ -f "$HML_STATE_DIR/build-aborted" ]; then rm -f "$HML_STATE_DIR/build-aborted"; die "build de $svc cancelado: a memória do host caiu abaixo de ${floor} MB (a produção foi protegida)."; fi
  [ "$status" -eq 0 ] || die "build de $svc falhou (código $status)."
  ok "build de $svc concluído em $((SECONDS - t0)) s (memória disponível agora: $(mem_available_mb) MB)"
}

# Depois do build a carga de 1 min reflete o PRÓPRIO build (na VPS de 2 vCPU passa de 1,0). O preflight run mede se a
# produção está ocupada; por isso esperamos a carga assentar (até 5 min) antes dele. O limite não muda: o preflight decide.
settle_load() {
  local max t=0
  max="$(envval HML_MAX_LOAD1)"; max="${max:-1.0}"
  while ! awk -v l="$(load1)" -v m="$max" 'BEGIN{exit !(l+0 <= m+0)}'; do
    [ "$t" -eq 0 ] && log "aguardando a carga do host assentar depois do build (agora $(load1), máximo $max)..."
    [ "$t" -ge 300 ] && { warn "carga ainda $(load1) > $max depois de 5 min; o preflight run decide."; return 0; }
    sleep 10; t=$((t + 10))
  done
  [ "$t" -eq 0 ] || ok "carga do host assentou ($(load1)) em ${t} s"
}

fix_bind_mount_perms

if [ "$BUILD" -eq 1 ]; then
  "$HML_DIR/preflight.sh" --mode build
  prod_health > "$HML_STATE_DIR/prod-health.before" || true
  image_exists "koinon-hml/backend:$HML_VERSION" || build_service api
  [ -n "$(envval HML_DB_PASSWORD)" ] || "$HML_DIR/init.sh"
  image_exists "koinon-hml/frontend:$HML_VERSION" || build_service web
  settle_load
else
  image_exists "koinon-hml/backend:$HML_VERSION" && image_exists "koinon-hml/frontend:$HML_VERSION" || die "imagens da versão $HML_VERSION ausentes (rode sem --no-build)."
  [ -n "$(envval HML_DB_PASSWORD)" ] || die "segredos não gerados (rode sem --no-build)."
  prod_health > "$HML_STATE_DIR/prod-health.before" || true
fi

"$HML_DIR/preflight.sh" --mode run

psql_db() { dc exec -T db psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
has_state() { [ "$(psql_db -qAt -c "select count(*) from hml_ops.state where key = '$1'")" = "1" ]; }
mark_state() { psql_db -q -c "insert into hml_ops.state(key) values ('$1') on conflict do nothing"; }
# Variáveis do psql entram por stdin (\set), nunca na linha de comando (argv é visível a outros usuários da VPS).
with_vars() { local f="$1"; shift; { while [ "$#" -gt 1 ]; do printf "\\\\set %s '%s'\n" "$1" "$2"; shift 2; done; cat "$f"; }; }

log "== banco e Auth"
dc up -d --wait --wait-timeout 240 db auth
psql_db -q -c "create schema if not exists hml_ops; create table if not exists hml_ops.state(key text primary key, at timestamptz not null default now());"

log "== migrations do repositório (apenas neste banco descartável)"
for f in "$HML_REPO"/supabase/migrations/*.sql; do
  key="migration:$(basename "$f")"
  if has_state "$key"; then continue; fi
  log "aplicando $(basename "$f")"
  psql_db -q --single-transaction -f - < "$f"
  mark_state "$key"
done

# O banco só reconhece tokens de emissores registrados (koinon_private.identity_issuers; supabase/seed.sql só cobre o Supabase CLI local).
# Registra explicitamente o emissor deste Auth de homologação, sem tocar em nenhum outro.
iss="$(envval HML_SUPABASE_URL)/auth/v1"
psql_db -q -c "insert into koinon_private.identity_issuers(provider, issuer, audience, enabled) values ('supabase', '$iss', 'authenticated', true) on conflict (provider, issuer) do update set audience = excluded.audience, enabled = excluded.enabled"
ok "emissor $iss registrado em identity_issuers"

# A remediação pré-lançamento (Codex) é pré-requisito dos fluxos de jornada e de cadastro: falha cedo se faltar.
for fn in 'public.enroll_care_journey_result(uuid,uuid,uuid,uuid,uuid)' 'public.save_person_checked(uuid,uuid,text,text,uuid,text,text,boolean)'; do
  [ "$(psql_db -qAt -c "select to_regprocedure('$fn') is not null")" = "t" ] || die "função $fn ausente: a migration 20261216120000_pre_launch_remediation_01 não foi aplicada."
done
ok "migration de remediação pré-lançamento presente (jornada idempotente e cadastro com revisão de contato)"

if ! has_state "seed:base"; then
  log "== contas sintéticas e dados básicos (primeira vez)"
  ids="$(dc --profile tools run --rm -T tools node /scripts/create-users.mjs)"
  get() { printf '%s\n' "$ids" | sed -n "s/^$1=//p" | head -n 1; }
  for k in MANAGER_A_ID MANAGER_B_ID COLLABORATOR_ID PLATFORM_ADMIN_ID; do [[ "$(get "$k")" =~ ^[0-9a-f-]{36}$ ]] || die "conta $k não foi criada"; done
  with_vars "$HML_REPO/supabase/tests/auth_e2e_seed.sql" \
    manager_a "$(get MANAGER_A_ID)" manager_b "$(get MANAGER_B_ID)" collaborator "$(get COLLABORATOR_ID)" platform_admin "$(get PLATFORM_ADMIN_ID)" \
    memory_secret "$(envval HML_MEMORY_SECRET)" telemetry_secret "$(envval HML_TELEMETRY_SECRET)" | psql_db -q -f -
  with_vars "$HML_REPO/scripts/homologation/roles.sql" center_password "$(envval HML_CENTER_DB_PASSWORD)" | psql_db -q -f -
  mark_state "seed:base"
  { echo "MANAGER_A_ID=$(get MANAGER_A_ID)"; echo "COLLABORATOR_ID=$(get COLLABORATOR_ID)"; } > "$HML_STATE_DIR/ids.tmp"
fi
if ! has_state "seed:church"; then
  log "== rotina sintética da igreja"
  ids_file="$HML_STATE_DIR/ids.tmp"
  [ -f "$ids_file" ] || die "ids das contas indisponíveis; rode down.sh --purge e up.sh para recriar o banco descartável."
  with_vars "$HML_REPO/scripts/homologation/seed-church.sql" \
    manager_a "$(sed -n 's/^MANAGER_A_ID=//p' "$ids_file")" collaborator "$(sed -n 's/^COLLABORATOR_ID=//p' "$ids_file")" | psql_db -q -f -
  mark_state "seed:church"
  rm -f "$ids_file"
fi

log "== PostgREST e borda; exporta só o certificado público da CA interna; depois API e app"
dc up -d --wait --wait-timeout 240 rest edge
dc --profile tools run --rm -T pki-export
dc up -d --wait --wait-timeout 240 api web

log "== prontidão do PostgREST (requisição real pela borda interna; a imagem não tem healthcheck utilizável)"
rest_ready=0
for _ in $(seq 1 30); do
  if dc exec -T web node -e "fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + '/rest/v1/', { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, authorization: 'Bearer ' + process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } }).then(r => { console.log('HTTP ' + r.status); process.exit(r.status === 200 ? 0 : 1); }).catch(e => { console.log('erro ' + (e.cause && e.cause.code || e.message)); process.exit(1); })" > "$HML_STATE_DIR/rest-probe.out" 2>&1; then rest_ready=1; break; fi
  sleep 2
done
[ "$rest_ready" -eq 1 ] || die "PostgREST não respondeu 200 em /rest/v1/ pela borda interna em 60 s (última resposta: $(tr -d '\n' < "$HML_STATE_DIR/rest-probe.out"))."
rm -f "$HML_STATE_DIR/rest-probe.out"
ok "PostgREST responde 200 pela borda interna (HTTPS verificado)"

"$HML_DIR/status.sh" --smoke
log "== saúde da produção depois da subida"
if after="$(prod_health)"; then ok "produção continua saudável: $(echo "$after" | tr '\n' ' ')"; else die "A PRODUÇÃO NÃO RESPONDE 200 depois da subida ($after). Rode down.sh agora e investigue."; fi
trap - ERR
port="$(envval HML_EDGE_PORT)"
printf '\n%sHomologação no ar (somente loopback).%s\n  Borda local     : http://127.0.0.1:%s\n  Origem privada  : %s  (fase 2: tailscale serve --https=443 http://127.0.0.1:%s)\n  Contas          : %s/contas-de-teste.txt\n  Encerrar        : %s/down.sh\n' \
  "$c_grn" "$c_off" "$port" "$(envval HML_APP_ORIGIN)" "$port" "$HML_CONFIG_DIR" "$HML_DIR"
