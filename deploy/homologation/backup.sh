#!/usr/bin/env bash
# Backup LÓGICO da homologação (koinon-hml): banco (pg_dump -Fc), configuração/estado do operador e manifesto com somas de verificação.
# Não para nada, não altera o banco e nunca imprime segredos. O conteúdo fica em $HML_ROOT/backups/<rótulo> (modo 700; arquivos 600).
# Uso: backup.sh [rótulo]      (padrão: data UTC). Depois: restore-check.sh <rótulo> prova que o backup é restaurável.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
guard_identity
set_version
[ -f "$HML_ENV" ] || die "falta $HML_ENV"
label="${1:-$(date -u +%Y%m%dT%H%M%SZ)}"
[[ "$label" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || die "rótulo inválido (use letras, números, ponto, hífen, sublinhado)."
dir="$HML_ROOT/backups/$label"
[ ! -e "$dir" ] || die "já existe um backup com o rótulo $label (nunca sobrescrevo backup)."
dc ps --status running --format '{{.Service}}' | grep -qx db || die "o banco da homologação não está em execução."

psql_db() { dc exec -T db psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
install -d -m 700 "$HML_ROOT/backups" "$dir"

log "== impressão digital antes"
install -m 600 "$HML_DIR/fingerprint.sql" "$dir/fingerprint.sql"
psql_db -qAt -f - < "$HML_DIR/fingerprint.sql" > "$dir/fingerprint.before"
[ -s "$dir/fingerprint.before" ] || die "impressão digital vazia."

log "== pg_dump (formato custom, banco postgres)"
dc exec -T db pg_dump -h 127.0.0.1 -U postgres -d postgres -Fc > "$dir/db.dump"
[ -s "$dir/db.dump" ] || die "pg_dump não gerou dados."

log "== configurações do banco e dos papéis (pg_dump não as inclui)"
psql_db -qAt -c "
select format('alter database postgres set %I to %L;', split_part(c, '=', 1), substr(c, position('=' in c) + 1))
  from pg_db_role_setting s, unnest(s.setconfig) c
 where s.setrole = 0 and s.setdatabase = (select oid from pg_database where datname = 'postgres')
union all
select format('alter role %I in database postgres set %I to %L;', r.rolname, split_part(c, '=', 1), substr(c, position('=' in c) + 1))
  from pg_db_role_setting s join pg_roles r on r.oid = s.setrole, unnest(s.setconfig) c
 where s.setrole <> 0 and s.setdatabase = (select oid from pg_database where datname = 'postgres')" > "$dir/settings.sql"

psql_db -qAt -f - < "$HML_DIR/fingerprint.sql" > "$dir/fingerprint.after"
cmp -s "$dir/fingerprint.before" "$dir/fingerprint.after" || { rm -rf "$dir"; die "o banco mudou durante o backup; nada foi mantido. Rode de novo com a aplicação ociosa."; }
rm -f "$dir/fingerprint.after"
psql_db -qAt -c "select key || ' ' || at from hml_ops.state order by at, key" > "$dir/state-keys.txt"

log "== configuração e estado do operador (contém segredos: modo 600)"
tar -C "$HML_ROOT" --exclude='state/*.tmp' -cf "$dir/operator-state.tar" config state
chmod 600 "$dir"/*

{
  echo "rótulo: $label"
  echo "criado em (UTC): $(date -u +%FT%TZ)"
  echo "commit do checkout: $(git -C "$HML_REPO" rev-parse HEAD)"
  echo "versão das imagens: $HML_VERSION"
  echo "migrations registradas: $(grep -c '^migration:' "$dir/state-keys.txt")"
  echo "tabelas na impressão digital: $(wc -l < "$dir/fingerprint.before")"
  echo "imagens koinon-hml:"; "${DOCKER[@]}" image ls --format '  {{.Repository}}:{{.Tag}}' | grep '^  koinon-hml/' || true
  echo "volumes do projeto:"; "${DOCKER[@]}" volume ls --filter "label=com.docker.compose.project=$HML_PROJECT" --format '  {{.Name}}'
  echo "sha256:"; (cd "$dir" && sha256sum db.dump settings.sql fingerprint.sql fingerprint.before state-keys.txt operator-state.tar | sed 's/^/  /')
} > "$dir/manifest.txt"
chmod 600 "$dir/manifest.txt"
ok "backup $label criado em $dir ($(du -sh "$dir" | cut -f1))"
log "Próximo passo: $HML_DIR/restore-check.sh $label"
