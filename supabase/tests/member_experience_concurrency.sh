#!/usr/bin/env bash
# Parallel approval against the disposable CI database only.
set -euo pipefail
: "${DB_URL:?Disposable DB_URL required}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database" >&2; exit 1; }
sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }
manager="$(sql -c "select id from auth.users where email='manager-alpha@koinon.invalid'")"
member="$(sql -c "select id from auth.users where email='member-beta@koinon.invalid'")"
[[ -n "$manager" && -n "$member" ]] || { echo "Synthetic users missing" >&2; exit 1; }
org=11111111-1111-4111-8111-111111111111
person=c8000000-0000-4000-8000-000000000001
slug=RaceME01token123456789
sql <<SQL
insert into public.people(id,organization_id,congregation_id,name,status)
 values('$person','$org','31111111-1111-4111-8111-111111111111','Corrida ME01','membro');
insert into public.member_invites(organization_id,slug,expires_at,created_by)
 values('$org','$slug',now()+interval '1 day','$manager');
insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name)
 select '$org','$member',id,'Corrida ME01' from public.member_invites where slug='$slug';
SQL
request="$(sql -c "select id from public.member_access_requests where organization_id='$org' and identity_id='$member'")"
approve() {
  sql <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub','$manager','role','authenticated',
 'iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true);
select public.review_member_access('$request','approved','in_person','$person',null);
select pg_sleep(1);
commit;
SQL
}
approve > /dev/null & first=$!
approve > /dev/null & second=$!
wait "$first"
wait "$second"
[[ "$(sql -c "select count(*) from public.member_access where organization_id='$org' and identity_id='$member'")" == "1" ]]
[[ "$(sql -c "select count(*) from public.member_access_audit where organization_id='$org' and request_id='$request' and action='approved'")" == "1" ]]
echo "Member approval concurrency passed."
