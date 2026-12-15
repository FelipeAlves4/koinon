#!/usr/bin/env bash
# Perfil OPCIONAL WA-LAB da homologação (laboratório WhatsApp / Evolution, WA 01). Nunca é carregado por up.sh, down.sh nem preflight.
# Uso: wa-lab.sh status            somente leitura: estado do perfil, redes, portas, provedor ativo (nomes, nunca valores)
#      wa-lab.sh check             valida wa-lab.env, a política do overlay renderizado e o contêiner da Evolution (não altera nada)
#      wa-lab.sh on                liga: portão wa-gw + flags Evolution reais + conecta Evolution à rede wa-lab
#      wa-lab.sh probe             prova o isolamento a partir da rede wa-lab (mesma posição da Evolution) e a partir da api
#      wa-lab.sh off               desliga: desconecta a Evolution, remove o portão e as redes wa-*, recria a api em Mock (configuração convencional)
# Não toca no contêiner, nos volumes nem nas instâncias da Evolution (só conecta/desconecta UMA rede). Sem prune, sem down -v.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cmd="${1:-status}"
guard_identity
set_version
[ -f "$HML_ENV" ] || die "falta $HML_ENV: a homologação convencional ainda não foi instalada (up.sh)."

NET_LAB="${HML_PROJECT}_wa-lab"
NET_API="${HML_PROJECT}_wa-api"
NET_WORKER_GATEWAY="${HML_PROJECT}_wa-worker-gateway"
GW_ALIAS="evolution-lab"
dcl() { HML_WA_LAB=1 dc "$@"; }                       # único ponto que liga o overlay
docker_() { "${DOCKER[@]}" "$@"; }

# Valor de wa-lab.env sem executá-lo.
walval() {
  local line
  line="$(grep -E "^$1=" "$HML_WA_LAB_ENV" | tail -n 1 || true)"
  line="${line#*=}"; line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}

