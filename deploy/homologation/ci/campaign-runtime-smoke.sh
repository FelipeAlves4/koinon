#!/usr/bin/env bash
# End-to-end Celery proof: real beat tick -> isolated RabbitMQ -> worker -> fake Evolution -> DB history.
set -Eeuo pipefail
: "${GITHUB_ACTIONS:?CI only}"
: "${MANAGER_A_ID:?synthetic manager required}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TMP="${RUNNER_TEMP:-/tmp}"
source <(supabase status -o env)
password="$(openssl rand -hex 24)"
psql -v ON_ERROR_STOP=1 "$DB_URL" -v password="$password" <<'SQL'
create role koinon_center_async_ci login nosuperuser nobypassrls password :'password';
grant koinon_whatsapp_gateway to koinon_center_async_ci;
SQL
export KOINON_ENV=test KOINON_CORS_ALLOWED_ORIGINS=http://localhost:3000
export KOINON_WHATSAPP_CONNECTIONS_ENABLED=true KOINON_WHATSAPP_CONNECTIONS_PROVIDER=mock
export KOINON_WHATSAPP_MOCK_ENABLED=false KOINON_WHATSAPP_SIMULATION_ENABLED=false
export WHATSAPP_OUTBOUND_ENABLED=true KOINON_EVOLUTION_ENABLED=true
export KOINON_EVOLUTION_COMMERCIAL_ENABLED=true KOINON_EVOLUTION_CAMPAIGNS_ENABLED=true
export KOINON_WHATSAPP_DATABASE_URL="$(printf '%s' "$DB_URL" | sed -E "s#//[^@]+@#//koinon_center_async_ci:${password}@#")"
export KOINON_WHATSAPP_IDEMPOTENCY_SECRET="$(openssl rand -hex 32)"
export KOINON_EVOLUTION_BASE_URL=http://127.0.0.1:8080
export KOINON_EVOLUTION_ORIGIN=http://127.0.0.1:18080
export KOINON_EVOLUTION_API_KEY="$(openssl rand -hex 24)"
export STUB_ORIGIN="$KOINON_EVOLUTION_ORIGIN" STUB_KEY="$KOINON_EVOLUTION_API_KEY"
export STUB_ASYNC_MARKER=SALMO23-ASYNC-CI-PROOF
export STUB_WEEKLY_MARKER=SALMO23-WEEKLY-CI-PROOF
export KOINON_EVOLUTION_WEBHOOK_SECRET="$(openssl rand -hex 32)"
export KOINON_EVOLUTION_WEBHOOK_URL=http://127.0.0.1:8000/api/v1/communication/whatsapp/evolution/webhook
export CELERY_BROKER_URL=amqp://salmo23_ci:async_ci_only@127.0.0.1:5672/campaigns
export CELERY_RESULT_BACKEND=redis://127.0.0.1:6379/1
export REDIS_URL=redis://127.0.0.1:6379/0
export PYTHONPATH="$ROOT/backend${PYTHONPATH:+:$PYTHONPATH}"

psql -v ON_ERROR_STOP=1 "$DB_URL" -v manager_a="$MANAGER_A_ID" \
  -f "$ROOT/supabase/tests/evolution_campaign_async_seed.sql" > "$TMP/evolution-campaign-seed.log"
campaign_id="$(tail -n 1 "$TMP/evolution-campaign-seed.log" | tr -d '\r')"
[[ "$campaign_id" =~ ^[0-9a-f-]{36}$ ]] || { cat "$TMP/evolution-campaign-seed.log"; echo "campaign id missing" >&2; exit 1; }

node "$ROOT/deploy/homologation/ci/evolution-stub.mjs" > "$TMP/evolution-campaign-provider.log" 2>&1 & stub_pid=$!
celery -A app.celery_app.celery beat --loglevel=INFO --schedule="$TMP/evolution-campaign-beat" \
  > "$TMP/evolution-campaign-beat.log" 2>&1 & beat_pid=$!
celery -A app.celery_app.celery worker --loglevel=INFO --queues=whatsapp_evolution \
  --concurrency=1 --prefetch-multiplier=1 --hostname=evo-ci@%h \
  > "$TMP/evolution-campaign-worker.log" 2>&1 & worker_pid=$!
cleanup() { kill "$worker_pid" "$beat_pid" "$stub_pid" 2>/dev/null || true; wait "$worker_pid" "$beat_pid" "$stub_pid" 2>/dev/null || true; }
trap cleanup EXIT

# The scheduler/worker must leave the future-authorized outbox row untouched until its time.
sleep 15
pre_due_state="$(psql -At -v ON_ERROR_STOP=1 "$DB_URL" -v campaign_id="$campaign_id" -c "select c.lifecycle_state || ':' || x.status from public.whatsapp_campaigns c join public.communication_outbox x on x.campaign_id=c.id where c.id='$campaign_id'::uuid order by x.id limit 1")"
[ "$pre_due_state" = "scheduled:pendente" ] || { echo "scheduled campaign dispatched before due: $pre_due_state" >&2; exit 1; }
curl --fail --silent --show-error http://127.0.0.1:8080/__campaign_seen > "$TMP/evolution-campaign-pre-due.json"
node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(x.asyncMarkerRequests!==0)throw new Error(`target campaign was sent before scheduled time: ${JSON.stringify(x)}`);console.log("PASS target campaign remains pending; fake provider has received no target request")' "$TMP/evolution-campaign-pre-due.json"
psql -v ON_ERROR_STOP=1 "$DB_URL" -v campaign_id="$campaign_id" \
  -c "update public.communication_outbox set scheduled_at=now() where campaign_id='$campaign_id'::uuid and status='pendente'" > /dev/null

