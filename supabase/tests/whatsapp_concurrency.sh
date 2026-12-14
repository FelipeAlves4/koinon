#!/usr/bin/env bash
# Parallel workers over one queue. Commits synthetic rows, so it only accepts a
# disposable loopback stack (run before the rollout rehearsal, which resets it).
set -euo pipefail
: "${DB_URL:?Set DB_URL of the disposable local stack}"
: "${MANAGER_A_ID:?Set MANAGER_A_ID}"
[[ "$DB_URL" =~ @(127\.0\.0\.1|localhost): ]] || { echo "Refusing a non-local database." >&2; exit 1; }

org=c8000000-0000-4000-8000-0000000000aa
congregation=c8000000-0000-4000-8000-000000000001
campaign=c8000000-0000-4000-8000-0000000000c1
number=300000000000001
sql() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }
expect() { [[ "$2" == "$3" ]] || { echo "FAIL: $1 (got $2, expected $3)" >&2; exit 1; }; echo "ok: $1"; }

sql <<SQL
insert into public.organizations(id, name) values ('$org', 'Synthetic send race');
insert into public.congregations(id, organization_id, name) values ('$congregation', '$org', 'Sintética');
insert into public.people(id, organization_id, congregation_id, name, status, phone)
select ('c8000000-0000-4000-8000-00000000010' || n)::uuid, '$org', '$congregation',
  'Corrida ' || n, 'membro', '+551198000000' || n from generate_series(1, 4) n;
insert into public.communication_preferences(organization_id, person_id, channel, purpose, allowed, recorded_at)
select '$org', id, 'whatsapp', 'comunicados', true, now() from public.people where organization_id = '$org';
insert into public.whatsapp_connections(organization_id, waba_id, phone_number_id, state, mocked, per_minute_limit)
values ('$org', '400000000000001', '$number', 'conectado', true, 3);
insert into koinon_whatsapp.credentials(organization_id, token_ciphertext) values ('$org', repeat('a', 64));
insert into public.whatsapp_campaigns(id, organization_id, name, kind, purpose, phone_number_id, body,
  request_key, eligible, created_by)
values ('$campaign', '$org', 'Corrida', 'template', 'comunicados', '$number', 'Olá', gen_random_uuid(), 4,
  '$MANAGER_A_ID');
insert into public.whatsapp_templates(id, organization_id, name, language, category, purpose, body)
values ('c8000000-0000-4000-8000-0000000000d1', '$org', 'corrida', 'pt_BR', 'utility', 'comunicados', 'Olá');
update public.whatsapp_campaigns set template_id = 'c8000000-0000-4000-8000-0000000000d1' where id = '$campaign';
insert into public.communication_outbox(organization_id, campaign_id, person_id, purpose, provider,
  rendered_body, template_parameters, recipient_phone, scheduled_at, status, idempotency_key)
select '$org', '$campaign', id, 'comunicados', 'whatsapp_cloud', 'Olá', '[]', phone, now(), 'pendente',
  encode(extensions.digest(id::text, 'sha256'), 'hex') from public.people where organization_id = '$org';
SQL

sql -c "grant koinon_whatsapp_gateway to current_user"
trap 'sql -c "revoke koinon_whatsapp_gateway from current_user"' EXIT

claim() {
  sql <<SQL
begin;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.claim_send(true) ->> 'id';
select pg_sleep(1);
reset role;
commit;
SQL
}
claimed() { sql -c "select count(*) from public.communication_delivery_attempts where organization_id = '$org' and outcome = 'claimed'"; }

for _ in 1 2 3; do
  claim > /dev/null & first=$!
  claim > /dev/null & second=$!
  wait "$first"
  wait "$second"
done
expect "per-minute limit holds across parallel workers" "$(claimed)" 3
expect "no recipient claimed twice" "$(sql -c "select count(*) from public.communication_outbox where organization_id = '$org' and attempts > 1")" 0
expect "one stays queued" "$(sql -c "select count(*) from public.communication_outbox where organization_id = '$org' and status = 'pendente'")" 1