# --- wa-lab.env: modo 600, dono correto, só chaves conhecidas, valores plausíveis (nunca imprime valores) -----------------------
validate_env() {
  [ -f "$HML_WA_LAB_ENV" ] && [ ! -L "$HML_WA_LAB_ENV" ] || die "falta $HML_WA_LAB_ENV (copie deploy/homologation/env/wa-lab.env.example com modo 600 e preencha)."
  [ "$(stat -c '%a' "$HML_WA_LAB_ENV")" = "600" ] && [ "$(stat -c '%U' "$HML_WA_LAB_ENV")" = "$(id -un)" ] \
    || die "wa-lab.env deve ter modo 600 e dono $(id -un) (tem $(stat -c '%a %U' "$HML_WA_LAB_ENV"))."
  if grep -vE '^(#.*|HML_WA_[A-Z_]+=.*|)$' "$HML_WA_LAB_ENV" >/dev/null; then die "wa-lab.env só pode ter linhas HML_WA_*= e comentários."; fi
  local k origin key secret
  for k in HML_WA_LAB_CONTAINER HML_WA_EVOLUTION_ORIGIN HML_WA_EVOLUTION_API_KEY HML_WA_WEBHOOK_SECRET; do
    [ -n "$(walval "$k")" ] || die "wa-lab.env: $k vazio."
  done
  origin="$(walval HML_WA_EVOLUTION_ORIGIN)"; key="$(walval HML_WA_EVOLUTION_API_KEY)"; secret="$(walval HML_WA_WEBHOOK_SECRET)"
  [[ "$origin" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$ ]] || die "HML_WA_EVOLUTION_ORIGIN deve ser uma origem exata http(s)://host[:porta] (nunca '*')."
  [ "${#key}" -ge 16 ] || die "HML_WA_EVOLUTION_API_KEY curta (16+ caracteres)."
  [ "${#secret}" -ge 32 ] || die "HML_WA_WEBHOOK_SECRET curto (32+ caracteres)."
  [ "$key" != "$secret" ] || die "chave da API e segredo do webhook devem ser diferentes."
  [[ "$(walval HML_WA_LAB_CONTAINER)" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || die "HML_WA_LAB_CONTAINER inválido."
  ok "wa-lab.env: modo 600, chaves conhecidas, valores plausíveis (valores não impressos)"
}

# O Caddyfile do portão é lido por root SEM CAP_DAC_OVERRIDE dentro do contêiner: precisa de 644 (arquivo montado somente leitura).
fix_gateway_file() {
  local f="$HML_DIR/wa-lab/Caddyfile"
  [ -f "$f" ] && [ ! -L "$f" ] || die "arquivo do portão ausente ou link simbólico: $f"
  [ "$(stat -c '%U' "$f")" = "$(id -un)" ] || die "$f não pertence a $(id -un)."
  [ "$(stat -c '%a' "$f")" = "644" ] || { chmod 0644 -- "$f"; ok "permissão de wa-lab/Caddyfile ajustada para 644"; }
}

# Política do overlay renderizado (somente leitura). O padrão continua exigindo Mock-only; só --wa-lab aceita o overlay.
check_policy() {
  local rendered; rendered="$(mktemp "$HML_STATE_DIR/wa-rendered.XXXXXX")"
  dcl --profile tools config --format json > "$rendered" 2>/dev/null || { rm -f "$rendered"; die "docker compose config falhou com o overlay (wa-lab.env incompleto?)."; }
  python3 "$HML_DIR/policy-check.py" --wa-lab "$rendered" --wa-caddy "$HML_DIR/wa-lab/Caddyfile" \
    --raw "$HML_DIR/compose.wa-lab.yaml" --raw "$HML_DIR/wa-lab/Caddyfile" --env "$HML_DIR/env/wa-lab.env.example" \
    || { rm -f "$rendered"; die "política WA-LAB violada: nada foi alterado."; }
  rm -f "$rendered"
}

# Contêiner da Evolution: só inspeção. Recusa o que enfraqueceria o isolamento.
check_evolution() {
  local c="$1" project ports privileged
  docker_ inspect "$c" >/dev/null 2>&1 || die "contêiner da Evolution '$c' não existe."
  [ "$(docker_ inspect -f '{{.State.Running}}' "$c")" = "true" ] || die "contêiner '$c' não está em execução."
  project="$(docker_ inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$c")"
  [ "$project" != "$HML_PROJECT" ] || die "'$c' pertence ao projeto $HML_PROJECT: a Evolution é um contêiner do laboratório, não da homologação."
  privileged="$(docker_ inspect -f '{{.HostConfig.Privileged}}' "$c")"
  [ "$privileged" = "false" ] || die "'$c' é privilegiado: recusado."
  # Portas publicadas: somente loopback.
  ports="$(docker_ inspect -f '{{range $p, $b := .NetworkSettings.Ports}}{{range $b}}{{.HostIp}}:{{.HostPort}} {{end}}{{end}}' "$c")"
  if printf '%s' "$ports" | tr ' ' '\n' | grep -Ev '^(127\.0\.0\.1|::1):[0-9]+$|^$' | grep -q .; then
    die "'$c' publica porta fora do loopback ($ports): a Evolution só pode estar em 127.0.0.1."
  fi
  # A porta da borda da homologação é lida, nunca alterada; só avisa se coincidir com a da Evolution.
  local edge; edge="$(envval HML_EDGE_PORT)"
  if printf '%s' "$ports" | tr ' ' '\n' | grep -qE ":$edge\$"; then
    die "a Evolution publica a mesma porta host da borda da homologação ($edge). Esta homologação já usa $edge: não a altere; mova a publicação da Evolution."
  fi
  ok "Evolution '$c': em execução, fora do projeto, não privilegiada, portas só em loopback (${ports:-nenhuma}); borda da homologação continua em 127.0.0.1:$edge"
}

evolution_attached() { docker_ inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$1" 2>/dev/null | tr ' ' '\n' | grep -qx "$NET_LAB"; }

api_provider() { dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER 2>/dev/null | tr -d '\r'; }
api_has_evolution_env() { dc exec -T api env 2>/dev/null | cut -d= -f1 | grep -qE '^KOINON_EVOLUTION_'; }
gw_id() { docker_ ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=wa-gw"; }

case "$cmd" in
status)
  log "Perfil WA-LAB da homologação $HML_PROJECT (somente leitura; nenhum valor secreto é impresso)"
  log "seletor legado da api: $(api_provider || echo '?') (a Central resolve por canal) | variáveis KOINON_EVOLUTION_* na api: $(api_has_evolution_env && echo sim || echo não)"
  gid="$(gw_id)"
  if [ -n "$gid" ]; then log "portão wa-gw: presente ($(docker_ inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$gid"))"; else log "portão wa-gw: ausente"; fi
  for n in "$NET_API" "$NET_LAB"; do
    if docker_ network inspect "$n" >/dev/null 2>&1; then log "rede $n: interna=$(docker_ network inspect -f '{{.Internal}}' "$n"), membros: $(docker_ network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$n")"
    else log "rede $n: ausente"; fi
  done
  log "borda da homologação: 127.0.0.1:$(envval HML_EDGE_PORT) (inalterada por este perfil)"
  ;;

