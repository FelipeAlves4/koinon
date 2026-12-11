#!/usr/bin/env bash
# Prova que um backup é restaurável SEM tocar no banco em uso: restaura o dump num banco temporário do mesmo servidor,
# compara a impressão digital com a registrada no backup e apaga o banco temporário. Somente leitura para a homologação.
# Uso: restore-check.sh <rótulo>
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
guard_identity
set_version
label="${1:?uso: restore-check.sh <rótulo>}"
[[ "$label" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || die "rótulo inválido."
dir="$HML_ROOT/backups/$label"
[ -f "$dir/db.dump" ] || die "backup $label não encontrado em $dir"
(cd "$dir" && sha256sum -c --quiet <(sed -n '/^sha256:/,$p' manifest.txt | tail -n +2 | sed 's/^  //')) || die "soma de verificação do backup não confere: o backup foi alterado ou está corrompido."
ok "somas de verificação do backup conferem"
scratch="hml_restore_check_$$"
admin() { dc exec -T db psql -h 127.0.0.1 -U postgres -d template1 -v ON_ERROR_STOP=1 "$@" </dev/null; }
cleanup() { admin -qAt -c "drop database if exists $scratch" >/dev/null 2>&1 || true; }
trap cleanup EXIT
admin -q -c "create database $scratch"
log "== restaurando em $scratch (o banco em uso não é tocado)"
errors="$(dc exec -T db pg_restore -h 127.0.0.1 -U postgres -d "$scratch" --no-owner --no-acl < "$dir/db.dump" 2>&1 | grep -c 'error:' || true)"
log "erros reportados pelo pg_restore: $errors (a prova é a impressão digital abaixo)"
dc exec -T db psql -h 127.0.0.1 -U postgres -d "$scratch" -v ON_ERROR_STOP=1 -qAt -f - < "$HML_DIR/fingerprint.sql" > "$dir/fingerprint.restored"
chmod 600 "$dir/fingerprint.restored"
if diff -u "$dir/fingerprint.before" "$dir/fingerprint.restored" > "$dir/fingerprint.diff"; then
  ok "restauração verificada: $(wc -l < "$dir/fingerprint.before") tabelas, linhas e conteúdo idênticos ao banco no momento do backup"
  rm -f "$dir/fingerprint.diff"
else
  head -n 20 "$dir/fingerprint.diff" >&2; die "a restauração NÃO reproduz o banco do backup (diferenças em $dir/fingerprint.diff)."
fi
