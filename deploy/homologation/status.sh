#!/usr/bin/env bash
# Diagnóstico somente leitura da homologação (koinon-hml). Não altera nada.
# Uso: status.sh [--smoke]   (--smoke exige respostas HTTP corretas e sai 1 se alguma falhar)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
SMOKE=0; [ "${1:-}" = "--smoke" ] && SMOKE=1
guard_identity
[ -f "$HML_ENV" ] || die "falta $HML_ENV"
export HML_VERSION="${HML_VERSION:-$(git -C "$HML_REPO" rev-parse --short=12 HEAD)}"

log "== contêineres do projeto $HML_PROJECT"
dc ps -a --format 'table {{.Service}}\t{{.State}}\t{{.Health}}\t{{.Ports}}' || true
log "== consumo (somente contêineres do projeto)"
names="$(project_running | tr '\n' ' ')"
if [ -n "$names" ]; then "${DOCKER[@]}" stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.PIDs}}' $names; else log "(nenhum contêiner em execução)"; fi
log "== host: memória disponível $(mem_available_mb) MB, swap $(swap_used_pct)%, carga $(load1), disco livre $(disk_free_gb) GB"
log "== produção (somente leitura)"
prod_health || warn "a produção NÃO respondeu 200 em algum endpoint"

if [ "$SMOKE" -eq 1 ]; then
  port="$(envval HML_EDGE_PORT)"; bad=0
  check() { # nome url código-esperado
    local code; code="$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$2" || true)"
    if [ "$code" = "$3" ]; then ok "$1 -> $code"; else printf '%sFALHA%s %s -> %s (esperado %s)\n' "$c_red" "$c_off" "$1" "${code:-000}" "$3" >&2; bad=1; fi
  }
  check "borda"            "http://127.0.0.1:$port/healthz" 200
  check "login (via borda)" "http://127.0.0.1:$port/login" 200
  # prontidão do Flask e do Auth por dentro da rede do projeto (nenhuma porta publicada)
  api="$(dc exec -T api python -c "from urllib.request import urlopen; print(urlopen('http://127.0.0.1:8000/health/ready', timeout=5).status)" 2>/dev/null || echo 000)"
  [ "$api" = "200" ] && ok "Flask /health/ready -> 200" || { printf '%sFALHA%s Flask /health/ready -> %s\n' "$c_red" "$c_off" "$api" >&2; bad=1; }
  # nenhuma porta do projeto fora do loopback
  exposed="$("${DOCKER[@]}" ps --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Names}} {{.Ports}}' | grep -E '(0\.0\.0\.0|\[::\]):[0-9]+->' || true)"
  [ -z "$exposed" ] && ok "nenhuma porta publicada fora do loopback" || { printf '%sFALHA%s portas expostas: %s\n' "$c_red" "$c_off" "$exposed" >&2; bad=1; }
  [ "$bad" -eq 0 ] || exit 1
fi
