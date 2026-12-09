#!/usr/bin/env bash
# Parallel public submissions. Commits synthetic rows, so it only accepts a
# disposable loopback stack (run before the rollout rehearsal, which resets it).
set -euo pipefail
: "${DB_URL:?Set DB_URL of the disposable local stack}"
: "${MANAGER_A_ID:?Set MANAGER_A_ID}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database." >&2; exit 1; }

org=c7000000-0000-4000-8000-0000000000aa
congregation=c7000000-0000-4000-8000-000000000001
slug=ConcurrencySynthetic00
sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }
expect() { [[ "$2" == "$3" ]] || { echo "FAIL: $1 (got $2, expected $3)" >&2; exit 1; }; echo "ok: $1"; }

sql <<SQL
insert into public.organizations(id, name) values ('$org', 'Synthetic signup race');
insert into public.congregations(id, organization_id, name) values ('$congregation', '$org', 'Sintética');
insert into public.signup_links(organization_id, slug, draft, published, published_version, active, created_by, updated_by)
select '$org', '$slug', config, config, 1, true, '$MANAGER_A_ID', '$MANAGER_A_ID' from (select
  '{"title":"Corrida","icon":"👋","color":"verde","congregationId":"$congregation","origin":"culto",
    "defaultMode":"quick","allowModeSwitch":false,"fields":{},"journeyMode":"none","journeys":[]}'::jsonb as config) c;
SQL

sql -c "grant koinon_forms_gateway to current_user"
trap 'sql -c "revoke koinon_forms_gateway from current_user"' EXIT

submit() {
  sql <<SQL
begin;
set local role koinon_forms_gateway;
select koinon_forms.submit('$slug', 1, '$1', 'quick', '{"name":"Corrida Sintética","whatsapp":"+5511911111111"}');
select pg_sleep(1);
reset role;
commit;
SQL
}
race() {
  submit "$1" > /dev/null & first=$!
  submit "$2" > /dev/null & second=$!
  wait "$first"
  wait "$second"
}
count() { sql -c "select count(*) from public.$1 where organization_id = '$org'"; }

race c7000000-0000-4000-8000-0000000000b1 c7000000-0000-4000-8000-0000000000b1
expect "one submission for a duplicated request" "$(count signup_submissions)" 1
race c7000000-0000-4000-8000-0000000000b2 c7000000-0000-4000-8000-0000000000b3
expect "one person after parallel submissions" "$(count people)" 1
expect "three submissions recorded" "$(count signup_submissions)" 3
echo "Signup concurrency passed."