completed=0
for _ in $(seq 1 90); do
  state="$(psql -At -v ON_ERROR_STOP=1 "$DB_URL" -v campaign_id="$campaign_id" \
    -c "select status from public.communication_outbox where campaign_id='$campaign_id'::uuid order by id limit 1")"
  if [ "$state" = "aceita" ]; then completed=1; break; fi
  kill -0 "$worker_pid" && kill -0 "$beat_pid" || { cat "$TMP/evolution-campaign-worker.log" "$TMP/evolution-campaign-beat.log"; exit 1; }
  sleep 1
done
[ "$completed" = 1 ] || { cat "$TMP/evolution-campaign-worker.log" "$TMP/evolution-campaign-beat.log"; echo "async campaign did not reach accepted" >&2; exit 1; }

proof="$(psql -At -v ON_ERROR_STOP=1 "$DB_URL" -c "select
  (select count(*) = 1 from public.communication_outbox
    where campaign_id = '$campaign_id'::uuid and status = 'aceita' and attempts = 1)
  and exists (select 1 from public.communication_outbox o
    join koinon_whatsapp.channel_messages m on m.idempotency_key = o.active_attempt_key
    where o.campaign_id = '$campaign_id'::uuid and m.state = 'accepted'
      and m.external_message_id like 'STUB-%'
      and (select count(distinct external_message_id) from koinon_whatsapp.channel_messages
        where channel_id = m.channel_id and direction = 'outbound'
          and external_message_id like 'STUB-%') =
        (select count(*) from koinon_whatsapp.channel_messages
          where channel_id = m.channel_id and direction = 'outbound'
            and external_message_id like 'STUB-%'))
  and exists (select 1 from public.communication_delivery_attempts a
    join public.communication_outbox o on o.id = a.outbox_id
    where o.campaign_id = '$campaign_id'::uuid and a.outcome = 'sent')")"
[ "$proof" = t ] || { echo "Integrated campaign history assertions failed ($proof)" >&2; exit 1; }
echo "PASS outbox, channel ledger, and delivery attempt history updated by asynchronous worker"
curl --fail --silent --show-error http://127.0.0.1:8080/__campaign_seen > "$TMP/evolution-campaign-provider-seen.json"
node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(x.asyncMarkerRequests!==1)throw new Error(`expected one send for target campaign, saw ${JSON.stringify(x)}`);console.log("PASS fake provider called exactly once for the target campaign")' "$TMP/evolution-campaign-provider-seen.json"
echo "PASS beat -> RabbitMQ -> Celery worker -> fake Evolution -> outbox + channel ledger + delivery history ($campaign_id)"

# A committed overdue Flow routine must be picked up by the real pg_cron tick.
# No direct call to flow_prepare_weekly_due is made in this proof.
psql -v ON_ERROR_STOP=1 "$DB_URL" -v manager_a="$MANAGER_A_ID" -v campaign_id="$campaign_id" \
  -f "$ROOT/supabase/tests/flow_weekly_cron_seed.sql" > "$TMP/flow-weekly-cron-seed.log"
automation_id="$(tail -n 1 "$TMP/flow-weekly-cron-seed.log" | tr -d '\r')"
[[ "$automation_id" =~ ^[0-9a-f-]{36}$ ]] || { cat "$TMP/flow-weekly-cron-seed.log"; echo "weekly automation id missing" >&2; exit 1; }
weekly_completed=0
for _ in $(seq 1 120); do
  state="$(psql -At -v ON_ERROR_STOP=1 "$DB_URL" -v automation_id="$automation_id" \
    -c "select status from public.communication_outbox where automation_id='$automation_id'::uuid order by id limit 1")"
  if [ "$state" = "aceita" ]; then weekly_completed=1; break; fi
  kill -0 "$worker_pid" && kill -0 "$beat_pid" && kill -0 "$stub_pid" || {
    cat "$TMP/evolution-campaign-worker.log" "$TMP/evolution-campaign-beat.log"; exit 1;
  }
  sleep 1
done
[ "$weekly_completed" = 1 ] || {
  cat "$TMP/evolution-campaign-worker.log" "$TMP/evolution-campaign-beat.log"
  echo "weekly cron occurrence did not reach fake provider: $state" >&2; exit 1;
}
weekly_proof="$(psql -At -v ON_ERROR_STOP=1 "$DB_URL" -v automation_id="$automation_id" -c "select
  count(*) = 1 and bool_and(x.provider='evolution' and x.status='aceita'
    and x.attempts=1 and x.campaign_id is not null)
  from public.communication_outbox x where x.automation_id='$automation_id'::uuid")"
[ "$weekly_proof" = t ] || { echo "weekly outbox/campaign proof failed ($weekly_proof)" >&2; exit 1; }
curl --fail --silent --show-error http://127.0.0.1:8080/__campaign_seen > "$TMP/flow-weekly-provider-seen.json"
node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(x.weeklyMarkerRequests!==1)throw new Error(`expected one fake weekly request, saw ${JSON.stringify(x)}`);console.log("PASS real pg_cron tick -> weekly campaign/outbox -> existing worker -> fake Evolution exactly once")' "$TMP/flow-weekly-provider-seen.json"
