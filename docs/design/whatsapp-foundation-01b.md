# WhatsApp Foundation 01B: integration validation and hardening

Builds on `whatsapp-foundation-01.md`. No real traffic, VPS, number or remote migration. Static
contract checks are **not** homologation.

## Problems found and corrected

| # | Problem (proved in code) | Fix |
|---|---|---|
| 1 | `refresh_status`, `pairing_qr`, `disconnect` did not check the channel's provider; only `send_text` did | One `_bound()` used by all four: provider name **and** simulated flag must match, else `ChannelProviderMismatch` before any provider call. Mock channel never reaches a real transport and vice versa |
| 2 | A channel that failed at creation stayed `failed` and held the live-channel unique index, so the tenant could never create another | Index is now `where state not in ('disconnected','failed')` |
| 3 | A concurrent second create surfaced as a generic "gateway unavailable" | SQLSTATE kept (never the driver text): 23505 -> `ChannelConflict`, 42501 -> `ChannelAccessDenied` |
| 4 | A crash between `message_begin` and the provider answer, or a result that could not be saved after the provider accepted, left the message in `processing` forever (and the caller saw an error although it was sent) | `channel_message_reconcile` / `ChannelService.reconcile_stuck` turn old `processing` into `delivery_unknown` (never resent); an unsaved result is logged and reported as `processing` |
| 5 | SQL and Python disagreed on resolving `delivery_unknown` with a `sent` receipt | SQL aligned to `advance_message_state` |
| 6 | A suspended or pending tenant could still read a channel and request a QR | `channel_get` requires an active organization |
| 7 | `disconnect` failed with 400 on an already closed Evolution instance | Idempotent: confirms `close` through the state route |
| 8 | Evolution can answer `{"error": true}` with HTTP 200 (`connect`), and `connect` on an `open` instance returns a state body | Treated as rejection / `already_connected`; `count`-only body is `qr_not_ready` (retryable) |
| 9 | `/instance/create` waits ~5 s for the QR | Create uses at least a 30 s timeout |
| 10 | Receipts about messages *we received* (`fromMe:false`) arrive as MESSAGES_UPDATE | Ignored |

## Evidence

`backend/tests/test_whatsapp_channels_integration.py` runs `PostgresChannelStore` and
`ChannelService` against the disposable PostgreSQL of `auth-stack-smoke`, as a
least-privilege `koinon_whatsapp_gateway` member. The CI step sets `KOINON_REQUIRE_DB_TESTS=1`
(missing DSN = failure, not skip) and fails if the log contains `skipped`. It covers register/get/
set_state round trip of every state, SQLSTATE mapping, two tenants, suspended/pending tenant,
idempotent begin/result, ordering, dedup, stale connection updates, `delivery_unknown`
resolution, reconciliation, and three races (8 parallel creates -> 1 channel; 8 sends with one
key -> 1 message; 8 identical events -> 1 applied). CI links are in `docs/ai/HANDOFF.md`.

## Evolution 2.3.8 contract

