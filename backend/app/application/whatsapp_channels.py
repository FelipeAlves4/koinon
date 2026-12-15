"""Central, authorized WhatsApp communication service (provider-neutral).

The only entry point for connections and sends. Controllers, automations and the Connect
AI must call it; none of them may talk to a provider directly. Real traffic stays off:
provider selection is fail-closed and nothing here schedules or broadcasts anything.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import re
import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from app.domain.auth import TenantContext
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
    PairingQr,
    ProviderDisabled,
    ProviderError,
    ProviderProtocolError,
    ProviderTimeout,
    WhatsAppProvider,
)

logger = logging.getLogger("koinon.audit")

MANAGE_ROLES = frozenset({"gestor"})
PURPOSES = frozenset({"acolhimento", "eventos", "comunicados"})
FINGERPRINT_VERSION = 1
SIMULATION_KINDS = frozenset({"complete_pairing", "delivered", "read", "failed", "inbound"})
_EVENT_ID = re.compile(r"[A-Za-z0-9_-]{8,64}")


class ChannelAccessDenied(PermissionError):
    """Unknown channel or another organization's channel: indistinguishable on purpose."""


class ChannelConflict(Exception):
    """The organization already has a live channel for this provider (or a duplicate id)."""


class ChannelProviderMismatch(Exception):
    """The requested operation is incompatible with the channel's persisted provider.

    Provider availability is reported separately as ProviderDisabled. A mismatch never
    calls a provider, so a real channel cannot be driven through the mock transport.
    """


class IdempotencyConflict(Exception):
    """The idempotency key was already used for a different request."""


class SimulationDisabled(Exception):
    """Simulation controls exist only in development and test, behind an explicit flag."""


@dataclass(frozen=True, slots=True)
class Channel:
    id: str
    organization_id: str
    provider: str
    external_instance_id: str
    state: ConnectionState
    simulated: bool
    last_change_at: str | None = None
    last_failure_code: str | None = None
    phone_number: str | None = None
    sending_paused: bool = False


@dataclass(frozen=True, slots=True)
class MessageRecord:
    id: str
    state: MessageState
    created: bool
    conflict: bool = False
    failure_code: str | None = None   # set only on the result of a send that just ran


class ChannelStore(Protocol):
    def register(self, organization_id: str, provider: str, external_id: str) -> str: ...

    def get(self, channel_id: str, organization_id: str) -> Channel | None: ...

    def list_channels(self, organization_id: str) -> list[Channel]: ...

    def set_state(self, channel_id: str, organization_id: str, state: ConnectionState,
                  failure_code: str | None) -> None: ...

    def set_phone(
        self, channel_id: str, organization_id: str, phone_number: str | None
    ) -> None: ...

    def set_sending_paused(self, channel_id: str, organization_id: str, paused: bool) -> None: ...

    def message_begin(self, channel_id: str, organization_id: str, idempotency_key: str,
                      person_id: str | None, purpose: str, body_length: int,
                      fingerprint: str, alternates: list[str]) -> MessageRecord: ...

    def message_result(self, message_id: str, organization_id: str, state: MessageState,
                       external_message_id: str | None, failure_code: str | None) -> None: ...

    def message_ref(self, message_id: str, channel_id: str,
                    organization_id: str) -> dict[str, Any] | None: ...

    def messages(self, channel_id: str, organization_id: str, limit: int,
                 before: tuple[str, str] | None) -> dict[str, Any] | None: ...

    def activity(self, channel_id: str, organization_id: str, limit: int,
                 before: tuple[str, str] | None, kind: str | None) -> dict[str, Any] | None: ...

    def summary(self, channel_id: str, organization_id: str) -> dict[str, Any] | None: ...

    def record_pairing_requested(self, channel_id: str, organization_id: str) -> None: ...

    def ingest(self, event: NormalizedEvent) -> str: ...

    def reconcile(self, older_than_seconds: int) -> int: ...


