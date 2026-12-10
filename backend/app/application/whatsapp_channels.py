"""Central, authorized WhatsApp communication service (provider-neutral).

The only entry point for connections and sends. Controllers, automations and the Connect
AI must call it; none of them may talk to a provider directly. Real traffic stays off:
provider selection is fail-closed and nothing here schedules or broadcasts anything.
"""
from __future__ import annotations

import hmac
import logging
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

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


class ChannelAccessDenied(PermissionError):
    """Unknown channel or another organization's channel: indistinguishable on purpose."""


@dataclass(frozen=True, slots=True)
class Channel:
    id: str
    organization_id: str
    provider: str
    external_instance_id: str
    state: ConnectionState
    simulated: bool


@dataclass(frozen=True, slots=True)
class MessageRecord:
    id: str
    state: MessageState
    created: bool


class ChannelStore(Protocol):
    def register(self, organization_id: str, provider: str, external_id: str) -> str: ...

    def get(self, channel_id: str, organization_id: str) -> Channel | None: ...

    def set_state(self, channel_id: str, organization_id: str, state: ConnectionState,
                  failure_code: str | None) -> None: ...

    def message_begin(self, channel_id: str, organization_id: str, idempotency_key: str,
                      person_id: str | None) -> MessageRecord: ...

    def message_result(self, message_id: str, organization_id: str, state: MessageState,
                       external_message_id: str | None, failure_code: str | None) -> None: ...

    def ingest(self, event: NormalizedEvent) -> str: ...


class RecipientPolicy(Protocol):
    """Consent, purpose and opt-out. Returns the destination number only when the person
    may be contacted by this organization; ``None`` refuses. Never trusts the client."""

    def authorized_number(self, organization_id: str, person_id: str) -> str | None: ...


class SendRefused(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class ChannelService:
    def __init__(self, provider_factory: Callable[[], WhatsAppProvider], store: ChannelStore,
                 recipients: RecipientPolicy | None = None,
                 new_instance_id: Callable[[], str] | None = None) -> None:
        self._provider_factory = provider_factory
        self._store = store
        self._recipients = recipients
        self._new_instance_id = new_instance_id or (lambda: f"s23-{secrets.token_hex(12)}")

    # -- helpers ---------------------------------------------------------------------------
    def _provider(self) -> WhatsAppProvider:
        return self._provider_factory()  # raises ProviderDisabled/ConfigurationError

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

    # -- connections -----------------------------------------------------------------------
    def create_channel(self, context: TenantContext) -> Channel:
        self._require_manager(context)
        provider = self._provider()
        # The external id is generated here: users never choose provider identifiers.
        external_id = self._new_instance_id()
        channel_id = self._store.register(context.organization_id, provider.name, external_id)
        try:
            info = provider.create_connection(external_id)
        except ProviderError as error:
            self._store.set_state(channel_id, context.organization_id, ConnectionState.FAILED,
                                  error.code)
            raise
        self._store.set_state(channel_id, context.organization_id, info.state, info.failure_code)
        return self._channel(context, channel_id)

    def refresh_status(self, context: TenantContext, channel_id: str) -> Channel:
        self._require_manager(context)
        channel = self._channel(context, channel_id)
        try:
            info = self._provider().get_connection_status(channel.external_instance_id)
        except ProviderError as error:
            if error.safe_to_retry:
                self._store.set_state(channel_id, context.organization_id,
                                      ConnectionState.DEGRADED, error.code)
                return self._channel(context, channel_id)
            raise
        self._store.set_state(channel_id, context.organization_id, info.state, info.failure_code)
        return self._channel(context, channel_id)

    def pairing_qr(self, context: TenantContext, channel_id: str) -> PairingQr:
        """Transient: returned to the caller only, never stored or logged."""
        self._require_manager(context)
        channel = self._channel(context, channel_id)
        return self._provider().get_pairing_qr(channel.external_instance_id)

    def disconnect(self, context: TenantContext, channel_id: str) -> Channel:
        self._require_manager(context)
        channel = self._channel(context, channel_id)
        info = self._provider().disconnect(channel.external_instance_id)
        self._store.set_state(channel_id, context.organization_id, info.state, None)
        return self._channel(context, channel_id)

    # -- sending ---------------------------------------------------------------------------
    def send_text(self, context: TenantContext, channel_id: str, person_id: str, text: str,
                  idempotency_key: str) -> MessageRecord:
        """One authorized, single message. No bulk, no campaigns, no autonomous callers."""
        self._require_manager(context)
        if not (1 <= len(text) <= 4096):
            raise SendRefused("invalid_text")
        if not 8 <= len(idempotency_key) <= 120:
            raise SendRefused("invalid_idempotency_key")
        channel = self._channel(context, channel_id)
        provider = self._provider()
        if channel.provider != provider.name:
            raise SendRefused("provider_mismatch")
        if channel.state is not ConnectionState.CONNECTED:
            raise SendRefused("channel_not_connected")
        if self._recipients is None:
            raise SendRefused("recipient_policy_unavailable")  # fail closed
        number = self._recipients.authorized_number(context.organization_id, person_id)
        if number is None:
            raise SendRefused("recipient_not_authorized")
        record = self._store.message_begin(
            channel_id, context.organization_id, idempotency_key, person_id)
        if not record.created:
            return record  # same request again: never send twice
        try:
            outcome = provider.send_text(channel.external_instance_id, number, text)
            state, external, failure = (outcome.state, outcome.external_message_id,
                                        outcome.failure_code)
        except ProviderTimeout as error:
            # It may have been sent: no retry, resolved only by a later receipt.
            state, external, failure = MessageState.DELIVERY_UNKNOWN, None, error.code
        except ProviderError as error:
            state, external, failure = MessageState.FAILED, None, error.code
        self._store.message_result(record.id, context.organization_id, state, external, failure)
        logger.info("whatsapp_channel_send", extra={
            "channel_id": channel_id, "state": state.value, "failure": failure})
        return MessageRecord(record.id, state, True)

    # -- events ------------------------------------------------------------------------------
    def ingest_event(self, payload: object) -> str:
        """Provider-authenticated payload -> normalized, deduplicated, ordered state.

        The tenant is resolved from the stored channel for the external instance id; the
        payload cannot name an organization.
        """
        try:
            event = self._provider().normalize_event(payload)
        except ProviderProtocolError:
            return "invalid"
        except ProviderDisabled:
            return "disabled"
        if event.type is EventType.IGNORED:
            return "ignored"
        return self._store.ingest(event)


def valid_webhook_secret(provided: str | None, expected: str | None) -> bool:
    """Evolution 2.3.8 offers no HMAC: a shared secret header is the only available proof."""
    if not provided or not expected or len(expected) < 32:
        return False
    return hmac.compare_digest(provided.encode(), expected.encode())
