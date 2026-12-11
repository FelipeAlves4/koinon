#!/usr/bin/env bash
# Backup lógico do banco de produção (pg_dump -Fc) com checksum e retenção. NÃO foi executado pelo Claude.
# Uso:   KOINON_DB_URL_FILE=/etc/koinon/db.url KOINON_BACKUP_DIR=/srv/backups/salmo23 ./deploy/production/backup-db.sh
#   restore-check:  ./deploy/production/backup-db.sh --verify <arquivo.dump>   (restaura num Postgres descartável e conta linhas)
# A URL do banco fica num arquivo chmod 600 (nunca em argumento nem em log).
set -euo pipefail
umask 077
die() { echo "ERRO: $*" >&2; exit 1; }

if [ "${1:-}" = "--verify" ]; then
  f="${2:?informe o arquivo .dump}"; [ -f "$f" ] || die "arquivo não encontrado"
  sha256sum -c "$f.sha256" >/dev/null || die "checksum não confere"
  name="koinon-restore-check-$$"; pw="$(head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
  docker run -d --rm --name "$name" -e POSTGRES_PASSWORD="$pw" postgres:17 >/dev/null
  for _ in $(seq 1 30); do docker exec "$name" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
  docker exec -i "$name" pg_restore --no-owner --no-privileges -U postgres -d postgres < "$f" 2>/dev/null || true  # roles do Supabase podem faltar: avisos esperados
  for t in organizations organization_memberships; do
    n="$(docker exec "$name" psql -U postgres -d postgres -Atc "select count(*) from public.$t" 2>/dev/null || echo FALHOU)"
    echo "$t: $n"; [ "$n" != "FALHOU" ] || die "tabela $t ausente após restaurar"
  done
  echo "restore-check OK (compare as contagens com o banco de origem)"; exit 0
fi

: "${KOINON_DB_URL_FILE:?defina KOINON_DB_URL_FILE (arquivo chmod 600 com a URL do banco)}"
: "${KOINON_BACKUP_DIR:?defina KOINON_BACKUP_DIR}"
KEEP="${KOINON_BACKUP_KEEP:-14}"
[ -r "$KOINON_DB_URL_FILE" ] || die "não consigo ler KOINON_DB_URL_FILE"
[ "$(stat -c %a "$KOINON_DB_URL_FILE")" = "600" ] || die "KOINON_DB_URL_FILE precisa ser chmod 600"
mkdir -p "$KOINON_BACKUP_DIR"; chmod 700 "$KOINON_BACKUP_DIR"
out="$KOINON_BACKUP_DIR/salmo23-$(date -u +%Y%m%dT%H%M%SZ).dump"
export PGDATABASE; PGDATABASE="$(cat "$KOINON_DB_URL_FILE")"
schemas=(--schema=public); for s in auth koinon_whatsapp; do  # só os que existem (koinon_whatsapp nasce com a migration da Central)
  [ "$(psql -Atc "select count(*) from pg_namespace where nspname='$s'")" = "1" ] && schemas+=(--schema="$s"); done
pg_dump -Fc --no-owner "${schemas[@]}" -f "$out" || { rm -f "$out"; die "pg_dump falhou"; }
unset PGDATABASE
( cd "$KOINON_BACKUP_DIR" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256" )
ls -1t "$KOINON_BACKUP_DIR"/salmo23-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old" "$old.sha256"; done
echo "backup gravado: $out ($(du -h "$out" | cut -f1)). Copie para FORA da VPS e rode --verify periodicamente."
