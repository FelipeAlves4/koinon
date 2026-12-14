#!/usr/bin/env bash
# Funções comuns da homologação (projeto koinon-hml). Não é executado sozinho: os demais scripts fazem `source`.
# Regra de ouro: TODO comando Docker deste diretório passa por `dc` (projeto fixo) ou toca só em recursos com o prefixo/rótulo koinon-hml.
# Nunca usamos prune, remoção em massa, `down -v` fora de down.sh, nem tocamos em firewall, systemd ou Tailscale.
set -Eeuo pipefail
umask 077

HML_PROJECT="koinon-hml"
HML_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HML_REPO="$(cd "$HML_DIR/../.." && pwd)"
HML_ROOT="${HML_ROOT:-/opt/koinon-hml}"
HML_CONFIG_DIR="$HML_ROOT/config"
HML_STATE_DIR="$HML_ROOT/state"
HML_ENV="$HML_CONFIG_DIR/hml.env"
# Perfil opcional WA-LAB (laboratório WhatsApp): só wa-lab.sh o liga, por comando, com HML_WA_LAB=1 antes de `dc`. Segredos próprios, fora do hml.env.
HML_WA_LAB_ENV="$HML_CONFIG_DIR/wa-lab.env"
# Perfil opcional WA-META (Meta Cloud API, WA 02): mesmo mecanismo (HML_WA_META=1 só por comando em wa-meta.sh e no CI); nunca junto do WA-LAB.
HML_WA_META_ENV="$HML_CONFIG_DIR/wa-meta.env"
HML_WA_CAMPAIGNS_ENV="$HML_CONFIG_DIR/wa-campaigns.env"
# Portas que nunca podem ser usadas pela borda, além das que já estiverem ocupadas.
HML_DENY_PORTS="22 25 53 80 443 3000 5432 5672 6379 8000 8080 15672 54321 54322 54323 54324"

c_red=$'\e[31m'; c_grn=$'\e[32m'; c_ylw=$'\e[33m'; c_off=$'\e[0m'
log()  { printf '%s\n' "$*"; }
ok()   { printf '%sOK%s    %s\n' "$c_grn" "$c_off" "$*"; }
warn() { printf '%sAVISO%s %s\n' "$c_ylw" "$c_off" "$*" >&2; }
die()  { printf '%sABORTADO%s %s\n' "$c_red" "$c_off" "$*" >&2; exit 1; }

