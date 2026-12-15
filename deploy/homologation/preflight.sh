#!/usr/bin/env bash
# Verificações preventivas da homologação. NÃO altera nada: só lê e decide. Qualquer falha obrigatória => saída 1 (e up.sh aborta).
# Uso: preflight.sh [--mode init|build|run|status]
#   init   : identidade, checkout, recursos mínimos de build, portas (antes de existirem segredos)
#   build  : init + pilha de homologação PARADA e folga de memória para o build. Aceita a 1ª instalação (cold start):
#            sem segredos ainda (o init.sh só pode gerá-los depois do build do backend). Se já houver segredos, valida-os.
#   run    : segredos presentes, política do Compose renderizado, portas, recursos para rodar (up.sh SEMPRE roda este antes de subir)
#   status : como run, mas sem exigir recursos mínimos (só relata)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
MODE="run"; [ "${1:-}" = "--mode" ] && MODE="${2:?modo}"
case "$MODE" in init|build|run|status) ;; *) die "modo inválido: $MODE" ;; esac

fails=0
# Segredos e Compose renderizado: obrigatórios em run/status; em build só se já existirem (cold start); nunca em init.
secrets_required() { [ "$MODE" = "run" ] || [ "$MODE" = "status" ] || { [ "$MODE" = "build" ] && [ -n "$(envval HML_DB_PASSWORD 2>/dev/null)" ]; }; }
pass() { ok "$*"; }
fail() { printf '%sFALHA%s %s\n' "$c_red" "$c_off" "$*" >&2; fails=$((fails + 1)); }

guard_identity
set_version
pass "identidade: projeto $HML_PROJECT, checkout $HML_REPO @ $HML_VERSION (árvore limpa), daemon local"

# --- ACL padrão na raiz: anularia o umask e abriria segredos/checkout a outros usuários -----------------------------
if command -v getfacl >/dev/null 2>&1; then
  acl="$(getfacl -dpc "$HML_ROOT" 2>/dev/null | grep -v '^$' || true)"
  [ -z "$acl" ] && pass "sem ACL padrão em $HML_ROOT (o umask vale)" || fail "ACL padrão em $HML_ROOT anula o umask: $(echo "$acl" | tr '\n' ' ') (remova com: setfacl -b $HML_ROOT)"
fi

# --- arquivos do checkout montados nos contêineres ------------------------------------------------------------
# Lidos por outro usuário (postgres) ou por root sem CAP_DAC_OVERRIDE: precisam de leitura para "outros", escrita só do dono,
# e montagem somente leitura. Um checkout com umask 077 (600) derrubaria o banco no initdb ("99-jwt.sql: Permission denied").
mounts=0; f0=$fails
while read -r rel mmode; do
  mounts=$((mounts + 1)); f="$HML_DIR/$rel"
  if [ ! -f "$f" ] || [ -L "$f" ]; then fail "arquivo montado ausente ou link simbólico: $rel"; continue; fi
  m="$(stat -c '%a' "$f")"
  [ "$m" = "644" ] || { fail "arquivo montado $rel com modo $m: o usuário do contêiner não o lê (corrija com: chmod 0644 $f; o up.sh faz isso sozinho)"; continue; }
  [[ ",$mmode," == *,ro,* ]] || { fail "arquivo montado $rel sem :ro no compose.yaml"; continue; }
done < <(bind_mount_files)
[ "$mounts" -ge 4 ] || fail "esperava ao menos 4 arquivos montados no compose.yaml, achei $mounts"
[ "$fails" -eq "$f0" ] && pass "arquivos montados nos contêineres: $mounts, modo 644 e somente leitura ($(bind_mount_files | cut -d' ' -f1 | tr '\n' ' '))"

# --- arquivo de configuração ------------------------------------------------------------------------------
if [ ! -f "$HML_ENV" ]; then
  fail "falta $HML_ENV (copie deploy/homologation/env/hml.env.example com modo 600 e preencha HML_EDGE_PORT e HML_APP_ORIGIN)"
