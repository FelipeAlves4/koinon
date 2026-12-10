#!/usr/bin/env bash
# SOMENTE CI: executa uma etapa de stage.sh no caminho de acesso ao Docker da matriz (HML_CI_ACCESS=direct|sudo).
# No caminho sudo, a etapa roda como o operador "hmlop" (fora do grupo docker), com ambiente mínimo e explícito,
# exatamente como Felipe na VPS: os scripts reais pedem sudo só para o Docker.
# Uso: run-stage.sh [--if-installed] <etapa>
set -uo pipefail
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "só no GitHub Actions" >&2; exit 1; }
only_if_installed=0; [ "${1:-}" = "--if-installed" ] && { only_if_installed=1; shift; }
stage="${1:?etapa}"
if [ "${HML_CI_ACCESS:-direct}" = "sudo" ]; then
  if [ "$only_if_installed" = 1 ] && ! sudo test -f /opt/koinon-hml/config/hml.env; then echo "nada instalado"; exit 0; fi
  st=0
  sudo -u hmlop -H env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/home/hmlop LANG=C.UTF-8 TERM=dumb \
    GITHUB_ACTIONS=true HML_EVIDENCE_DIR="$HML_EVIDENCE_DIR" HML_CI_TMP="$HML_CI_TMP" \
    bash -c 'cd /opt/koinon-hml/app && exec bash deploy/homologation/ci/stage.sh "$1"' _ "$stage" || st=$?
  sudo chmod -R a+rwX "$HML_EVIDENCE_DIR" "$HML_CI_TMP" 2>/dev/null || true
  exit "$st"
else
  if [ "$only_if_installed" = 1 ] && [ ! -f /opt/koinon-hml/config/hml.env ]; then echo "nada instalado"; exit 0; fi
  cd /opt/koinon-hml/app && exec bash deploy/homologation/ci/stage.sh "$stage"
fi
