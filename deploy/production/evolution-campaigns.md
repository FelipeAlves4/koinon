# Evolution campaigns: homologation and production release candidate

This is an opt-in runtime. No campaign provider runs until the worker receives all of
`KOINON_WHATSAPP_CONNECTIONS_ENABLED`, `KOINON_EVOLUTION_ENABLED`,
`KOINON_EVOLUTION_COMMERCIAL_ENABLED`, `KOINON_EVOLUTION_CAMPAIGNS_ENABLED`, and
`WHATSAPP_OUTBOUND_ENABLED` as `true`. Production templates default all five to `false`.
The pilot allowlist migration ships empty and is checked again at campaign creation and at
the final database boundary before an outbound reservation. The API and worker use separate
database logins. No credentials belong in the repository or command line.

## Homologation

After importing a clean, reviewed commit and confirming its SHA, install/update the ordinary
HML stack and apply only its reviewed local migrations:

```sh
cd /opt/koinon-hml/app
bash deploy/homologation/up.sh
bash deploy/homologation/wa-lab.sh check
bash deploy/homologation/wa-lab.sh on
```

Create the exclusive broker secret (URL-safe, so it can safely appear in the AMQP URL) without
printing it, then validate and start the campaign services:

```sh
python3 - <<'PY'
from pathlib import Path
from secrets import token_urlsafe
p = Path('/opt/koinon-hml/config/wa-campaigns.env')
if p.exists(): raise SystemExit('wa-campaigns.env exists; refusing to overwrite')
fd = __import__('os').open(p, __import__('os').O_WRONLY | __import__('os').O_CREAT | __import__('os').O_EXCL, 0o600)
with __import__('os').fdopen(fd, 'w') as f:
    f.write('HML_WA_CAMPAIGN_BROKER_PASSWORD=' + token_urlsafe(36) + '\n')
PY
chmod 600 /opt/koinon-hml/config/wa-campaigns.env
bash deploy/homologation/wa-campaigns.sh check
bash deploy/homologation/wa-campaigns.sh on
bash deploy/homologation/wa-campaigns.sh status
```

`check` renders and verifies the effective flags, exclusive broker/result backend, internal
networks, no published ports, worker-to-Caddy-only Evolution route, and scheduler isolation.
The provider remains the WA-LAB instance. The automated smoke uses a synthetic campaign and
fake provider only; it does not authorize pairing or real sends. To stop campaign processing,
run `bash deploy/homologation/wa-campaigns.sh off`; then `bash deploy/homologation/wa-lab.sh off`.
Outbox rows remain in the database and no service is removed with `down -v`.

## Production configuration

Production currently uses `salmo23.tech` as its public application origin. The versioned
overlay [`docker-compose.evolution-campaigns.example.yml`](./docker-compose.evolution-campaigns.example.yml)
adds a dedicated Evolution gateway, one `whatsapp_evolution` worker, and a beat scheduler. The
Evolution database and Redis are dedicated to its own Compose project and volumes. The worker
and API share only the private gateway network with Caddy; Evolution is on a second private
network shared only with Caddy. The scheduler sees the internal production broker only. The
worker still needs database egress to hosted Supabase; the host/VPS egress policy must narrow
that to approved Supabase and WhatsApp destinations before activation (see blockers below).

Create these files with distinct values in the production secret manager, not from HML files:

- `/opt/koinon/config/evolution-campaign-api.env` from `env/evolution-campaign-api.env.example`;
- `/opt/koinon/config/evolution-campaign-worker.env` from `env/evolution-campaign-worker.env.example`;
- `/opt/koinon/config/evolution-campaign-scheduler.env` from `env/evolution-campaign-scheduler.env.example`;
- `/etc/salmo23/evolution/production.env` with Evolution's own PostgreSQL password, API key,
  DB URI, exact origin `https://salmo23.tech`, and internal server URL.

Use separate Evolution PostgreSQL credentials/volumes for production. `EVOLUTION_API_KEY` must
match the API/worker integration key; webhook secret is a different value, shared only between
the API and worker. Create the external, internal-only Evolution-provider network first by
starting the production Evolution project with its production overlay. No port is published.

Before touching the production database, inspect the target migration ledger and create and
verify a Supabase backup plus an encrypted Evolution database/session snapshot. Keep the public
age recipient in the approved secret manager; never put the private decryption key on the VPS:

```sh
export KOINON_EVOLUTION_ENV_FILE=/etc/salmo23/evolution/production.env
export KOINON_EVOLUTION_BACKUP_DIR=/srv/backups/salmo23/evolution
export KOINON_EVOLUTION_AGE_RECIPIENT='age1...' # approved public recipient
bash deploy/production/backup-evolution.sh
```

The dependency order from the original messaging ledger through campaigns is:

1. `20261212120000_whatsapp_messaging.sql`
2. `20261214120000_whatsapp_provider_foundation.sql`
3. `20261215120000_whatsapp_communication_center.sql`
4. `20261219120000_whatsapp_cloud_channel.sql`
5. `20261224120000_whatsapp_evolution_connection.sql`
6. `20261225120000_whatsapp_evolution_campaigns.sql`
7. `20261226120000_evolution_campaign_pilot_runtime.sql`

