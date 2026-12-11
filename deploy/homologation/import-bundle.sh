#!/usr/bin/env bash
# Importa um git bundle no checkout da homologação (koinon-hml) e posiciona o checkout no commit aprovado.
# NÃO muda contêineres nem banco: só o checkout. Qualquer divergência interrompe (nada é feito depois dela).
# Uso: import-bundle.sh <bundle> <sha256-do-bundle> <ref-nomeada> <sha-completo-aprovado> <sha-completo-base>
set -euo pipefail
die() { printf 'ABORTADO: %s\n' "$*" >&2; exit 1; }
[ "$#" -eq 5 ] || die "uso: import-bundle.sh <bundle> <sha256> <ref> <sha-alvo> <sha-base>"
bundle="$1"; want_sha256="$2"; ref="$3"; target="$4"; base="$5"
app="${HML_APP:-/opt/koinon-hml/app}"
[[ "$target" =~ ^[0-9a-f]{40}$ && "$base" =~ ^[0-9a-f]{40}$ ]] || die "informe os SHAs completos (40 hex)."
[[ "$ref" =~ ^[A-Za-z0-9._-]{1,80}$ ]] || die "nome de referência inválido."
[ -f "$bundle" ] && [ ! -L "$bundle" ] || die "bundle ausente ou link simbólico."
got="$(sha256sum "$bundle" | cut -d' ' -f1)"
[ "$got" = "$want_sha256" ] || die "SHA-256 do bundle não confere (esperado ${want_sha256:0:12}…, obtido ${got:0:12}…)."
cd "$app"
[ -z "$(git status --porcelain)" ] || die "o checkout tem alterações locais; nada foi feito."
[ "$(git rev-parse HEAD)" = "$base" ] || die "o checkout não está no commit base esperado ($(git rev-parse --short=12 HEAD))."
git bundle verify "$bundle" >/dev/null 2>&1 || die "o bundle não é válido para este repositório (pré-requisito ausente ou arquivo corrompido)."
git bundle list-heads "$bundle" | awk '{print $2}' | grep -qx "refs/tags/$ref" || die "o bundle não contém refs/tags/$ref."
git fetch --quiet --no-tags "$bundle" "refs/tags/$ref:refs/tags/$ref" || die "fetch do bundle falhou."
resolved="$(git rev-parse "refs/tags/$ref^{commit}")"
[ "$resolved" = "$target" ] || die "a referência aponta para ${resolved:0:12}, não para o SHA aprovado ${target:0:12}."
git merge-base --is-ancestor "$base" "$target" || die "o commit base não é ancestral do alvo."
git checkout --quiet --detach "$target"
[ "$(git rev-parse HEAD)" = "$target" ] && [ -z "$(git status --porcelain)" ] || die "checkout final inconsistente."
printf 'OK checkout em %s (%s commits desde a base). Contêineres e banco NÃO foram alterados.\n' "${target:0:12}" "$(git rev-list --count "$base..$target")"
