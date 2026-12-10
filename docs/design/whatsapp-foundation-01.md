# WhatsApp Foundation 01

Backend-only foundation for a provider-neutral WhatsApp layer. No real traffic, no VPS, no
real number, no remote migration. Not homologated: every test below uses the mock or a
scripted HTTP transport.

## Architecture

```
Flask / BFF -> ChannelService (application/whatsapp_channels.py)
                 -> WhatsAppProvider contract (domain/whatsapp_provider.py)
                      +- MockWhatsAppProvider      (dev/test only)
                      +- EvolutionProvider 2.3.8   (scripted transport in tests)
                      +- Meta Cloud: NOT adapted (see below)
               -> ChannelStore -> PostgresChannelStore -> koinon_whatsapp.channel_* functions
```

- `ChannelService` is the only entry point. Role `gestor` only. The organization always
  comes from the resolved `TenantContext`; a channel id of another tenant and an unknown id
  are the same `ChannelAccessDenied`. Provider ids are generated server-side (`s23-<hex>`).
- Sends: single message, idempotency key required, channel must be `connected`, recipient
  resolved by an injected `RecipientPolicy` (consent/opt-out). No policy = refuse. A timeout
  becomes `delivery_unknown` and is never retried; only a later receipt resolves it.
- Events: provider payload -> `normalize_event` -> `channel_ingest_event`. The tenant is
  derived from the stored channel; dedup key is `provider:instance:type:event`; message
  state only moves forward (`advance_message_state`); stale connection updates are dropped.
  Inbound keeps only a sender reference, never the body.

## Meta Cloud API (preserved)

`application/whatsapp.py`, `infrastructure/whatsapp.py`, the outbox, `public.whatsapp_connections`
and the webhook are untouched. Their shape (per-tenant WABA/number, encrypted token, outbox
claim/record, templates) differs from the instance-based contract, so adapting it is a
separate, riskier change. Future path: a `CloudProvider` implementing the contract, plus
mapping `whatsapp_connections` into `whatsapp_channels`.

## Evolution API 2.3.8

> Superseded in detail by `whatsapp-foundation-01b.md` (static contract check, fixtures).

Verified in source: `POST /instance/create`, `GET /instance/connect|connectionState/{i}`,
`DELETE /instance/logout/{i}`, `GET /instance/fetchInstances`, `POST /message/sendText/{i}`
(201), `POST /webhook/set/{i}` (`{"webhook":{enabled,url,headers,events}}`), header `apikey`,
CORS rejects an unlisted Origin, no HMAC (custom webhook `headers` only).
**Not verified in source** (parsed defensively; confirm at homologation): the `connect` and
`connectionState` response bodies, the webhook payload bodies, and the `/instance/create`
`integration` field name (the DTO has `integration`, the validation schema lists `Integration`).
Health uses `fetchInstances`, not `/`. `configure_webhook` exists but nothing calls it and no
webhook route is registered, so real traffic is impossible.

## Configuration (all default off)

`KOINON_WHATSAPP_CONNECTIONS_ENABLED`, `KOINON_WHATSAPP_CONNECTIONS_PROVIDER`
(`disabled|mock|evolution`), `KOINON_WHATSAPP_MOCK_ENABLED`, `KOINON_EVOLUTION_ENABLED`,
`KOINON_EVOLUTION_BASE_URL`, `KOINON_EVOLUTION_API_KEY`, `KOINON_EVOLUTION_ORIGIN`,
`KOINON_EVOLUTION_TIMEOUT_SECONDS`, `KOINON_EVOLUTION_WEBHOOK_SECRET` (>= 32 chars).
The mock is refused outside `development`/`test` even if enabled. Incomplete Evolution
configuration fails closed. The base URL is operator-set, never user input: no userinfo,
query or path; link-local/unspecified/multicast hosts rejected; plain http only for
loopback/private/single-label hosts when `KOINON_ENV` is staging or production.

## Persistence (migration `20261214120000_whatsapp_provider_foundation.sql`)

`public.whatsapp_channels` (RLS, manager read of own tenant, no write grants, unique
`(provider, external_instance_id)`, one live channel per org+provider, `simulated` iff mock),
`koinon_whatsapp.channel_messages` (composite FK to `(channel_id, organization_id)`,
unique idempotency key and external id), `koinon_whatsapp.channel_events` (unique
`(provider, dedup_key)`). Access only through `koinon_whatsapp.channel_*` functions granted to
`koinon_whatsapp_gateway`. No credentials are stored. Not run locally (no Docker); proven in CI
(run 48440128789) by `supabase/tests/whatsapp_channels.sql`.

## Not done / pending

No HTTP route, no queue task, no worker (the existing Celery dispatcher is Cloud-only), no
UI, no wiring into `create_app`, no Postgres-backed `RecipientPolicy`, no credits or billing.
The Python `PostgresChannelStore` has no test against a real database (its SQL functions are covered by the SQL test). Evolution behavior against
a real instance, reconnection and the earlier `Exited (1)` are untouched.

## Run locally

```powershell
python -m pytest -c backend/pyproject.toml backend/tests/test_whatsapp_provider_contract.py backend/tests/test_whatsapp_channels.py
```