else
  perm="$(stat -c '%a' "$HML_ENV")"; owner="$(stat -c '%U' "$HML_ENV")"
  [ "$perm" = "600" ] && [ "$owner" = "$(id -un)" ] && pass "hml.env: modo 600, dono $owner" || fail "hml.env deve ter modo 600 e dono $(id -un) (tem $perm / $owner)"
  if grep -vE '^(#.*|HML_[A-Z0-9_]+=.*|)$' "$HML_ENV" >/dev/null; then fail "hml.env só pode conter linhas HML_*= e comentários"; else pass "hml.env: só variáveis HML_*"; fi
  if grep -vE '^[[:space:]]*#' "$HML_ENV" | grep -qiE 'supabase\.co|supabase\.com|firebase|googleapis|graph\.facebook|/opt/koinon/|redis://|amqp://'; then fail "hml.env referencia produção ou serviços externos (Supabase hospedado, Firebase, Google, Meta, Redis, RabbitMQ)"; else pass "hml.env: nenhuma credencial/endereço de produção reconhecido"; fi
  [ "$(envval HML_BIND_ADDR)" = "127.0.0.1" ] && pass "HML_BIND_ADDR=127.0.0.1" || fail "HML_BIND_ADDR deve ser 127.0.0.1"
  [ "$(envval HML_SUPABASE_URL)" = "https://hml-supabase.internal" ] && pass "Supabase de homologação interno" || fail "HML_SUPABASE_URL deve ser https://hml-supabase.internal"
  if ! secrets_required; then pass "1ª instalação (modo $MODE): segredos ainda não gerados; o init.sh os cria depois do build do backend e o preflight --mode run os exige antes de subir"
  elif [ "$(envval HML_ENV_ID)" = "koinon-hml" ]; then pass "HML_ENV_ID coerente"
  else fail "HML_ENV_ID deve ser koinon-hml (rode up.sh/init para gerar os segredos)"; fi

  port="$(envval HML_EDGE_PORT)"
  if ! [[ "$port" =~ ^[0-9]+$ ]] || [ "$port" -lt 1024 ] || [ "$port" -gt 65535 ]; then
    fail "HML_EDGE_PORT ausente/ inválida (1024-65535): defina só depois do inventário completo do Docker"
  else
    for d in $HML_DENY_PORTS; do [ "$port" != "$d" ] || fail "HML_EDGE_PORT=$port está na lista de portas proibidas"; done
    if used_ports | grep -qx "$port"; then
      # permitido apenas se a porta for da própria borda da homologação já em execução
      if project_running | grep -q . && "${DOCKER[@]}" ps --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Ports}}' | grep -q "127.0.0.1:$port->"; then pass "porta $port já é da borda da homologação"
      else fail "colisão: a porta $port já está em uso no host ou publicada por outro contêiner"; fi
    else pass "porta $port livre no host e no Docker"; fi
  fi
  origin="$(envval HML_APP_ORIGIN)"
  if [[ "$origin" =~ ^https://[a-z0-9.-]+(:[0-9]+)?$ ]] && ! [[ "$origin" =~ (localhost|127\.0\.0\.1) ]]; then pass "HML_APP_ORIGIN é uma origem HTTPS privada"; else fail "HML_APP_ORIGIN deve ser https://<host privado> (fase 2); recebido: '${origin:-vazio}'"; fi
  if secrets_required; then
    for k in HML_DB_PASSWORD HML_CENTER_DB_PASSWORD HML_JWT_SECRET HML_JWT_KEYS HML_JWKS HML_ANON_KEY HML_SERVICE_KEY HML_MEMORY_SECRET HML_TELEMETRY_SECRET HML_IDEMPOTENCY_SECRET HML_E2E_PASSWORD; do
      [ -n "$(envval "$k")" ] || { fail "segredo $k ainda não gerado"; break; }
    done
  fi
fi

# --- colisão de nomes/redes/volumes e compartilhamento indevido ---------------------------------------------
for kind in network volume; do
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    owner_label="$("${DOCKER[@]}" "$kind" inspect --format '{{ index .Labels "com.docker.compose.project" }}' "$name" 2>/dev/null || true)"
    [ "$owner_label" = "$HML_PROJECT" ] && pass "$kind $name pertence ao projeto" || fail "$kind $name existe mas NÃO pertence ao projeto $HML_PROJECT"
  done < <("${DOCKER[@]}" "$kind" ls --format '{{.Name}}' | grep -E '^koinon-hml[_-]' || true)
done
while IFS= read -r net; do
  [ -n "$net" ] || continue
  foreign="$("${DOCKER[@]}" network inspect --format '{{range .Containers}}{{.Name}} {{end}}' "$net" | tr ' ' '\n' | grep -v '^koinon-hml-' | grep -v '^$' || true)"
  if [ -z "$foreign" ]; then
    pass "nenhum contêiner externo na rede $net"
  elif [ "$foreign" = "salmo23-evolution-hml-evolution-1" ] &&
       "${DOCKER[@]}" inspect "$foreign" 2>/dev/null |
         python3 "$HML_DIR/network-peer-policy.py" "$net" "$foreign"; then
    pass "Evolution homologation autorizada como peer isolado na rede $net"
  else
    fail "contêineres de fora anexados à rede $net: $foreign"
  fi
done < <("${DOCKER[@]}" network ls --format '{{.Name}}' | grep -E '^koinon-hml_' || true)
conflict="$("${DOCKER[@]}" ps -a --format '{{.Names}} {{.Label "com.docker.compose.project"}}' | awk '$1 ~ /^koinon-hml-/ && $2 != "koinon-hml" {print $1}')"
[ -z "$conflict" ] && pass "nenhum contêiner com nome do projeto fora dele" || fail "contêineres com prefixo koinon-hml- fora do projeto: $conflict"

# --- recursos ---------------------------------------------------------------------------------------------
avail="$(mem_available_mb)"; swap="$(swap_used_pct)"; load="$(load1)"; disk="$(disk_free_gb)"
need_mem="$(envval HML_MIN_AVAILABLE_MB_RUN)"; need_mem="${need_mem:-2500}"
if [ "$MODE" = "build" ] || [ "$MODE" = "init" ]; then need_mem="$(envval HML_MIN_AVAILABLE_MB_BUILD)"; need_mem="${need_mem:-3500}"; fi
min_disk="$(envval HML_MIN_DISK_GB)"; min_disk="${min_disk:-20}"
max_swap="$(envval HML_MAX_SWAP_USED_PCT)"; max_swap="${max_swap:-25}"
max_load="$(envval HML_MAX_LOAD1)"; max_load="${max_load:-1.0}"
log "host: memória disponível ${avail} MB (mínimo ${need_mem}), swap em uso ${swap}% (máx ${max_swap}), carga 1 min ${load} (máx ${max_load}), disco livre ${disk} GB (mín ${min_disk})"
if [ "$MODE" != "status" ]; then
  [ "$avail" -ge "$need_mem" ] && pass "memória disponível suficiente" || fail "memória disponível ${avail} MB < ${need_mem} MB"
  [ "$swap" -le "$max_swap" ] && pass "swap sob controle" || fail "swap em uso ${swap}% > ${max_swap}%"
  awk -v l="$load" -v m="$max_load" 'BEGIN{exit !(l+0 <= m+0)}' && pass "carga do host aceitável" || fail "carga 1 min ${load} > ${max_load}: a produção está ocupada"
  [ "${disk:-0}" -ge "$min_disk" ] && pass "disco suficiente" || fail "disco livre ${disk:-?} GB < ${min_disk} GB"
fi
if [ "$MODE" = "build" ] && [ -n "$(project_running)" ]; then fail "pare a pilha de homologação antes de construir imagens (down.sh): o build não pode disputar memória com ela"; fi

# --- Tailscale: Funnel (exposição pública) nunca pode estar ligado (leitura apenas; só se o CLI existir) --------------
if command -v tailscale >/dev/null 2>&1; then
  ts_out="$( { tailscale funnel status; tailscale serve status; } 2>&1 || true)"
  if printf '%s' "$ts_out" | grep -qi 'funnel on'; then fail "Tailscale Funnel está LIGADO (exposição pública na internet). Desligue com 'tailscale funnel reset' e use apenas 'tailscale serve'."; else pass "Tailscale: nenhum Funnel ativo"; fi
else
  log "Tailscale ainda não instalado (esperado antes da fase 2): verificação de Funnel será feita quando existir."
fi

# --- saúde da produção ------------------------------------------------------------------------------------
if [ -f "$HML_ENV" ]; then
  if out="$(prod_health)"; then pass "saúde da produção (somente leitura): $(echo "$out" | tr '\n' ' ')"; else fail "a produção NÃO está saudável agora: $(echo "$out" | tr '\n' ' ')"; fi
fi

# --- política do Compose renderizado (flags, rede, portas, limites, credenciais) -----------------------------
if [ -f "$HML_ENV" ] && secrets_required; then
  if rendered="$(dc config --format json 2>/dev/null)"; then
    if echo "$rendered" | python3 "$HML_DIR/policy-check.py" - --raw "$HML_DIR/compose.yaml" --raw "$HML_DIR/Caddyfile" >/tmp/hml-policy.$$ 2>&1; then pass "política do Compose renderizado cumprida"; else fail "política violada:"; sed 's/^/        /' /tmp/hml-policy.$$ >&2; fi
    rm -f /tmp/hml-policy.$$
  else fail "docker compose config falhou (variáveis HML_* ausentes?)"; fi
fi

if [ "$fails" -gt 0 ]; then printf '\n%s%d verificação(ões) obrigatória(s) falharam. Nada foi alterado.%s\n' "$c_red" "$fails" "$c_off" >&2; exit 1; fi
printf '\n%sPreflight (%s) aprovado.%s\n' "$c_grn" "$MODE" "$c_off"