# Evolution's campaign cap is per organization, not per channel. Split six queued rows across
# two channels so the previous org+channel-only lock would allow both channels to exceed five.
evo_channel_a="$(sql -c "select koinon_whatsapp.channel_register('$org', 'evolution', 'ci-evo-race-a')")"
evo_channel_b="$(sql -c "select koinon_whatsapp.channel_register('$org', 'evolution', 'ci-evo-race-b')")"
sql -v channel_a="$evo_channel_a" -v channel_b="$evo_channel_b" -v manager="$MANAGER_A_ID" <<'SQL'
insert into public.people(id, organization_id, congregation_id, name, status, phone)
values
  ('c8000000-0000-4000-8000-000000000105', 'c8000000-0000-4000-8000-0000000000aa', 'c8000000-0000-4000-8000-000000000001', 'Corrida Evolution 5', 'membro', '+5511980000005'),
  ('c8000000-0000-4000-8000-000000000106', 'c8000000-0000-4000-8000-0000000000aa', 'c8000000-0000-4000-8000-000000000001', 'Corrida Evolution 6', 'membro', '+5511980000006');
insert into public.communication_preferences(organization_id, person_id, channel, purpose, allowed, recorded_at)
select '$org', id, 'whatsapp', 'eventos', true, now() from public.people
where organization_id = '$org' and id >= 'c8000000-0000-4000-8000-000000000101';
select koinon_whatsapp.channel_set_state(:'channel_a'::uuid, 'c8000000-0000-4000-8000-0000000000aa', 'connected', null);
select koinon_whatsapp.channel_set_state(:'channel_b'::uuid, 'c8000000-0000-4000-8000-0000000000aa', 'connected', null);
select koinon_whatsapp.channel_set_phone(:'channel_a'::uuid, 'c8000000-0000-4000-8000-0000000000aa', '5511980000001');
select koinon_whatsapp.channel_set_phone(:'channel_b'::uuid, 'c8000000-0000-4000-8000-0000000000aa', '5511980000002');
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('c8000000-0000-4000-8000-0000000000aa', true, 'CI', 'Campaign concurrency proof', now()+interval '1 day');
insert into public.whatsapp_campaigns
  (id, organization_id, name, kind, purpose, phone_number_id, body, request_key,
   eligible, created_by, channel_id)
values
  ('c8000000-0000-4000-8000-0000000000c2', 'c8000000-0000-4000-8000-0000000000aa',
   'Evolution A', 'livre', 'eventos', '5511980000001', 'Olá A', gen_random_uuid(), 3,
   :'manager'::uuid, :'channel_a'::uuid),
  ('c8000000-0000-4000-8000-0000000000c3', 'c8000000-0000-4000-8000-0000000000aa',
   'Evolution B', 'livre', 'eventos', '5511980000002', 'Olá B', gen_random_uuid(), 3,
   :'manager'::uuid, :'channel_b'::uuid);
insert into public.communication_outbox
  (organization_id, campaign_id, person_id, purpose, provider, rendered_body,
   recipient_phone, scheduled_at, status, idempotency_key)
select '$org', case when row_number() over(order by p.id) <= 3
    then 'c8000000-0000-4000-8000-0000000000c2'::uuid
    else 'c8000000-0000-4000-8000-0000000000c3'::uuid end,
  p.id, 'eventos', 'evolution', 'Olá', p.phone, now(), 'pendente',
  encode(extensions.digest('evolution-race:' || p.id::text, 'sha256'), 'hex')
from public.people p where p.organization_id = '$org'
order by p.id limit 6;
SQL
evo_claim() {
  sql <<'SQL'
begin;
set local role koinon_whatsapp_gateway;
select koinon_whatsapp.evolution_campaign_claim_serialized();
select pg_sleep(1);
reset role;
commit;
SQL
}
for _ in 1 2 3 4 5 6; do evo_claim >/dev/null & done
wait
evo_claimed="$(sql -c "select count(*) from public.communication_delivery_attempts a join public.communication_outbox o on o.id=a.outbox_id where o.organization_id='$org' and o.provider='evolution' and a.outcome='claimed'")"
expect "Evolution 5/min cap holds across parallel workers on two channels" "$evo_claimed" 5
expect "sixth Evolution row remains queued under organization cap" \
  "$(sql -c "select count(*) from public.communication_outbox where organization_id='$org' and provider='evolution' and status='pendente'")" 1
sql -c "update public.communication_outbox set status = 'cancelada' where organization_id = '$org' and provider = 'evolution' and status in ('pendente', 'processando')"
# Leaves no queued work behind for the checks that follow.
sql -c "update public.communication_outbox set status = 'cancelada' where organization_id = '$org' and status in ('pendente', 'processando')"
echo "WhatsApp concurrency passed."
