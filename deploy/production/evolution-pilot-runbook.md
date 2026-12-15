# Evolution production pilot — Comunidade Vida e Graça

This runbook deploys only the existing Evolution 2.3.8 runtime and internal gateway. It does
not start campaign workers or schedulers. Production state remains disabled until a committed
backend with tenant-scoped pilot enforcement is deployed.

## Authorization and current gates

- Organization: `f9366d1b-26ac-49d3-a6ce-22ba3e9bab50`.
- The audited `koinon_whatsapp.evolution_campaign_pilots` authorization expires
  `2026-12-22 23:59:59 UTC`. Renew only with another explicit approval.
- Campaigns, campaign worker/scheduler, `KOINON_WHATSAPP_MESSAGING_ENABLED`, and
  `WHATSAPP_OUTBOUND_ENABLED` stay `false`.
- Pairing flags may be enabled after the gate migration and production CI pass:
  `KOINON_WHATSAPP_CONNECTIONS_ENABLED=true`, `KOINON_EVOLUTION_ENABLED=true`, and
  `KOINON_EVOLUTION_COMMERCIAL_ENABLED=true`. The API exposes Evolution only when the audited
  organization pilot is active.
- `KOINON_EVOLUTION_SINGLE_SEND_ENABLED` stays `false` until the recipient is present in the
  church roster with valid WhatsApp consent and the selected purpose. The supplied test number
  currently has no matching person/consent record in this organization.

## Prepare secrets and deploy Evolution

On the VPS, create `/etc/salmo23/evolution/production.env` from the existing homologation
environment template, using independent production values for the Evolution API key,
Evolution PostgreSQL password, origin, and database URL. Do not copy any HML secret or volume.
Create `/opt/koinon/config/evolution-connection-api.env` from
`env/evolution-connection-api.env.example`, with new independent idempotency, Evolution API,
and webhook secrets. Keep the existing production `KOINON_WHATSAPP_DATABASE_URL` in
`api.env`; it already uses the production gateway login. Set both files to owner `koinon`,
mode `0600`; do not print their contents.

From the versioned application checkout at the approved release SHA:

```bash
install -d -o koinon -g koinon -m 0700 /etc/salmo23/evolution
if [ ! -e /etc/salmo23/evolution/production.env ]; then
  (umask 077; touch /etc/salmo23/evolution/production.env)
  chown koinon:koinon /etc/salmo23/evolution/production.env
  chmod 0600 /etc/salmo23/evolution/production.env
fi
if [ ! -e /opt/koinon/config/evolution-connection-api.env ]; then
  install -o koinon -g koinon -m 0600 \
    deploy/production/env/evolution-connection-api.env.example \
    /opt/koinon/config/evolution-connection-api.env
fi
docker compose -p salmo23-evolution-prod \
  --env-file /etc/salmo23/evolution/production.env \
  -f deploy/evolution/compose.yaml \
  -f deploy/evolution/compose.production.yaml \
  -f deploy/evolution/compose.production-egress.yaml config --quiet
docker compose -p salmo23-evolution-prod \
  --env-file /etc/salmo23/evolution/production.env \
  -f deploy/evolution/compose.yaml \
  -f deploy/evolution/compose.production.yaml \
  -f deploy/evolution/compose.production-egress.yaml up -d --no-build --wait
```

Before running the `up` command, replace every example value through the VPS secret-management
procedure. The `evolution` container must attach only to `evolution_private`, `evolution_proxy`,
and `koinon-evolution-provider`; Squid alone attaches to `evolution_egress`. PostgreSQL and
Redis stay on `evolution_private`. No service publishes ports.

## Connect the API and turn on pairing

First verify the migration granting the gateway only the existing expiring pilot boolean, and
the row validity, then deploy the API image built from the same approved SHA. Keep the default
campaign worker/scheduler stopped. Compose only the API and internal gateway overlay:

```bash
docker compose -p koinon \
  --env-file /opt/koinon/config/production.env \
  -f docker-compose.production.yml \
  -f deploy/production/docker-compose.evolution-connection.example.yml \
  up -d --no-build --no-deps api evolution-gateway
```

Set the three pairing flags above in the protected production env, reload only the API, and
verify `GET /api/v1/communication/organizations/<org-id>/providers` as the church manager.
Repeat with an unauthorized active organization: `evolution` must be absent. Pairing and QR
are voluntary manager actions in the official domain and the QR is transient; never log or
persist it.

## Enable one individual test send

Do this only after a real roster entry exists with current phone, valid consent for the chosen
purpose, and no opt-out. Confirm that entry in the normal Salmo23 interface. Keep
`KOINON_EVOLUTION_CAMPAIGNS_ENABLED=false` and `WHATSAPP_OUTBOUND_ENABLED=false`; set only
`KOINON_EVOLUTION_SINGLE_SEND_ENABLED=true` after that check. The SQL reservation rechecks the
pilot and consent at the final database boundary. Rodrigo confirms the recipient and message
inside the Salmo23 UI. No agent sends a message.

## Checks and rollback

Check health for `salmo23-evolution-prod` PostgreSQL, Redis, Evolution, Squid, Caddy gateway,
and the existing production API. Verify Squid permits HTTPS CONNECT only to the configured
WhatsApp domains, denies an unrelated domain, Evolution has no direct egress network, and no
new host port exists. Check that the production Evolution volumes differ from every HML volume.

Rollback pairing first by setting `KOINON_EVOLUTION_SINGLE_SEND_ENABLED=false`, then
`KOINON_EVOLUTION_ENABLED=false`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED=false`, and
`KOINON_WHATSAPP_CONNECTIONS_ENABLED=false`; recreate only the API. For Evolution network
rollback, recreate the Evolution service with `compose.production.yaml` and no
`compose.production-egress.yaml`, then remove only the proxy container. Keep all production
Evolution volumes; never run `down --volumes`, `volume rm`, or `prune`. Disable the pilot row
through the audited administrative DB procedure if the authorization must be revoked early.
