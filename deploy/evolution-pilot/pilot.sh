#!/usr/bin/env bash
# Piloto Evolution na VPS: diretório e projeto Docker PRÓPRIOS. Nunca toca /opt/koinon/app, /opt/koinon-hml nem recursos de outros projetos.
# Uso (usuário comum; o script pede sudo só para o Docker):
#   pilot.sh preflight   somente leitura: memória, CPU, disco, portas, Docker, inventário dos outros projetos
#   pilot.sh init        cria config/pilot.env (modo 600) com segredos novos (não sobrescreve)
#   pilot.sh pin         baixa a imagem, mostra versão/digest/licença e grava o digest em pilot.env
#   pilot.sh up          sobe SÓ o projeto koinon-evo-pilot e confirma loopback + isolamento
#   pilot.sh verify      isolamento: portas, redes, nada alterado nos outros projetos (compara com o snapshot do preflight)
#   pilot.sh status      estado e uso de recursos (somente leitura)
#   pilot.sh down        encerra o projeto (mantém volumes); `down --purge` apaga os volumes DO PILOTO
set -Eeuo pipefail
umask 077
PROJECT="koinon-evo-pilot"
ROOT="${PILOT_ROOT:-/opt/koinon-evolution-pilot}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENVF="$ROOT/config/pilot.env"
SNAP="$ROOT/state/others.snapshot"
NEED_MEM_MB=1200; NEED_DISK_MB=3000
die(){ printf 'ABORTADO %s\n' "$*" >&2; exit 1; }
ok(){ printf 'OK     %s\n' "$*"; }
warn(){ printf 'AVISO  %s\n' "$*" >&2; }
case "$DIR" in /opt/koinon/app/*|/opt/koinon-hml/*) die "rode a partir do checkout do piloto em $ROOT/app, não de produção/homologação.";; esac
[ "$DIR" = "$ROOT/app/deploy/evolution-pilot" ] || die "o checkout deve estar em $ROOT/app (está em $DIR)."
[ "$(id -u)" -ne 0 ] || die "não rode como root."
for v in COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_PROFILES DOCKER_HOST DOCKER_CONTEXT; do [ -z "${!v:-}" ] || die "variável $v definida: remova-a."; done
if command docker info >/dev/null 2>&1; then D=(docker); else sudo -v || die "sem acesso ao Docker."; D=(sudo docker); fi
"${D[@]}" compose version >/dev/null 2>&1 || die "plugin docker compose ausente."
dc(){ "${D[@]}" compose --project-name "$PROJECT" --project-directory "$DIR" --env-file "$ENVF" -f "$DIR/compose.yaml" "$@"; }
val(){ grep -E "^$1=" "$ENVF" | tail -n1 | cut -d= -f2-; }
others(){ "${D[@]}" ps -a --filter "label=com.docker.compose.project" --format '{{.Names}} {{.ID}} {{.Label "com.docker.compose.project"}} {{.Status}} {{.Ports}}' \
            | grep -v " $PROJECT " | sed -E 's/Up [^ ]+( [^ ]+)?( \(healthy\))?/Up/' | sort; }
need_env(){ [ -f "$ENVF" ] && [ "$(stat -c %a "$ENVF")" = 600 ] || die "falta $ENVF com modo 600 (rode init)."; }

verify_pilot() {
  need_env; fail=0; ORIGIN="http://127.0.0.1:$(val EVO_PILOT_PORT)"
  pub="$("${D[@]}" ps --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Names}} {{.Ports}}')"
  echo "$pub" | grep -E '0\.0\.0\.0|\[::\]' && { warn "FALHA: porta exposta fora do loopback"; fail=1; } || ok "nenhuma porta em 0.0.0.0/[::]"
  echo "$pub" | grep -q "127.0.0.1:$(val EVO_PILOT_PORT)->8080" && ok "admin só em 127.0.0.1:$(val EVO_PILOT_PORT)" || { warn "FALHA: loopback esperado"; fail=1; }
  for n in evo-internal; do "${D[@]}" network inspect "${PROJECT}_$n" --format '{{.Internal}}' | grep -q true && ok "rede $n interna" || { warn "FALHA: $n não é interna"; fail=1; }; done
  cur="$(others)"; diff <(cut -d' ' -f1,2,3 "$SNAP") <(echo "$cur" | cut -d' ' -f1,2,3) >/dev/null && ok "outros projetos: mesmos contêineres e IDs do snapshot (nenhum recriado/removido)" \
    || { warn "FALHA: outros projetos mudaram desde o preflight (investigue antes de continuar)"; fail=1; }
  curl -fsS -o /dev/null -m 5 -H "Origin: $ORIGIN" "http://127.0.0.1:$(val EVO_PILOT_PORT)/" && ok "Evolution responde no loopback" || { warn "FALHA: sem resposta"; fail=1; }
  code=$(curl -s -o /dev/null -m 5 -H "Origin: $ORIGIN" -w '%{http_code}' "http://127.0.0.1:$(val EVO_PILOT_PORT)/instance/fetchInstances"); [ "$code" = 401 ] && ok "API sem chave recusada (401)" || { warn "FALHA: sem chave deu $code"; fail=1; }
  return $fail
}

cmd="${1:-}"
case "$cmd" in
preflight)
  mkdir -p "$ROOT/state" "$ROOT/config"
  mem=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); cpus=$(nproc); load=$(cut -d' ' -f1 /proc/loadavg)
  disk=$(df -Pm "$ROOT" | awk 'NR==2{print $4}'); dkdisk=$(df -Pm /var/lib/docker 2>/dev/null | awk 'NR==2{print $4}')
  echo "memória disponível: ${mem} MB (precisa ${NEED_MEM_MB}); CPUs: $cpus (carga $load); disco livre: ${disk} MB em $ROOT, ${dkdisk:-?} MB em /var/lib/docker (precisa ${NEED_DISK_MB})"
  [ "$mem" -ge "$NEED_MEM_MB" ] || die "memória insuficiente: o piloto não deve competir com produção/homologação."
  [ "${dkdisk:-$disk}" -ge "$NEED_DISK_MB" ] || die "disco insuficiente."
  awk -v l="$load" -v c="$cpus" 'BEGIN{exit !(l < c*0.7)}' || die "carga alta (>70% das CPUs): tente outro horário."
  port="${EVO_PILOT_PORT:-18081}"
  if sudo ss -ltn "( sport = :$port )" | grep -q LISTEN; then die "porta $port ocupada: defina EVO_PILOT_PORT livre (1024-65535)."; fi
  ok "porta $port livre"
  echo "-- docker: versão e projetos existentes (somente leitura)"; "${D[@]}" version --format 'server {{.Server.Version}}'; "${D[@]}" compose version --short
  others | tee "$SNAP.new" | cut -d' ' -f1,3,4 ; mv "$SNAP.new" "$SNAP"; ok "snapshot dos outros projetos gravado em $SNAP"
  "${D[@]}" ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Names}}' | grep -q . && warn "o projeto $PROJECT já existe (ok se for reexecução)"
  ok "preflight concluído (nada alterado)" ;;
init)
  [ ! -e "$ENVF" ] || die "$ENVF já existe (não sobrescrevo)."
  mkdir -p "$ROOT/config"
  gen(){ python3 -c "import secrets;print(secrets.token_urlsafe($1))"; }
  { echo "EVO_PILOT_DB_PASSWORD=$(gen 32)"; echo "EVO_PILOT_API_KEY=$(gen 32)"; echo "EVO_PILOT_WEBHOOK_SECRET=$(gen 48)"
    echo "EVO_PILOT_PORT=${EVO_PILOT_PORT:-18081}"; echo "EVO_PILOT_IMAGE=evoapicloud/evolution-api:v2.3.8"; } > "$ENVF"
  chmod 600 "$ENVF"; ok "criado $ENVF (modo 600; valores não impressos)" ;;
pin)
  need_env; img="$(val EVO_PILOT_IMAGE)"; base="${img%%[@:]*}"; [[ "$img" == *:* || "$img" == *@* ]] || die "imagem sem tag"
  "${D[@]}" pull "$img" >/dev/null
  dig="$("${D[@]}" image inspect --format '{{index .RepoDigests 0}}' "$img")"
  echo "imagem: $img"; echo "digest: $dig"
  "${D[@]}" image inspect --format 'criada={{.Created}} rótulos={{json .Config.Labels}}' "$img" | cut -c1-600
  echo "-- licença: leia LICENSE e NOTICE da versão (https://github.com/EvolutionAPI/evolution-api/blob/v2.3.8/LICENSE) e confirme que NÃO é 2.4.x (exige ativação de licença)."
  case "$img" in *v2.4*|*2.4.*) die "2.4.x exige ativação de licença: não aprovado.";; esac
  sed -i "s#^EVO_PILOT_IMAGE=.*#EVO_PILOT_IMAGE=$dig#" "$ENVF"; ok "digest gravado em pilot.env (reproduzível)" ;;
up)
  need_env; [ -s "$SNAP" ] || die "rode preflight antes."
  case "$(val EVO_PILOT_IMAGE)" in *@sha256:*) ;; *) die "fixe o digest (pin) antes de subir.";; esac
  dc config -q; dc up -d --wait --wait-timeout 180; verify_pilot ;;
verify) verify_pilot ;;
status) need_env; dc ps; "${D[@]}" stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' $("${D[@]}" ps -q --filter "label=com.docker.compose.project=$PROJECT") ;;
down)
  need_env
  if [ "${2:-}" = "--purge" ]; then dc down -v; ok "projeto e volumes DO PILOTO removidos"; else dc down; ok "projeto parado (volumes mantidos)"; fi
  "${D[@]}" ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Names}}' | grep -q . && warn "ainda há contêineres do piloto" || ok "nenhum contêiner do piloto resta" ;;
*) sed -n 2,11p "$0"; exit 2 ;;
esac