check)
  validate_env
  fix_gateway_file
  check_policy
  check_evolution "$(walval HML_WA_LAB_CONTAINER)"
  ok "check concluído: nada foi alterado"
  ;;

on)
  validate_env
  fix_gateway_file
  LAB="$(walval HML_WA_LAB_CONTAINER)"
  [ -n "$(dc ps -q --status running api)" ] || die "a homologação convencional precisa estar no ar (api em execução). Rode up.sh antes."
  check_policy
  check_evolution "$LAB"
  # Recria api e web com as flags efetivas do perfil; o web mantém a rede normal e não acessa Evolution.
  # O portão continua sendo o único serviço novo. Nenhum volume ou instância é alterado.
  dcl up -d --no-build --no-deps --wait --wait-timeout 180 wa-gw api web
  if evolution_attached "$LAB"; then ok "Evolution '$LAB' já está conectada a $NET_LAB"
  else docker_ network connect --alias "$GW_ALIAS" "$NET_LAB" "$LAB"; ok "Evolution '$LAB' conectada a $NET_LAB (alias $GW_ALIAS)"; fi
  log "Provedor ativo: $(api_provider). A Evolution deve registrar o webhook em http://wa-gw:9000/api/v1/communication/whatsapp/evolution/webhook (o Salmo23 faz isso ao criar o canal)."
  log "Próximo passo: wa-lab.sh probe"
  ;;

probe)
  validate_env
  LAB="$(walval HML_WA_LAB_CONTAINER)"
  [ -n "$(gw_id)" ] || die "wa-gw não está no ar: rode wa-lab.sh on."
  rc=0
  # (a) A partir da rede wa-lab (posição da Evolution): contêiner descartável, só nessa rede, sem capacidades, sem raiz gravável.
  targets=""
  for svc in api web db auth rest edge; do
    for id in $(dc ps -q "$svc"); do
      for ip in $(docker_ inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$v.IPAddress}} {{end}}' "$id"); do
        case "$svc" in api) p=8000 ;; web) p=3000 ;; db) p=5432 ;; auth) p=9999 ;; rest) p=3000 ;; edge) p=8080 ;; esac
        targets="$targets $svc=$ip:$p"
      done
    done
  done
  gid="$(gw_id)"
  for ip in $(docker_ inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{if eq $k "'"$NET_API"'"}}{{$v.IPAddress}}{{end}}{{end}}' "$gid"); do targets="$targets wa-gw-wa-api=$ip:9000"; done
  secret_file="$(mktemp "$HML_STATE_DIR/wa-secret.XXXXXX")"; probe_file="$(mktemp "$HML_STATE_DIR/wa-probe.XXXXXX")"
  trap 'rm -f "$secret_file" "$probe_file"' EXIT
  cp -- "$HML_DIR/wa-lab/probe.mjs" "$probe_file"; chmod 0644 "$probe_file"   # cópia legível pelo usuário do contêiner (checkout umask 077 deixa 600)
  printf '%s' "$(walval HML_WA_WEBHOOK_SECRET)" > "$secret_file"; chmod 0644 "$secret_file"   # pasta 700: só o Docker (root) a atravessa
  node_image="$(docker_ image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^node:24-alpine$' | head -n 1 || true)"
  [ -n "$node_image" ] || die "imagem node:24-alpine ausente (o up.sh a usa no perfil tools)."
  log "== a partir da rede wa-lab (posição da Evolution) =="
  docker_ run --rm --name hml-wa-probe --network "$NET_LAB" --read-only --cap-drop ALL --security-opt no-new-privileges:true \
    --memory 128m --pids-limit 64 --user 1000:1000 \
    -v "$probe_file:/probe.mjs:ro" -v "$secret_file:/secret:ro" \
    -e "PROBE_TARGETS=${targets# }" -e PROBE_SECRET_FILE=/secret "$node_image" node /probe.mjs || rc=1
  rm -f "$secret_file" "$probe_file"; trap - EXIT
  # (b) A partir da api: sem internet, sem rota direta à Evolution; só o portão, só as operações listadas.
  log "== a partir da api =="
  dc exec -T api python - <<'PY' || rc=1
import socket, sys, urllib.error, urllib.request
failed = 0
def report(ok, text):
    global failed
    print(("PASS " if ok else "FAIL ") + text)
    failed |= (not ok)