class RecipientPolicy(Protocol):
    """Consent, purpose and opt-out. Returns the destination number only when the person
    may be contacted by this organization for this purpose; ``None`` refuses. Never trusts
    the client."""

    def authorized_number(self, organization_id: str, person_id: str,
                          purpose: str) -> str | None: ...

    def options(self, organization_id: str, purpose: str, search: str | None,
                limit: int) -> list[dict[str, str]]: ...


class TemplateCatalog(Protocol):
    """Approved Cloud API templates and per-person parameter rendering (database rules)."""

    def templates(self, organization_id: str) -> list[dict[str, Any]]: ...

    def render(self, organization_id: str, person_id: str, template_id: str,
               texts: dict[str, str] | None) -> dict[str, Any] | None: ...


class ProviderResolver(Protocol):
    def resolve(self, provider_name: str) -> WhatsAppProvider: ...

    def available_for(self, organization_id: str) -> list[str]: ...

    def enabled(self, provider_name: str) -> bool: ...


class SendRefused(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def request_fingerprint(secret: str, organization_id: str, channel_id: str, person_id: str,
                        purpose: str, text: str, operation: str = "send_text") -> str:
    """Keyed, versioned digest of what a send means. Length-prefixed fields keep the encoding
    unambiguous; the text is never stored, only this digest."""
    parts = (f"v{FINGERPRINT_VERSION}", operation, organization_id, channel_id, person_id,
             purpose, text)
    encoded = b"".join(len(part.encode()).to_bytes(4, "big") + part.encode() for part in parts)
    return hmac.new(secret.encode(), encoded, hashlib.sha256).hexdigest()


class ChannelService:
    def __init__(self, provider_resolver: ProviderResolver, store: ChannelStore,
                 recipients: RecipientPolicy | None = None,
                 new_instance_id: Callable[[], str] | None = None,
                 fingerprint_secrets: tuple[str, ...] = (),
                 simulation_enabled: bool = False,
                 webhook_url: str | None = None, webhook_secret: str | None = None,
                 clock: Callable[[], datetime] = lambda: datetime.now(UTC),
                 templates: TemplateCatalog | None = None,
                 evolution_single_send_enabled: bool = False) -> None:
        self._provider_resolver = provider_resolver
        self._store = store
        self._recipients = recipients
        self._templates = templates
        self._new_instance_id = new_instance_id or (lambda: f"s23-{secrets.token_hex(12)}")
        # Current secret first; previous ones only to recognise requests made before a rotation.
        self._secrets = fingerprint_secrets
        self._simulation_enabled = simulation_enabled
        self._webhook_url = webhook_url
        self._webhook_secret = webhook_secret
        self._clock = clock
        self._evolution_single_send_enabled = evolution_single_send_enabled

    # -- helpers ---------------------------------------------------------------------------
    def _provider(self, provider_name: str) -> WhatsAppProvider:
        provider = self._provider_resolver.resolve(provider_name)
        if provider.name != provider_name:
            raise ProviderDisabled("provider_resolution_mismatch")
        return provider

    def _provider_for(self, provider_name: str, organization_id: str) -> WhatsAppProvider:
        if (provider_name == "evolution"
                and provider_name not in self._provider_resolver.available_for(organization_id)):
            raise ProviderDisabled("evolution_pilot_unavailable")
        return self._provider(provider_name)

    def available_providers(self, context: TenantContext) -> list[str]:
        self._require_manager(context)
        return self._provider_resolver.available_for(context.organization_id)

    def provider_enabled(self, provider_name: str) -> bool:
        return self._provider_resolver.enabled(provider_name)

    @staticmethod
    def _require_manager(context: TenantContext) -> None:
        if context.role not in MANAGE_ROLES:
            raise ChannelAccessDenied()

    def _channel(self, context: TenantContext, channel_id: str) -> Channel:
        # The organization comes from the authorized context, never from the request.
        channel = self._store.get(channel_id, context.organization_id)
        if channel is None:
            raise ChannelAccessDenied()
        return channel

    def _bound(self, context: TenantContext, channel_id: str) -> tuple[Channel, WhatsAppProvider]:
        """Channel of this tenant plus the provider that owns it; anything else is refused."""
        channel = self._channel(context, channel_id)
        provider = self._provider_for(channel.provider, context.organization_id)
        if channel.simulated != provider.capabilities.simulated:
            raise ChannelProviderMismatch()
        return channel, provider

    # -- reads (no provider call) -------------------------------------------------------------
    def list_channels(self, context: TenantContext) -> list[Channel]:
        self._require_manager(context)
        return self._store.list_channels(context.organization_id)

    def get_channel(self, context: TenantContext, channel_id: str) -> Channel:
        self._require_manager(context)
        return self._channel(context, channel_id)

    def messages(self, context: TenantContext, channel_id: str, limit: int,
                 before: tuple[str, str] | None) -> dict[str, Any]:
        self._require_manager(context)
        page = self._store.messages(channel_id, context.organization_id, limit, before)
        if page is None:
            raise ChannelAccessDenied()
        return page

    def activity(self, context: TenantContext, channel_id: str, limit: int,
                 before: tuple[str, str] | None, kind: str | None = None) -> dict[str, Any]:
        self._require_manager(context)
        page = self._store.activity(channel_id, context.organization_id, limit, before, kind)
        if page is None:
            raise ChannelAccessDenied()
        return page

    def summary(self, context: TenantContext, channel_id: str) -> dict[str, Any]:
        self._require_manager(context)
        result = self._store.summary(channel_id, context.organization_id)
        if result is None:
            raise ChannelAccessDenied()
        return result

    def recipient_options(self, context: TenantContext, purpose: str, search: str | None,
                          limit: int = 50) -> list[dict[str, str]]:
        self._require_manager(context)
        if purpose not in PURPOSES or self._recipients is None:
            raise SendRefused("recipient_policy_unavailable")
        return self._recipients.options(context.organization_id, purpose, search, limit)

    # -- connections -----------------------------------------------------------------------
    def create_channel(self, context: TenantContext, provider_name: str) -> Channel:
        self._require_manager(context)
        provider = self._provider_for(provider_name, context.organization_id)
        # The external id is generated here: users never choose provider identifiers.
        # A Cloud channel has no generated id: it is the number the operator configured for THIS
        # organization (raises ProviderConfigurationError when there is none).
        resolve = getattr(provider, "resolve_external_id", None)
        external_id = (resolve(context.organization_id) if resolve is not None
                       else self._new_instance_id())
        channel_id = self._store.register(context.organization_id, provider.name, external_id)
        try:
            info = provider.create_connection(external_id)
        except ProviderError as error:
            # A timeout/server failure may have created the remote instance. Keep the reserved
            # channel live so a repeated click cannot create another instance blindly.
            state = (ConnectionState.DEGRADED if isinstance(error, ProviderTimeout)
                     else ConnectionState.FAILED)
            self._store.set_state(channel_id, context.organization_id, state, error.code)
            raise
        # Real providers push state/receipts to our endpoint; without it the channel would never
        # learn about delivery. Registered on creation so every instance is wired the same way.
        configure = getattr(provider, "configure_webhook", None)
        if configure is not None and self._webhook_url and self._webhook_secret:
            try:
                configure(external_id, self._webhook_url, self._webhook_secret)
            except ProviderError as error:
                # The remote instance exists; preserve the reservation until the operator
                # repairs its webhook or disconnects it. Never create a replacement blindly.
                self._store.set_state(channel_id, context.organization_id,
                                      ConnectionState.DEGRADED, error.code)
                raise
        self._store.set_state(channel_id, context.organization_id, info.state, info.failure_code)
        if info.phone_number is not None:
            self._store.set_phone(channel_id, context.organization_id, info.phone_number)
        return self._channel(context, channel_id)

    def refresh_status(self, context: TenantContext, channel_id: str) -> Channel:
        self._require_manager(context)
        channel, provider = self._bound(context, channel_id)
        try:
            info = provider.get_connection_status(channel.external_instance_id)
        except ProviderError as error:
            if error.safe_to_retry:
                self._store.set_state(channel_id, context.organization_id,
                                      ConnectionState.DEGRADED, error.code)
                return self._channel(context, channel_id)
            raise
        self._store.set_state(channel_id, context.organization_id, info.state, info.failure_code)
        if provider.name == "evolution":
            self._store.set_phone(channel_id, context.organization_id, info.phone_number)
        return self._channel(context, channel_id)

    def pairing_qr(self, context: TenantContext, channel_id: str) -> PairingQr:
        """Transient: returned to the caller only, never stored or logged."""
        self._require_manager(context)
        channel, provider = self._bound(context, channel_id)
        reconnecting = channel.state is ConnectionState.DISCONNECTED
        if reconnecting and provider.name != "evolution":
            raise ProviderProtocolError("not_awaiting_pairing")
        if channel.state not in {ConnectionState.CONNECTING, ConnectionState.AWAITING_PAIRING,
                                 ConnectionState.DEGRADED, ConnectionState.DISCONNECTED}:
            raise ProviderProtocolError("not_awaiting_pairing")
        if reconnecting:
            # Reserve the channel's unique live slot before the remote connect call.
            self._store.set_state(channel_id, context.organization_id,
                                  ConnectionState.CONNECTING, None)
        try:
            qr = provider.get_pairing_qr(channel.external_instance_id)
        except ProviderError as error:
            if reconnecting and not error.safe_to_retry:
                self._store.set_state(channel_id, context.organization_id,
                                      ConnectionState.DEGRADED, error.code)
            raise
        self._store.set_state(channel_id, context.organization_id,
                              ConnectionState.AWAITING_PAIRING, None)
        self._store.record_pairing_requested(channel_id, context.organization_id)
        return qr

    def disconnect(self, context: TenantContext, channel_id: str) -> Channel:
        self._require_manager(context)
        channel = self._channel(context, channel_id)
        provider = self._provider_resolver.resolve(channel.provider)
        if channel.simulated != provider.capabilities.simulated:
            raise ChannelProviderMismatch()
        state = provider.disconnect(channel.external_instance_id).state
        self._store.set_state(channel_id, context.organization_id, state, None)
        if provider.name == "evolution":
            self._store.set_phone(channel_id, context.organization_id, None)
        return self._channel(context, channel_id)

    def set_sending_paused(self, context: TenantContext, channel_id: str,
                           paused: bool) -> Channel:
        self._require_manager(context)
        self._channel(context, channel_id)
        self._store.set_sending_paused(channel_id, context.organization_id, paused)
        return self._channel(context, channel_id)

    # -- sending ---------------------------------------------------------------------------
    def _fingerprints(self, *args: str) -> tuple[str, list[str]]:
        if not self._secrets:
            raise SendRefused("idempotency_unavailable")  # fail closed without a secret
        values = [request_fingerprint(secret, *args) for secret in self._secrets]
        return values[0], values[1:]

    def _authorized(self, provider: WhatsAppProvider, context: TenantContext, person_id: str,
                    purpose: str, kind: str) -> str:
        """Destination number or a refusal. The official API adds the 24 h window (free text)."""
        assert self._recipients is not None
        if provider.name == "cloud":
            check = getattr(self._recipients, "cloud_authorization", None)
            if check is None:
                raise SendRefused("recipient_policy_unavailable")
            number, reason = check(context.organization_id, person_id, purpose, kind)
            if number is None:
                raise SendRefused("outside_window" if reason == "fora_da_janela"
                                  else "recipient_not_authorized")
            return str(number)
        number = self._recipients.authorized_number(context.organization_id, person_id, purpose)
        if number is None:
            raise SendRefused("recipient_not_authorized")
        return number

    def send_text(self, context: TenantContext, channel_id: str, person_id: str, text: str,
                  idempotency_key: str, purpose: str = "comunicados") -> MessageRecord:
        """One authorized, single message. No bulk, no campaigns, no autonomous callers."""
        self._require_manager(context)
        if not (1 <= len(text) <= 4096):
            raise SendRefused("invalid_text")
        if not 8 <= len(idempotency_key) <= 120:
            raise SendRefused("invalid_idempotency_key")
        if purpose not in PURPOSES:
            raise SendRefused("invalid_purpose")
        try:
            channel, provider = self._bound(context, channel_id)
        except ChannelProviderMismatch:
            raise SendRefused("provider_mismatch") from None
        if provider.name == "evolution" and not self._evolution_single_send_enabled:
            raise SendRefused("single_send_disabled")
        if channel.state is not ConnectionState.CONNECTED:
            raise SendRefused("channel_not_connected")
        if channel.sending_paused:
            raise SendRefused("sending_paused")
        if self._recipients is None:
            raise SendRefused("recipient_policy_unavailable")  # fail closed
        number = self._authorized(provider, context, person_id, purpose, "livre")
        fingerprint, alternates = self._fingerprints(
            context.organization_id, channel_id, person_id, purpose, text)
        record = self._store.message_begin(
            channel_id, context.organization_id, idempotency_key, person_id, purpose, len(text),
            fingerprint, alternates)
        if record.conflict:
            raise IdempotencyConflict()
        if not record.created:
            return record  # same request again: never send twice
        return self._deliver(
            context, channel_id, record, lambda: provider.send_text(
                channel.external_instance_id, number, text))

    def _deliver(self, context: TenantContext, channel_id: str, record: MessageRecord,
                 call: Callable[[], Any]) -> MessageRecord:
        try:
            outcome = call()
            state, external, failure = (outcome.state, outcome.external_message_id,
                                        outcome.failure_code)
        except ProviderTimeout as error:
            # It may have been sent: no retry, resolved only by a later receipt.
            state, external, failure = MessageState.DELIVERY_UNKNOWN, None, error.code
        except ProviderError as error:
            state, external, failure = MessageState.FAILED, None, error.code
        try:
            self._store.message_result(record.id, context.organization_id, state, external,
                                       failure)
        except Exception:  # noqa: BLE001 - the provider already acted; never report a failure
            # Left in 'processing': reconcile_stuck() turns it into delivery_unknown, and a
            # real receipt can still resolve it. Never resent (same idempotency key).
            logger.error("whatsapp_channel_result_not_persisted",
                         extra={"channel_id": channel_id, "state": state.value})
            return MessageRecord(record.id, MessageState.PROCESSING, True)
        logger.info("whatsapp_channel_send", extra={
            "channel_id": channel_id, "state": state.value, "failure": failure})
        return MessageRecord(record.id, state, True, False, failure)

    # -- approved templates (Cloud API) -------------------------------------------------------
    def list_templates(self, context: TenantContext) -> list[dict[str, Any]]:
        self._require_manager(context)
        if self._templates is None:
            return []
        return self._templates.templates(context.organization_id)

    def send_template(self, context: TenantContext, channel_id: str, person_id: str,
                      template_id: str, texts: dict[str, str] | None,
                      idempotency_key: str) -> MessageRecord:
        """One approved template to one authorized person. The template's own purpose is the
        consent purpose; parameters are rendered by the database from the person's own tenant."""
        self._require_manager(context)
        if not 8 <= len(idempotency_key) <= 120:
            raise SendRefused("invalid_idempotency_key")
        try:
            channel, provider = self._bound(context, channel_id)
        except ChannelProviderMismatch:
            raise SendRefused("provider_mismatch") from None
        if provider.name == "evolution" and not self._evolution_single_send_enabled:
            raise SendRefused("single_send_disabled")
        send = getattr(provider, "send_template", None)
        if send is None or self._templates is None:
            raise SendRefused("templates_unavailable")
        if channel.state is not ConnectionState.CONNECTED:
            raise SendRefused("channel_not_connected")
        if channel.sending_paused:
            raise SendRefused("sending_paused")
        if self._recipients is None:
            raise SendRefused("recipient_policy_unavailable")
        rendered = self._templates.render(context.organization_id, person_id, template_id, texts)
        if rendered is None or rendered.get("purpose") not in PURPOSES:
            raise SendRefused("template_not_available")
        purpose = str(rendered["purpose"])
        number = self._authorized(provider, context, person_id, purpose, "modelo")
        canonical = json.dumps([template_id, rendered["parameters"]], ensure_ascii=False)
        fingerprint, alternates = self._fingerprints(
            context.organization_id, channel_id, person_id, purpose, canonical, "send_template")
        record = self._store.message_begin(
            channel_id, context.organization_id, idempotency_key, person_id, purpose,
            int(rendered.get("renderedLength") or 1), fingerprint, alternates)
        if record.conflict:
            raise IdempotencyConflict()
        if not record.created:
            return record
        return self._deliver(context, channel_id, record, lambda: send(
            channel.external_instance_id, number, str(rendered["name"]),
            str(rendered["language"]), list(rendered["parameters"])))

    def reconcile_stuck(self, window_seconds: int = 900) -> int:
        """Maintenance entry point: messages still in 'processing' after the window become
        delivery_unknown. Batch-limited and safe against concurrent receipts; never resends."""
        return self._store.reconcile(window_seconds)

    # -- events ------------------------------------------------------------------------------
    def ingest_event(self, provider_name: str, payload: object) -> str:
        """Provider-authenticated payload -> normalized, deduplicated, ordered state.

        The tenant is resolved from the stored channel for the external instance id; the
        payload cannot name an organization.
        """
        try:
            provider = self._provider(provider_name)
            many = getattr(provider, "normalize_events", None)   # Meta batches several events
            events = many(payload) if many is not None else [provider.normalize_event(payload)]
        except ProviderProtocolError:
            return "invalid"
        except ProviderDisabled:
            return "disabled"
        results = [self._store.ingest(e) for e in events if e.type is not EventType.IGNORED]
        if not results:
            return "ignored"
        return "processed" if "processed" in results else results[0]

    # -- simulation (development and test only) ---------------------------------------------
    def simulate(self, context: TenantContext, channel_id: str, kind: str,
                 message_id: str | None = None, event_id: str | None = None,
                 failure_code: str = "simulated_failure") -> str:
        """Drive a *simulated* channel through the same normalize/dedup/persist path as a
        provider webhook. Refused unless the flag is on in dev/test and the channel is a
        mock one; real channels can never be touched."""
        if not self._simulation_enabled:
            raise SimulationDisabled()
        self._require_manager(context)
        if kind not in SIMULATION_KINDS:
            raise SendRefused("invalid_simulation")
        # Reject real channels before resolving any transport. Simulation is specifically
        # a Mock operation; a disabled real provider must not change this contract or run.
        channel = self._channel(context, channel_id)
        if not channel.simulated:
            raise ChannelProviderMismatch()
        provider = self._provider(channel.provider)
        if not provider.capabilities.simulated:
            raise ChannelProviderMismatch()
        if event_id is not None and not _EVENT_ID.fullmatch(event_id):
            raise SendRefused("invalid_simulation")
        eid = event_id or f"sim-{kind}-{uuid.uuid4().hex[:16]}"
        # A few seconds ahead absorbs clock skew; the database clamps it to its own now().
        at = (self._clock() + timedelta(seconds=5)).isoformat()
        ext = channel.external_instance_id
        mock: Any = provider
        if kind == "complete_pairing":
            if channel.state is not ConnectionState.AWAITING_PAIRING:
                raise SendRefused("not_awaiting_pairing")
            mock.set_state(ext, ConnectionState.CONNECTED)
            payload = mock.event("connection", ext, eid, state="connected")
        elif kind == "inbound":
            payload = mock.event("inbound", ext, eid, sender="5500000000000")
        else:
            if not message_id:
                raise SendRefused("invalid_simulation")
            ref = self._store.message_ref(message_id, channel_id, context.organization_id)
            if ref is None or not ref.get("externalMessageId"):
                raise SendRefused("message_not_found")
            state = {"delivered": "delivered", "read": "read", "failed": "failed"}[kind]
            payload = mock.event("receipt", ext, eid, message_id=ref["externalMessageId"],
                                 state=state, failure_code=failure_code)
        payload["at"] = at
        return self.ingest_event("mock", payload)


def valid_webhook_secret(provided: str | None, expected: str | None) -> bool:
    """Evolution 2.3.8 offers no HMAC: a shared secret header is the only available proof."""
    if not provided or not expected or len(expected) < 32:
        return False
    return hmac.compare_digest(provided.encode(), expected.encode())