Main contains prior migrations and production may have applied some or none of these. Use
`supabase migration list` to compare ledgers and `supabase db push --dry-run` to preview. The
preview must include only missing dependencies in the order above and separately reviewed
baseline migrations. Never skip, force, or manually insert migration ledger rows. The real
`supabase db push` is an operator action and is not run by this change.

Versioned configuration verification/deploy commands, after firewall approval and with all
flags still false:

```sh
cd /opt/koinon/app
export KOINON_CONFIG_DIR=/opt/koinon/config
export KOINON_CORS_ALLOWED_ORIGINS=https://salmo23.tech
export KOINON_DB_URL_FILE=/etc/koinon/db.url
export KOINON_BACKUP_DIR=/srv/backups/salmo23
export KOINON_DB_CA_HOST_FILE=/etc/koinon/db-ca.crt
docker compose -p salmo23-evolution-production --env-file /etc/salmo23/evolution/production.env \
  -f deploy/evolution/compose.yaml -f deploy/evolution/compose.production.yaml config --quiet
bash deploy/production/backup-db.sh
backup_file="$(ls -1t /srv/backups/salmo23/salmo23-*.dump | head -n 1)"
bash deploy/production/backup-db.sh --verify "$backup_file"
docker compose --env-file /opt/koinon/config/production.env \
  -f docker-compose.production.yml -f deploy/production/docker-compose.evolution-campaigns.example.yml config --quiet
supabase migration list
supabase db push --dry-run
docker compose -p salmo23-evolution-production --env-file /etc/salmo23/evolution/production.env \
  -f deploy/evolution/compose.yaml -f deploy/evolution/compose.production.yaml up -d postgres redis evolution
```

After an approved database change, record the exact pending migration preview and backup path,
then run `supabase db push`. Apply/review the app image only after DB migration succeeds:

```sh
docker compose --env-file /opt/koinon/config/production.env -f docker-compose.production.yml -f deploy/production/docker-compose.evolution-campaigns.example.yml pull
docker compose --env-file /opt/koinon/config/production.env -f docker-compose.production.yml -f deploy/production/docker-compose.evolution-campaigns.example.yml up -d --no-deps api
docker compose --env-file /opt/koinon/config/production.env -f docker-compose.production.yml -f deploy/production/docker-compose.evolution-campaigns.example.yml up -d worker-evolution-scheduler worker-whatsapp-evolution evolution-gateway
docker compose --env-file /opt/koinon/config/production.env -f docker-compose.production.yml -f deploy/production/docker-compose.evolution-campaigns.example.yml ps
```

Those are preparation commands only. This PR will not run them on the VPS. The Evolution
worker and API stay disabled until the runtime flags, pilot row, egress policy, backup restore,
and a synthetic integration smoke are approved. Activate one organization for a short validity
window with an audited DBA command only after legal/consent verification; the allowlist is
empty after migration. Keep the commercial Evolution flag disabled for every other organization.

## Rollback and kill switch

Immediate kill switch: set all of `KOINON_EVOLUTION_CAMPAIGNS_ENABLED=false`,
`WHATSAPP_OUTBOUND_ENABLED=false`, and `KOINON_EVOLUTION_COMMERCIAL_ENABLED=false`, then recreate
API, worker and scheduler from the same compose overlay. Stop the campaign worker and scheduler
if flags cannot be confirmed. Pause/revoke the pilot row in PostgreSQL. The SQL boundary refuses
new provider reservations after pause/cancel/revocation; a provider request already started
cannot be recalled. Preserve outbox/history for reconciliation; uncertain outcomes are not
retried automatically.

Application rollback uses the previously recorded image SHA and keeps the additive database
migrations in place. For a database restore, stop the campaign worker/scheduler first, restore
the verified pre-migration backup using the approved Supabase procedure, then restore the old
application SHA. Do not run destructive `down -v`. Evolution rollback is independent: stop
Evolution/gateway and preserve the production PostgreSQL and instance-session volumes. Test a
restore before allowing re-pairing.

## Release blockers

- **Production firewall is not yet versioned or proven fail-closed.** The Evolution service
  requires WhatsApp Web connectivity, whose official guidance allows domain patterns such as
  `web.whatsapp.com` and `.whatsapp.net`, while Docker's ordinary bridge egress is not
  hostname-aware. Do not substitute an invented static IP list or broad TCP/443 rule. A
  persistent hostname-aware egress control for Evolution and an exact Supabase-only DB path
  for the worker must be selected and tested before commercial flags are enabled.
- **Content retention needs an approved period and implementation.** Campaign/outbox bodies
  and recipient phone numbers are stored for delivery/history. The database grants no table
  reads to the worker, but this branch does not expire/redact that sensitive content. Decide
  retention, then add/test a bounded redaction policy before production sends.
- **Production pilot organizations are intentionally not pre-authorized.** Identify each
  contracted pilot, prove consent, and provision a short-lived audited allowlist row only after
  the controls above pass.
- Evolution is an unofficial WhatsApp Web/Baileys integration. Legal, terms, and data
  processing review remains required before a commercial customer is connected.
