#!/usr/bin/env bash
# AUTH-01C rollout/rollback rehearsal. DESTRUCTIVE: resets the database, so it
# only accepts a disposable loopback stack. Synthetic rows only.
set -euo pipefail
: "${DB_URL:?Set DB_URL of the disposable local stack}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database." >&2; exit 1; }

user=c1000000-0000-4000-8000-000000000001
org=c1000000-0000-4000-8000-0000000000aa
issuer=http://127.0.0.1:54321/auth/v1
firebase=https://securetoken.google.com/koinon-rollout

sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }

# Rows visible to a signed-in caller, as the Data API would see them.
visible() {
  sql <<SQL | tail -n1
begin;
select set_config('request.jwt.claims', '$1', true);
set local role authenticated;
select count(*) from public.organization_memberships;
rollback;
SQL
}
expect() { [[ "$2" == "$3" ]] || { echo "FAIL: $1 (got $2, expected $3)" >&2; exit 1; }; echo "ok: $1"; }

supabase_claims="{\"sub\":\"$user\",\"role\":\"authenticated\",\"iss\":\"$issuer\",\"aud\":\"authenticated\"}"
firebase_claims() {
  printf '{"sub":"rollout","role":"authenticated","iss":"%s","aud":"koinon-rollout","auth_time":%s}' "$firebase" "$(date +%s)"
}

echo "1. database before the identity migrations, with an existing account"
supabase db reset --local --no-seed --version 20261205160000 > /dev/null 2>&1
sql <<SQL
insert into auth.users(id, instance_id, aud, role, email)
values ('$user', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rollout@example.invalid');
insert into public.organizations(id, name) values ('$org', 'Synthetic rollout');
insert into public.organization_memberships(organization_id, user_id, role) values ('$org', '$user', 'gestor');
SQL
expect "access before migrating" "$(visible "$supabase_claims")" 1

echo "2. migrating without the Supabase issuer stops before RLS changes"
if supabase migration up --local > /tmp/rollout-up.log 2>&1; then echo "FAIL: guard did not stop" >&2; exit 1; fi
grep -q "AUTH-01C: configure the Supabase issuer" /tmp/rollout-up.log || { cat /tmp/rollout-up.log >&2; exit 1; }
expect "access while stopped at the guard" "$(visible "$supabase_claims")" 1

echo "3. configure the issuer and finish"
sql -c "insert into koinon_private.identity_issuers(provider, issuer, audience, enabled) values ('supabase', '$issuer', 'authenticated', true)"
supabase migration up --local > /dev/null 2>&1
expect "Supabase login after migrating" "$(visible "$supabase_claims")" 1

echo "4. controlled Firebase activation for one linked account"
sql <<SQL
insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
values ('firebase', '$firebase', 'koinon-rollout', true);
insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
values ('firebase', '$firebase', 'rollout', '$user', now());
SQL
expect "Firebase access while enabled" "$(visible "$(firebase_claims)")" 1

echo "5. Firebase deactivation (database rollback lever; the schema stays)"
sql -c "update koinon_private.identity_issuers set enabled = false where provider = 'firebase'"
expect "Firebase access after disabling" "$(visible "$(firebase_claims)")" 0
expect "Supabase login unaffected" "$(visible "$supabase_claims")" 1

echo "6. previous application version: still queries by the Supabase user id"
expect "membership keyed by auth.users id" \
  "$(sql -c "select count(*) from public.organization_memberships where user_id = '$user'")" 1
echo "Rollout rehearsal passed."
