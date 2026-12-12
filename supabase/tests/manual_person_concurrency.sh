#!/usr/bin/env bash
# Synthetic concurrent manual registrations; commits only on a disposable loopback DB.
set -euo pipefail
: "${DB_URL:?Set DB_URL of the disposable local stack}"
: "${MANAGER_A_ID:?Set MANAGER_A_ID}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database." >&2; exit 1; }

org=d2000000-0000-4000-8000-0000000000aa
congregation=d2000000-0000-4000-8000-000000000001
claims="{\"sub\":\"$MANAGER_A_ID\",\"role\":\"authenticated\",\"iss\":\"http://127.0.0.1:54321/auth/v1\",\"aud\":\"authenticated\"}"
sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }
expect() { [[ "$2" == "$3" ]] || { echo "FAIL: $1 (got $2, expected $3)" >&2; exit 1; }; echo "ok: $1"; }

sql <<SQL
insert into public.organizations(id, name) values ('$org', 'Synthetic manual registration race');
insert into public.organization_memberships(organization_id, user_id, role)
values ('$org', '$MANAGER_A_ID', 'gestor');
insert into public.congregations(id, organization_id, name)
values ('$congregation', '$org', 'Sintética');
SQL

register() {
  sql <<SQL
begin;
set local request.jwt.claims = '$claims';
set local role authenticated;
select public.save_person_checked(null, '$org', '$1', 'visitante', '$congregation',
  '+5511977777777', 'RACE@example.invalid', false);
select pg_sleep(1);
commit;
SQL
}

first="$(mktemp)"
second="$(mktemp)"
trap 'rm -f "$first" "$second"' EXIT
register 'Corrida Um' > "$first" & first_pid=$!
register 'Corrida Dois' > "$second" & second_pid=$!
wait "$first_pid"
wait "$second_pid"
expect 'one saved result' "$(grep -h -c '"kind": "saved"' "$first" "$second" | awk '{s+=$1} END{print s+0}')" 1
expect 'one duplicate result' "$(grep -h -c '"kind": "duplicate"' "$first" "$second" | awk '{s+=$1} END{print s+0}')" 1
expect 'one persisted person' "$(sql -c "select count(*) from public.people where organization_id = '$org'")" 1
echo 'Manual person concurrency passed.'
