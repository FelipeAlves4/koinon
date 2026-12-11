#!/usr/bin/env bash
# REVERSÃO da homologação ao estado de um backup (koinon-hml). Não apaga nada: restaura o dump num banco novo, troca os nomes
# (o banco atual vira postgres_before_restore_<rótulo>, preservado para análise) e religa os serviços. Exige confirmação digitada.
# Depois: git checkout do commit anterior e up.sh --no-build (as imagens antigas continuam no Docker).
# Uso: restore.sh <rótulo>
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
guard_identity
set_version
label="${1:?uso: restore.sh <rótulo>}"
[[ "$label" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || die "rótulo inválido."
dir="$HML_ROOT/backups/$label"
[ -f "$dir/db.dump" ] || die "backup $label não encontrado."
# </dev/null: o "docker compose exec" herda a entrada padrão e consumiria a confirmação digitada/enviada por pipe.
"$HML_DIR/restore-check.sh" "$label" </dev/null
printf '%sIsto troca o banco da homologação pelo backup %s. O banco atual é guardado, não apagado.%s\nDigite %s para continuar: ' "$c_ylw" "$label" "$c_off" "$HML_PROJECT"
read -r answer
[ "$answer" = "$HML_PROJECT" ] || die "confirmação não confere; nada foi alterado."
admin() { dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d template1 -v ON_ERROR_STOP=1 "$@" </dev/null; }
# Troca de banco, encerramento de sessões de superusuário e restauração fiel de donos/ACLs exigem superusuário (o papel postgres do Supabase não é).
[ "$(admin -qAt -c "select rolsuper from pg_roles where rolname = current_user")" = t ] || die "não consegui acessar o banco como superusuário (supabase_admin); nada foi alterado."
new="postgres_restored_$$"; old="postgres_before_restore_$(printf '%s' "$label" | tr -c 'A-Za-z0-9_' '_')"
admin -qAt -c "select 1 from pg_database where datname = '$old'" | grep -q 1 && die "já existe o banco $old; renomeie ou remova-o manualmente antes."
log "== parando os serviços que usam o banco (o banco continua no ar)"
dc stop api web rest edge auth >/dev/null
owner="$(admin -qAt -c "select pg_get_userbyid(datdba) from pg_database where datname = 'postgres'")"
[[ "$owner" =~ ^[a-z_][a-z0-9_]*$ ]] || die "dono do banco atual não reconhecido; nada foi alterado."
admin -q -c "create database $new owner $owner"   # mesmo dono do banco atual: o up.sh e os serviços continuam acessando como antes
log "== restaurando em $new"
errors="$(dc exec -T db pg_restore -h 127.0.0.1 -U supabase_admin -d "$new" < "$dir/db.dump" 2>&1 | grep -c 'error:' || true)"
log "erros reportados pelo pg_restore: $errors"
dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d "$new" -qAt -f - < "$HML_DIR/fingerprint.sql" | diff -q "$dir/fingerprint.before" - >/dev/null \
  || { admin -q -c "drop database $new"; dc start auth rest edge api web >/dev/null; die "o banco restaurado não confere com o backup; nada foi trocado e os serviços foram religados."; }
log "== trocando os bancos"
admin -q -c "alter database postgres allow_connections false"
for _ in 1 2 3 4 5; do
  admin -qAt -c "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('postgres', '$new') and pid <> pg_backend_pid()" >/dev/null
  if admin -q -c "alter database postgres rename to $old" 2>/dev/null; then renamed=1; break; fi
  sleep 2
done
[ "${renamed:-0}" = 1 ] || { admin -q -c "alter database postgres allow_connections true"; dc start auth rest edge api web >/dev/null; die "não consegui renomear o banco (conexões abertas); nada foi trocado."; }
admin -q -c "alter database $new rename to postgres"
admin -q -c "alter database postgres allow_connections true"
admin -q -c "alter database $old allow_connections true"
dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q -f - < "$dir/settings.sql"
log "== religando os serviços"
dc up -d --wait --wait-timeout 240 auth rest edge api web
ok "homologação restaurada para o backup $label. Banco anterior preservado como $old."
log "Agora volte o checkout ao commit anterior (git checkout --detach <commit>) e rode up.sh --no-build."