# --- identidade: impede operar o projeto errado, o checkout de produção ou um daemon remoto -------------------
guard_identity() {
  [ "$(id -u)" -ne 0 ] || die "não rode como root; use o usuário koinon (o script pede sudo só para o Docker)."
  case "$HML_REPO" in
    /opt/koinon/app|/opt/koinon/app/*) die "este é o checkout de PRODUÇÃO ($HML_REPO). A homologação usa um checkout próprio em $HML_ROOT/app." ;;
  esac
  [ "$HML_REPO" = "$HML_ROOT/app" ] || die "o checkout deve estar em $HML_ROOT/app (está em $HML_REPO)."
  local v
  for v in COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_PATH_SEPARATOR COMPOSE_PROFILES COMPOSE_ENV_FILES HML_WA_LAB HML_WA_META HML_WA_CAMPAIGNS; do
    if [ -n "${!v:-}" ]; then die "variável $v definida no ambiente: remova-a (o projeto é sempre $HML_PROJECT)."; fi
  done
  [ -z "${DOCKER_HOST:-}" ] || die "DOCKER_HOST definido: a homologação só opera o daemon local."
  [ -z "${DOCKER_CONTEXT:-}" ] || die "DOCKER_CONTEXT definido: a homologação só opera o contexto padrão."
  command -v python3 >/dev/null || die "python3 não encontrado."
  command -v curl >/dev/null || die "curl não encontrado."
  # `command`: decide pelo BINÁRIO, nunca por uma função/alias herdada do ambiente.
  if command docker info >/dev/null 2>&1; then DOCKER=(docker)
  else
    command -v sudo >/dev/null || die "sem acesso ao Docker e sem sudo."
    sudo -v || die "sudo necessário para o Docker (autentique-se e rode de novo)."
    DOCKER=(sudo docker)
    # O ticket do sudo expira (15 min por padrão). Um build longo em segundo plano que precisasse pedir a senha de novo
    # travaria (SIGTTIN). Renova o ticket sem pedir nada enquanto este script viver; morre junto com ele.
    ( while kill -0 "$$" 2>/dev/null; do sudo -n -v 2>/dev/null || true; sleep 60; done ) >/dev/null 2>&1 &
  fi
  "${DOCKER[@]}" compose version >/dev/null 2>&1 || die "o plugin 'docker compose' não está disponível."
}

# --- Compose com projeto, arquivo e env FIXOS --------------------------------------------------------------
# Do ambiente do processo, o Compose só precisa de HML_VERSION (tag das imagens); todo o resto vem do --env-file.
# Pelo sudo o ambiente é descartado (env_reset), então HML_VERSION vai EXPLICITAMENTE e SOZINHA via env(1): nada de sudo -E,
# nada de sudoers. Sem HML_VERSION o comando nem roda (a tag sairia vazia: "koinon-hml/backend:").
dc() {
  : "${HML_VERSION:?HML_VERSION não definido: chame set_version antes de usar o Compose}"
  local pre=()
  [ "${DOCKER[0]}" = "sudo" ] && pre=(sudo)
  # Perfil WA-LAB: acrescenta o overlay e o env de segredos SÓ quando o chamador pede por comando (`HML_WA_LAB=1 dc ...`, apenas em wa-lab.sh
  # e no CI). guard_identity recusa HML_WA_LAB herdado do ambiente: up.sh, down.sh e preflight nunca carregam o overlay.
  local files=(--file "$HML_DIR/compose.yaml") envs=(--env-file "$HML_ENV")
  if [ "${HML_WA_LAB:-}" = "1" ]; then
    files+=(--file "$HML_DIR/compose.wa-lab.yaml"); envs+=(--env-file "$HML_WA_LAB_ENV")
  fi
  if [ "${HML_WA_META:-}" = "1" ]; then
    [ "${HML_WA_LAB:-}" != "1" ] || die "WA-LAB e WA-META não podem estar ligados juntos (ambos trocam o provedor da api)."
    files+=(--file "$HML_DIR/compose.wa-meta.yaml"); envs+=(--env-file "$HML_WA_META_ENV")
  fi
  if [ "${HML_WA_CAMPAIGNS:-}" = "1" ]; then
    [ "${HML_WA_LAB:-}" = "1" ] || die "o runtime de campanhas exige WA-LAB ativo."
    files+=(--file "$HML_DIR/compose.wa-campaigns.yaml")
    envs+=(--env-file "$HML_WA_CAMPAIGNS_ENV")
  fi
  "${pre[@]}" env HML_VERSION="$HML_VERSION" docker compose --project-name "$HML_PROJECT" --project-directory "$HML_DIR" \
    "${files[@]}" "${envs[@]}" "$@"
}

# Valor de uma variável do hml.env sem executar o arquivo (nada de `source`).
envval() {
  local line
  line="$(grep -E "^$1=" "$HML_ENV" | tail -n 1 || true)"
  line="${line#*=}"; line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}

set_version() {
  git -C "$HML_REPO" rev-parse --git-dir >/dev/null 2>&1 || die "$HML_REPO não é um checkout Git."
  [ -z "$(git -C "$HML_REPO" status --porcelain)" ] || die "árvore Git suja em $HML_REPO: faça checkout limpo de um commit revisado."
  HML_VERSION="$(git -C "$HML_REPO" rev-parse --short=12 HEAD)"
  export HML_VERSION
}

# --- medições do host -------------------------------------------------------------------------------------
mem_available_mb() { awk '/^MemAvailable:/ {printf "%d", $2/1024}' /proc/meminfo; }
swap_used_pct()    { awk '/^SwapTotal:/ {t=$2} /^SwapFree:/ {f=$2} END {if (t>0) printf "%d", (t-f)*100/t; else print 0}' /proc/meminfo; }
load1()            { awk '{print $1}' /proc/loadavg; }
disk_free_gb()     { df -BG --output=avail /var/lib 2>/dev/null | tail -n 1 | tr -dc '0-9'; }

# Saúde da produção, somente leitura: (a) GET em loopback (HML_PROD_HEALTH_URLS) e (b) estado do healthcheck dos contêineres
# da produção (HML_PROD_CONTAINERS, via docker inspect). Na VPS a API e o frontend da produção não publicam porta (só o Caddy,
# em 80/443), por isso (b) é a verificação principal. Imprime uma linha por item; retorna 1 se algum não estiver saudável.
# Arquivos do checkout montados DIRETAMENTE nos contêineres (bind mount de arquivo). Fonte única: o próprio compose.yaml.
# Saída: "caminho_relativo modo_de_montagem" por linha (ex.: "db/jwt.sql ro").
bind_mount_files() {
  sed -nE 's#^[[:space:]]*-[[:space:]]+\./([^:[:space:]]+):[^:[:space:]]+(:([a-z,]+))?[[:space:]]*$#\1 \3#p' "$HML_DIR/compose.yaml"
}
# Um checkout feito com umask 077 deixa esses arquivos em 600 (dono do checkout). Dentro dos contêineres eles são lidos por
# OUTRO usuário (postgres no banco) ou por root SEM CAP_DAC_OVERRIDE (cap_drop ALL: Caddy e o utilitário Node), e a leitura falha.
# Corrige SÓ esses arquivos, um a um, para 0644: nada recursivo, nunca 777, sem tocar diretórios (o Docker resolve o caminho
# como root, então /opt/koinon-hml e app/ continuam 700) nem hml.env/contas-de-teste.txt (continuam 600). O git ignora a mudança
# (só registra o bit de execução), então a árvore continua limpa.
fix_bind_mount_perms() {
  local rel mode f me; me="$(id -un)"
  while read -r rel mode; do
    f="$HML_DIR/$rel"
    [ -f "$f" ] && [ ! -L "$f" ] || die "arquivo montado ausente ou link simbólico: $f"
    [ "$(stat -c '%U' "$f")" = "$me" ] || die "arquivo montado $f não pertence a $me: não altero arquivos de outro usuário."
    [ "$(stat -c '%a' "$f")" = "644" ] && continue
    chmod 0644 -- "$f"
    ok "permissão de $rel ajustada para 644 (leitura pelo usuário interno do contêiner; montagem $mode)"
  done < <(bind_mount_files)
}

prod_health() {
  local urls code rc=0 url names name st
  urls="$(envval HML_PROD_HEALTH_URLS)"
  names="$(envval HML_PROD_CONTAINERS)"
  [ -n "$urls$names" ] || { warn "HML_PROD_HEALTH_URLS e HML_PROD_CONTAINERS vazios: a saúde da produção NÃO está sendo conferida."; return 0; }
  for name in $names; do
    case "$name" in koinon-hml*) die "HML_PROD_CONTAINERS não pode citar contêineres da homologação";; esac
    st="$("${DOCKER[@]}" inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{else}}sem-healthcheck{{end}}' "$name" 2>/dev/null || echo ausente)"
    printf 'contêiner %s %s\n' "$name" "$st"
    case "$st" in running/healthy|running/sem-healthcheck) ;; *) rc=1;; esac
  done
  for url in $urls; do
    case "$url" in http://127.0.0.1:*) ;; *) die "HML_PROD_HEALTH_URLS só aceita http://127.0.0.1:...";; esac
    code="$(curl -s -o /dev/null -m 8 -w '%{http_code}' "$url" || true)"
    printf '%s %s\n' "$url" "${code:-000}"
    [ "$code" = "200" ] || rc=1
  done
  return "$rc"
}

# Portas já usadas: no host (ss) e publicadas por QUALQUER contêiner (inclusive parados que a reservam).
used_ports() {
  { ss -ltnH 2>/dev/null | awk '{n=split($4,a,":"); print a[n]}'
    "${DOCKER[@]}" ps -a --format '{{.Ports}}' 2>/dev/null | grep -oE ':[0-9]+->' | tr -d ':>-'
  } | sort -un
}

project_containers() { "${DOCKER[@]}" ps -a --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Names}}'; }
project_running()    { "${DOCKER[@]}" ps --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Names}}'; }
