#!/usr/bin/env bash
# Regressão: um hml.env ANTIGO (mtime > 24 h) precisa gerar um backup com mtime de agora, aceito pela proteção de 60 min; backup velho/corrompido, não.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"; . ./smtp-backup-lib.sh
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
fail() { echo "FALHOU: $*" >&2; exit 1; }
printf 'HML_SMTP_PASS=segredo-sintetico\n' > "$T/hml.env"; chmod 600 "$T/hml.env"
touch -d '30 hours ago' "$T/hml.env"
[ -n "$(find "$T/hml.env" -mmin +1440)" ] || fail "preparo: o hml.env de teste deveria ter mais de 24 h"

b="$(backup_create "$T/hml.env" "$T/backups")"
[ -n "$(find "$b" -mmin -2)" ] || fail "o backup herdou o mtime antigo do hml.env"
backup_fresh_ok "$(backup_latest "$T/backups")" || fail "backup recém-criado de um hml.env antigo foi recusado pela proteção de 60 min"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) [ "$(stat -c %a "$b")" = "600" ] || fail "modo do backup != 600" ;; esac
cmp -s "$T/hml.env" "$b" || fail "conteúdo diferente"

touch -d '2 hours ago' "$b"
backup_fresh_ok "$b" && fail "a proteção de 60 min deixou passar um backup de 2 h (não pode ser removida)"
touch "$b"; backup_fresh_ok "$b" || fail "backup fresco deveria passar"
echo x >> "$b"; backup_fresh_ok "$b" && fail "backup adulterado (checksum) foi aceito"

# seleção pelo nome, não pelo mtime: o mais novo por carimbo vence mesmo com mtime mais velho
mkdir "$T/sel"; : > "$T/sel/hml.env.20260101T000000Z"; : > "$T/sel/hml.env.20260201T000000Z"; : > "$T/sel/hml.env.20260201T000000Z.sha256"
touch -d '1 hour ago' "$T/sel/hml.env.20260201T000000Z"; touch "$T/sel/hml.env.20260101T000000Z"
[ "$(basename "$(backup_latest "$T/sel")")" = "hml.env.20260201T000000Z" ] || fail "seleção deveria seguir o carimbo do nome"
echo "Backup do hml.env: regressão do mtime OK."