def status(method, url, data=None):
    req = urllib.request.Request(url, method=method, data=data)
    try:
        return urllib.request.urlopen(req, timeout=6).status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0
for url in ("https://example.com", "http://1.1.1.1"):
    report(status("GET", url) == 0, f"api sem saída para a internet ({url.split('//')[1]})")
try:
    socket.getaddrinfo("evolution-lab", 8080); resolved = True
except OSError:
    resolved = False
report(not resolved, "api não resolve o nome da Evolution (sem rota direta)")
for method, path in (("DELETE", "/instance/delete/x"), ("GET", "/chat/findChats/x"), ("POST", "/settings/set/x"), ("GET", "/")):
    code = status(method, f"http://wa-gw:9100{path}", b"{}" if method == "POST" else None)
    report(code == 403, f"{method} {path} recusado pelo portão (403; veio {code})")
sys.exit(1 if failed else 0)
PY
  # (c) Todas as redes da api e do portão são internas (nenhuma rota para fora).
  for svc in api wa-gw; do
    if [ "$svc" = wa-gw ]; then id="$gid"; else id="$(dc ps -q api)"; fi
    for n in $(docker_ inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$id"); do
      if [ "$(docker_ network inspect -f '{{.Internal}}' "$n")" = "true" ]; then echo "PASS $svc: rede $n é interna"
      else echo "FAIL $svc: rede $n NÃO é interna"; rc=1; fi
    done
  done
  [ "$rc" -eq 0 ] && ok "probe: isolamento comprovado" || die "probe: há verificações reprovadas (veja acima)."
  ;;

off)
  if docker_ network inspect "$NET_WORKER_GATEWAY" >/dev/null 2>&1; then
    members="$(docker_ network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$NET_WORKER_GATEWAY")"
    if printf '%s' "$members" | grep -qE 'campaign-(worker|scheduler)'; then
      die "runtime de campanhas ainda conectado ($members): rode wa-campaigns.sh off antes."
    fi
  fi
  LAB=""; [ -f "$HML_WA_LAB_ENV" ] && LAB="$(walval HML_WA_LAB_CONTAINER)"
  # 1. Desconecta a Evolution da rede wa-lab (qualquer contêiner de fora do projeto ligado a ela; o contêiner em si não é tocado).
  if docker_ network inspect "$NET_LAB" >/dev/null 2>&1; then
    for c in $(docker_ network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$NET_LAB"); do
      proj="$(docker_ inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$c" 2>/dev/null || true)"
      [ "$proj" = "$HML_PROJECT" ] && continue
      docker_ network disconnect "$NET_LAB" "$c" && ok "contêiner '$c' desconectado de $NET_LAB (não foi parado nem alterado)"
    done
  fi
  # 2. Remove o portão (por rótulo do projeto, sem depender do wa-lab.env).
  gid="$(gw_id)"; [ -z "$gid" ] || { docker_ rm -f "$gid" >/dev/null; ok "portão wa-gw removido"; }
  # 3. Volta à configuração convencional: api e web são recriados pelo compose.yaml padrão.
  dc up -d --no-build --no-deps --wait --wait-timeout 180 api web
  # 4. Remove as redes wa-* do projeto (por nome e rótulo; sem prune).
  for n in "$NET_API" "$NET_LAB" "$NET_WORKER_GATEWAY"; do
    if docker_ network inspect "$n" >/dev/null 2>&1; then
      [ "$(docker_ network inspect -f '{{ index .Labels "com.docker.compose.project" }}' "$n")" = "$HML_PROJECT" ] || die "a rede $n não pertence ao projeto: recusado."
      docker_ network rm "$n" >/dev/null && ok "rede $n removida"
    fi
  done
  # 5. Confirma.
  prov="$(api_provider)"
  [ "$prov" = "mock" ] || die "a api não voltou ao Mock (provedor=$prov)."
  ! api_has_evolution_env || die "a api ainda tem variáveis KOINON_EVOLUTION_*."
  [ "$(dc exec -T web printenv KOINON_WHATSAPP_SIMULATION_ENABLED 2>/dev/null | tr -d '\r')" = "true" ] \
    || die "o BFF não voltou à configuração convencional de simulação."
  [ -z "$(gw_id)" ] || die "o portão ainda existe."
  ok "WA-LAB desligado: api em Mock, sem variáveis Evolution, sem portão e sem redes wa-*. wa-lab.env foi preservado (apague-o à mão se não for reusar)."
  ;;

*) die "uso: wa-lab.sh status | check | on | probe | off" ;;
esac