Source: `evolution-foundation/evolution-api@2.3.8`; fixtures in
`backend/tests/fixtures/evolution_2_3_8` (derived from reading the code, each marked "not
captured").

**Confirmed in source** (instance.controller.ts, webhook.controller.ts, baileys service,
auth.guard.ts, renderStatus.ts):
- `integration` (lowercase) is what the controller reads (`instanceData.integration`); the
  schema's capital-I `Integration` is a validator typo and the schema has no
  `additionalProperties:false`, so `integration: "WHATSAPP-BAILEYS"` is correct. `qrcode:true`
  only generates a QR for that value.
- create: `{instance{instanceName,instanceId,integration,status}, hash, webhook, ..., qrcode}`.
- `connect`: state `open` -> state body; `connecting` -> the QR object `{pairingCode,code,base64,count}`;
  `close` -> starts connection, waits 2 s, returns the QR object; errors are `{error:true,message}`.
- `connectionState`: `{instance:{instanceName,state}}`, state `open|connecting|close`.
- `logout`: 400 when already `close`; success `{status:"SUCCESS",error:false,response}`.
- `sendText`: 201, body is the sent message (`key.id`, `status`).
- webhook envelope: `event` (`connection.update`, `messages.update`, `messages.upsert`,
  `qrcode.updated`), `instance` (name), `data`, `destination`, `date_time`, `sender`,
  `server_url`, **`apikey`**. MESSAGES_UPDATE data: `keyId`, `remoteJid`, `fromMe`, `status` in
  ERROR/PENDING/SERVER_ACK/DELIVERY_ACK/READ/PLAYED. CONNECTION_UPDATE data: `{instance,state,statusReason}`.
- Auth: header `apikey`; the global key is accepted on every route and instance (so the isolation
  between churches is only our database mapping); a per-instance token works only for its own
  instance; a missing key is 401. Webhook `headers` are custom per instance; a `jwt_key` header makes
  Evolution add a JWT, which is not a body signature. There is still no HMAC.

**Not confirmed** (needs the real instance): real timing of QR/`statusReason` values, whether
`hash` is the instance token or an object, reconnection and session persistence, rate limits,
how Origin handling behaves behind the real network path, the `Exited (1)` of the lab, and
whether `SERVER_ACK` maps to our `sent` as WhatsApp delivers it. Webhook payloads contain the
instance `apikey`: they must never be logged.

## Risks needing larger changes (not done)

- Idempotency key reuse with a different text/recipient silently returns the first message;
  fix by storing a payload hash (migration).
- Orphan Evolution instances if `create` times out after the server created the instance; needs
  a cleanup job.
- Mock state is in process memory: it does not survive requests across Gunicorn workers.
- The global Evolution key reaches every instance: keep it only in the Flask environment, rotate
  on any suspicion; consider per-tenant instance tokens later.
- `reconcile_stuck` has no scheduler yet.
- Reuse of `external_instance_id` after a channel is disconnected is blocked forever by the
  unique key; ids are server-generated, so this is intended.

## Phase 02 integration plan (not implemented)

- **Dependencies:** `ChannelService(provider_factory, store, recipients)` built once in
  `create_app` and kept in `app.extensions["koinon_channel_service"]` only when
  `KOINON_WHATSAPP_CONNECTIONS_ENABLED` is true and a gateway DSN exists; otherwise the routes
  answer 503. `PostgresChannelStore(settings.whatsapp_database_url)` reuses the existing gateway
  login (sslmode verify-full already enforced in staging/production).
- **Injection:** `provider_factory=lambda: build_provider(settings)` so disabled/misconfigured
  states surface per request as `ProviderDisabled` (503), not at boot.
- **Authorization:** Flask resolves the user with the existing `AuthorizationService.resolve(token,
  principal, organization_id, frozenset({"gestor"}))` (active membership + active organization),
  then hands the resulting `TenantContext` to the service. The BFF never sends provider ids; only
  our channel UUID, and the organization comes from the session, not the body.
- **Listing:** add a gateway function `channel_list(org)` (id, provider, state, simulated, last
  change, failure code only). Managers could also read `public.whatsapp_channels` through RLS, but
  go through Flask so the response shape stays provider-neutral.
- **QR codes:** `POST /channels/{id}/pairing` returns `{payload, simulated, expiresAt}` with
  `Cache-Control: no-store`, rate limited, never logged or stored, and not proxied through
  caching layers; the BFF renders it and drops it. Simulated payloads are labelled in the response.
- **Mock persistence:** the in-memory mock loses state across workers/requests. Phase 02 needs a
  DB- or Redis-backed mock (or a single worker in dev) before any UI demo.
- **Consent policy:** implement `RecipientPolicy` on top of `communication_preferences` plus the
  opt-out contacts of the Cloud pipeline (purpose, recorded consent, phone hash); fail closed.
- **State handling:** the UI polls `GET /channels/{id}` (controlled interval) and calls
  `refresh_status` on demand; `degraded` means the provider was unreachable, not disconnected.
- **API contracts needed:** `GET /channels`, `POST /channels`, `GET /channels/{id}`,
  `POST /channels/{id}/refresh`, `POST /channels/{id}/pairing`, `POST /channels/{id}/disconnect`,
  `POST /channels/{id}/messages` (idempotency key header). Errors map: `ChannelAccessDenied`
  404, `ChannelProviderMismatch` 409, `ChannelConflict` 409, `SendRefused` 422, `ProviderDisabled`
  503, `ProviderRateLimited` 429, `ProviderTimeout` 202 + `delivery_unknown`.
- **Webhook:** public route stays off until Phase 02 decides the exposure; it must verify
  `valid_webhook_secret`, cap body size, never log the body, and call `ingest_event`.
