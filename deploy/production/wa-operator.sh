#!/usr/bin/env bash
# Operação assistida do canal WhatsApp oficial POR IGREJA, em produção. NÃO foi executado nem testado contra banco real pelo Claude:
# é a adaptação de deploy/homologation/wa-meta.sh (operator), que é a versão provada. Mesmo desenho de segurança:
#  - o papel koinon_wa_operator (só EXECUTE nas funções operator_*, sem superusuário, sem bypass de RLS, ≤ 2 conexões) fica SEM login;
#  - ganha uma senha aleatória só durante o comando e volta a nologin ao final (ou em falha);
#  - a senha nunca vai em argumento, arquivo do host ou log: passa por stdin para um arquivo 0600 no tmpfs do contêiner api, lido e apagado.
# Uso:  KOINON_ADMIN_DB_URL_FILE=/etc/koinon/admin-db.url KOINON_OPERATOR_DSN_BASE='db.exemplo:5432/postgres?sslmode=require' \
#         ./deploy/production/wa-operator.sh <connect|template|pause-all|resume-all> [opções do flask whatsapp]
#   ex.: ./deploy/production/wa-operator.sh connect --organization <uuid> --waba <id> --phone-number-id <id>   (o token da Meta é pedido escondido)
set -euo pipefail
die() { echo "ERRO: $*" >&2; exit 1; }
sub="${1:-}"; case "$sub" in connect|template|pause-all|resume-all) ;; *) die "uso: wa-operator.sh <connect|template|pause-all|resume-all> [opções]" ;; esac
: "${KOINON_ADMIN_DB_URL_FILE:?defina KOINON_ADMIN_DB_URL_FILE (arquivo chmod 600 com a URL administrativa)}"
: "${KOINON_OPERATOR_DSN_BASE:?defina KOINON_OPERATOR_DSN_BASE (host:porta/banco?sslmode=require, sem usuário e senha)}"
[ "$(stat -c %a "$KOINON_ADMIN_DB_URL_FILE")" = "600" ] || die "KOINON_ADMIN_DB_URL_FILE precisa ser chmod 600"
COMPOSE=(docker compose -f docker-compose.production.yml)
psql_adm() { PGDATABASE="$(cat "$KOINON_ADMIN_DB_URL_FILE")" psql -v ON_ERROR_STOP=1 -qAt "$@"; }

[ "$(psql_adm -c "select to_regprocedure('koinon_whatsapp.operator_pause_all(boolean)') is not null")" = "t" ] || die "a migration da Central WhatsApp não está aplicada."
provider="$("${COMPOSE[@]}" exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER 2>/dev/null || true)"
[ "$provider" = "cloud" ] || die "a api não está com o provedor Cloud (KOINON_WHATSAPP_CONNECTIONS_PROVIDER=$provider)."

psql_adm >/dev/null <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'koinon_wa_operator') then
    create role koinon_wa_operator nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
  end if;
  alter role koinon_wa_operator nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
  grant koinon_whatsapp_operator to koinon_wa_operator;
end $$;
SQL

lock_operator() { psql_adm -c "alter role koinon_wa_operator nologin password null" >/dev/null 2>&1 || true; "${COMPOSE[@]}" exec -T api rm -f /tmp/.wa-operator-dsn >/dev/null 2>&1 || true; }
trap lock_operator EXIT
pw="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
printf "alter role koinon_wa_operator login password '%s';\n" "$pw" | psql_adm >/dev/null
printf '%s\n' "postgresql://koinon_wa_operator:${pw}@${KOINON_OPERATOR_DSN_BASE}" | "${COMPOSE[@]}" exec -T api sh -c 'umask 077; cat > /tmp/.wa-operator-dsn' || die "não consegui entregar a credencial efêmera à api."
unset pw
tty_flag=(); [ -t 0 ] || tty_flag=(-T)
"${COMPOSE[@]}" exec "${tty_flag[@]}" api sh -c 'IFS= read -r KOINON_WHATSAPP_OPERATOR_DATABASE_URL < /tmp/.wa-operator-dsn || exit 1; rm -f /tmp/.wa-operator-dsn; export KOINON_WHATSAPP_OPERATOR_DATABASE_URL; exec flask --app app:create_app whatsapp "$@"' _ "$@"
lock_operator; trap - EXIT
[ "$(psql_adm -c "select rolcanlogin from pg_roles where rolname='koinon_wa_operator'")" = "f" ] && echo "credencial do operador revogada (papel sem login)" || die "o papel do operador continua com login: revogue-o à mão (alter role koinon_wa_operator nologin password null)."
