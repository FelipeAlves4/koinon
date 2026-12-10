#!/usr/bin/env bash
# Parallel publication and entry. Commits synthetic rows, so it only accepts a
# disposable loopback stack (run before the rollout rehearsal, which resets it).
set -euo pipefail
: "${DB_URL:?Set DB_URL of the disposable local stack}"
: "${MANAGER_A_ID:?Set MANAGER_A_ID}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database." >&2; exit 1; }

org=c6000000-0000-4000-8000-0000000000aa
person=c6000000-0000-4000-8000-000000000001
person2=c6000000-0000-4000-8000-000000000002
request_id=c6000000-0000-4000-8000-000000000003
claims="{\"sub\":\"$MANAGER_A_ID\",\"role\":\"authenticated\",\"iss\":\"http://127.0.0.1:54321/auth/v1\",\"aud\":\"authenticated\"}"
sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }

# Runs one statement as the manager and holds the transaction open briefly.
as_manager() {
  sql <<SQL
begin;
select set_config('request.jwt.claims', '$claims', true);
set local role authenticated;
$1;
select pg_sleep(1);
commit;
SQL
}
race() {
  as_manager "$1" > /dev/null & first=$!
  as_manager "$1" > /dev/null & second=$!
  wait "$first"
  wait "$second"
}
expect() { [[ "$2" == "$3" ]] || { echo "FAIL: $1 (got $2, expected $3)" >&2; exit 1; }; echo "ok: $1"; }

sql <<SQL
insert into public.organizations(id, name) values ('$org', 'Synthetic concurrency');
insert into public.organization_memberships(organization_id, user_id, role) values ('$org', '$MANAGER_A_ID', 'gestor');
insert into public.congregations(id, organization_id, name) values ('$person', '$org', 'Sintética');
insert into public.people(id, organization_id, congregation_id, name, status)
values ('$person', '$org', '$person', 'Pessoa sintética', 'visitante');
insert into public.people(id, organization_id, congregation_id, name, status)
values ('$person2', '$org', '$person', 'Pessoa sintética dois', 'visitante');
SQL
as_manager "select public.save_care_journey_definition('$org', null, 'Corrida', '',
  '[{\"id\":\"$person\",\"title\":\"Contato\",\"createTask\":true}]'::jsonb)" > /dev/null
definition="$(sql -c "select id from public.care_journey_definitions where organization_id = '$org'")"

race "select public.publish_care_journey('$org', '$definition', 1)"
expect "one version after parallel publication" \
  "$(sql -c "select count(*) from public.care_journey_versions where organization_id = '$org'")" 1
version="$(sql -c "select id from public.care_journey_versions where organization_id = '$org'")"

race "select public.enroll_care_journey('$org', '$person', '$version')"
expect "one journey after parallel entry" \
  "$(sql -c "select count(*) from public.journeys where organization_id = '$org'")" 1
expect "one task after parallel entry" \
  "$(sql -c "select count(*) from public.care_tasks where organization_id = '$org'")" 1
first_result="$(mktemp)"
second_result="$(mktemp)"
trap 'rm -f "$first_result" "$second_result"' EXIT
as_manager "select public.enroll_care_journey_result('$org', '$person2', '$version', '$request_id')" > "$first_result" & first=$!
as_manager "select public.enroll_care_journey_result('$org', '$person2', '$version', '$request_id')" > "$second_result" & second=$!
wait "$first"
wait "$second"
expect "one created outcome for parallel request" \
  "$(grep -h -c '"outcome": "created"' "$first_result" "$second_result" | awk '{s+=$1} END{print s+0}')" 1
expect "one retry outcome for parallel request" \
  "$(grep -h -c '"outcome": "idempotent_retry"' "$first_result" "$second_result" | awk '{s+=$1} END{print s+0}')" 1
expect "one journey for parallel request" \
  "$(sql -c "select count(*) from public.journeys where organization_id = '$org' and person_id = '$person2'")" 1
expect "one task for parallel request" \
  "$(sql -c "select count(*) from public.care_tasks where organization_id = '$org' and person_id = '$person2'")" 1
echo "Journey concurrency passed."
