#!/usr/bin/env bash
# Parallel publish against disposable local CI database only.
set -euo pipefail
: "${DB_URL:?Disposable DB_URL required}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database" >&2; exit 1; }
sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }
manager="$(sql -c "select id from auth.users where email='manager-alpha@koinon.invalid'")"
[[ -n "$manager" ]] || { echo "Synthetic manager missing" >&2; exit 1; }
org=11111111-1111-4111-8111-111111111111
id="$(sql -c "insert into public.community_announcements(organization_id,title,body,audience,created_by,updated_by) values('$org','Corrida sintética ME03','Publicação concorrente segura.','all','$manager','$manager') returning id")"
publish() {
 sql <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub','$manager','role','authenticated',
 'iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true);
select public.publish_community_announcement('$org','$id');
select pg_sleep(1);
commit;
SQL
}
publish > /dev/null & first=$!
publish > /dev/null & second=$!
wait "$first"
wait "$second"
[[ "$(sql -c "select count(*) from public.community_notification_events where announcement_id='$id'")" == "1" ]]
[[ "$(sql -c "select count(*) from public.community_announcement_audit where announcement_id='$id' and action='published'")" == "1" ]]
echo "Announcement publication concurrency passed."
