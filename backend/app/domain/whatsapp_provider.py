"""Provider-neutral WhatsApp contract. Business rules depend only on this module.

Nothing here knows an Evolution, Meta or mock wire format. HTTP acceptance of a
request is never delivery: ``accepted`` only means the provider took the message.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Protocol


class ConnectionState(StrEnum):
    DISCONNECTED = "disconnected"
    CONNECTING = "connecting"
    AWAITING_PAIRING = "awaiting_pairing"
    CONNECTED = "connected"
    DEGRADED = "degraded"
    FAILED = "failed"


class MessageState(StrEnum):
    PENDING = "pending"
    PROCESSING = "processing"
    ACCEPTED = "accepted"
    SENT = "sent"
    DELIVERED = "delivered"
    READ = "read"
    FAILED = "failed"
    DELIVERY_UNKNOWN = "delivery_unknown"
    CANCELLED = "cancelled"


class EventType(StrEnum):
    CONNECTION_UPDATE = "connection_update"
    MESSAGE_STATUS = "message_status"
    MESSAGE_INBOUND = "message_inbound"
    PAIRING_UPDATE = "pairing_update"
    IGNORED = "ignored"


# Forward progress of an outbound message. Receipts can arrive out of order, so a
# state only moves to a higher rank; terminal failures never overwrite a receipt.
_RANK = {
    MessageState.PENDING: 0, MessageState.PROCESSING: 1, MessageState.ACCEPTED: 2,
    MessageState.SENT: 3, MessageState.DELIVERED: 4, MessageState.READ: 5,
}
_TERMINAL = {MessageState.FAILED, MessageState.CANCELLED, MessageState.DELIVERY_UNKNOWN}


def advance_message_state(current: MessageState, incoming: MessageState) -> MessageState:
    """Return the state to keep after ``incoming`` arrives (idempotent, order-safe)."""
    if current in _TERMINAL:
        # An uncertain outcome can be resolved by a later real receipt, nothing else.
        if current is MessageState.DELIVERY_UNKNOWN and incoming in _RANK:
            return incoming if _RANK[incoming] >= _RANK[MessageState.SENT] else current
        return current
    if incoming in _TERMINAL:
        # A delivered or read message is not failed by a late error event.
        return current if _RANK[current] >= _RANK[MessageState.DELIVERED] else incoming
    return incoming if _RANK[incoming] > _RANK[current] else current


@dataclass(frozen=True, slots=True)
class Capabilities:
    qr_pairing: bool
    delivery_receipts: bool
    # Unofficial transports (Baileys) can be banned by WhatsApp: surfaced to the product.
    official_api: bool
    simulated: bool
    # The provider can attach a custom header we choose to its webhooks.
    webhook_shared_secret_header: bool


@dataclass(frozen=True, slots=True)
class ConnectionInfo:
    external_id: str
    state: ConnectionState
    failure_code: str | None = None
    phone_number: str | None = None


@dataclass(frozen=True, slots=True)
class PairingQr:
    """``simulated`` payloads are demonstrations and are never real credentials."""
    payload: str
    simulated: bool
    expires_at: datetime | None = None


@dataclass(frozen=True, slots=True)
class SendOutcome:
    state: MessageState
    external_message_id: str | None = None
    failure_code: str | None = None


@dataclass(frozen=True, slots=True)
class NormalizedEvent:
    provider: str
    external_instance_id: str
    # Provider event or message identity; combined with the type into ``dedup_key``.
    external_event_id: str
    type: EventType
    occurred_at: datetime
    connection_state: ConnectionState | None = None
    external_message_id: str | None = None
    message_state: MessageState | None = None
    failure_code: str | None = None
    # Minimized inbound data: no body, no contact list, no history.
    sender_ref: str | None = None
    # A short inbound text, kept in memory only to recognise opt-out keywords; never stored.
    keyword: str | None = None

    @property
    def dedup_key(self) -> str:
        return f"{self.provider}:{self.external_instance_id}:{self.type.value}:" \
               f"{self.external_event_id}"


class ProviderError(Exception):
    """Base domain error. ``code`` is stable and safe to log; no wire detail."""
    code = "provider_error"
    # True only when the provider certainly did not act, so repeating is safe.
    safe_to_retry = False

    def __init__(self, code: str | None = None) -> None:
        super().__init__(code or self.code)
        if code:
            self.code = code


class ProviderDisabled(ProviderError):
    code = "provider_disabled"


class ProviderConfigurationError(ProviderError):
    code = "provider_misconfigured"


class ProviderUnavailable(ProviderError):
    """Could not reach the provider: nothing was sent."""
    code = "provider_unavailable"
    safe_to_retry = True


class ProviderTimeout(ProviderError):
    """No answer: the provider may have acted. Never retry a send blindly."""
    code = "provider_timeout"


class ProviderAuthError(ProviderError):
    code = "provider_auth_failed"


class ProviderRateLimited(ProviderError):
    code = "provider_rate_limited"
    safe_to_retry = True


class ProviderRejected(ProviderError):
    code = "provider_rejected"


class ProviderNotFound(ProviderError):
    code = "provider_not_found"


class ProviderProtocolError(ProviderError):
    """The answer was not the expected shape; the effect on the provider is unknown."""
    code = "provider_invalid_response"


class WhatsAppProvider(Protocol):
    name: str
    capabilities: Capabilities

    def create_connection(self, external_id: str) -> ConnectionInfo: ...

    def get_connection_status(self, external_id: str) -> ConnectionInfo: ...

    def get_pairing_qr(self, external_id: str) -> PairingQr: ...

    def disconnect(self, external_id: str) -> ConnectionInfo: ...

    def send_text(self, external_id: str, recipient: str, text: str) -> SendOutcome: ...

    def normalize_event(self, payload: object) -> NormalizedEvent: ...

    def health_check(self) -> bool: ...
