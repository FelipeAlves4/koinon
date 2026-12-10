#!/usr/bin/env bash
# Encerra a homologação (koinon-hml). Só atua em recursos do projeto, sempre por nome/rótulo. Sem prune, sem remoção em massa.
# Uso: down.sh                 para e remove contêineres e redes do projeto; PRESERVA os volumes (dados sintéticos)
#      down.sh --purge         também remove os volumes do projeto (pede que você digite o nome do projeto)
#      down.sh --purge --images  também remove as imagens koinon-hml/* da versão atual (rollback completo)
#      down.sh --purge-files   remove SÓ os arquivos conhecidos de config/estado (sem rm -r; o checkout em app/ fica para você apagar à mão)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
PURGE=0; IMAGES=0; FILES=0
for a in "$@"; do case "$a" in --purge) PURGE=1 ;; --images) IMAGES=1 ;; --purge-files) FILES=1 ;; *) die "opção desconhecida: $a" ;; esac; done
if [ "$FILES" -eq 1 ]; then
  # Sem remoção recursiva: caminho literal, sem symlink, dono correto e nenhum contêiner do projeto restante.
  guard_identity
  [ "$HML_ROOT" = "/opt/koinon-hml" ] || die "--purge-files só opera em /opt/koinon-hml (HML_ROOT=$HML_ROOT)."
  [ ! -L "$HML_ROOT" ] && [ ! -L "$HML_CONFIG_DIR" ] && [ ! -L "$HML_STATE_DIR" ] || die "caminho com link simbólico: recusado."
  [ "$(stat -c '%U' "$HML_ROOT")" = "$(id -un)" ] || die "$HML_ROOT não pertence a $(id -un)."
  [ -z "$(project_containers || true)" ] || die "ainda há contêineres do projeto: rode down.sh --purge antes."
  for f in "$HML_ENV" "$HML_CONFIG_DIR/contas-de-teste.txt" "$HML_STATE_DIR/prod-health.before" "$HML_STATE_DIR/ids.tmp" "$HML_STATE_DIR/build-aborted" "$HML_STATE_DIR/rest-probe.out"; do
    [ -f "$f" ] && [ ! -L "$f" ] && rm -f -- "$f" && log "removido $f"
  done
  rmdir "$HML_CONFIG_DIR" "$HML_STATE_DIR" 2>/dev/null || warn "config/state não ficaram vazios: confira à mão (nada além dos arquivos acima foi removido)."
  log "O checkout $HML_ROOT/app não é removido por este script."
  exit 0
fi
[ "$IMAGES" -eq 0 ] || [ "$PURGE" -eq 1 ] || die "--images só com --purge."
guard_identity
[ -f "$HML_ENV" ] || die "falta $HML_ENV (sem ele o Compose não consegue interpolar o projeto; nada foi alterado)."
export HML_VERSION="${HML_VERSION:-$(git -C "$HML_REPO" rev-parse --short=12 HEAD)}"

before="$(prod_health || true)"

if [ "$PURGE" -eq 1 ]; then
  printf 'Isto apaga os DADOS SINTÉTICOS da homologação (volumes %s_*). Digite o nome do projeto para confirmar: ' "$HML_PROJECT"
  read -r answer
  [ "$answer" = "$HML_PROJECT" ] || die "confirmação incorreta; nada foi apagado."
  dc --profile tools down --remove-orphans --volumes
  # confirmação independente: só sobra algo se não pertencia ao projeto (nunca removemos por padrão de nome)
  left="$("${DOCKER[@]}" volume ls --filter "label=com.docker.compose.project=$HML_PROJECT" --format '{{.Name}}')"
  [ -z "$left" ] || warn "volumes do projeto ainda presentes: $left"
else
  dc --profile tools down --remove-orphans
fi

if [ "$IMAGES" -eq 1 ]; then
  for img in "koinon-hml/frontend:$HML_VERSION" "koinon-hml/backend:$HML_VERSION"; do
    "${DOCKER[@]}" image inspect "$img" >/dev/null 2>&1 && "${DOCKER[@]}" image rm "$img" || true   # sem -f: se algo usar a imagem, ela fica
  done
fi

rest="$(project_containers || true)"
[ -z "$rest" ] && ok "nenhum contêiner do projeto $HML_PROJECT restou" || warn "restaram: $rest"
if after="$(prod_health)"; then ok "produção continua saudável: $(echo "$after" | tr '\n' ' ')"; else warn "A PRODUÇÃO NÃO RESPONDE 200 ($after). Antes: $before"; exit 1; fi
