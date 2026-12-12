"""Deterministic simulated provider. Never opens a socket; never sends anything real."""
from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from app.domain.whatsapp_provider import (
    Capabilities,
    ConnectionInfo,
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
    PairingQr,
    ProviderConfigurationError,
    ProviderError,
    ProviderNotFound,
    ProviderProtocolError,
    ProviderUnavailable,
    SendOutcome,
)

MOCK_ENVIRONMENTS = frozenset({"development", "test"})
QR_DEMO_PAYLOAD = "SALMO23-SIMULATED-QR-DEMO-NOT-A-PAIRING-CREDENTIAL"
SIMULATED_PREFIX = "mock."


class MockWhatsAppProvider:
    name = "mock"
    capabilities = Capabilities(
        qr_pairing=True, delivery_receipts=True, official_api=False, simulated=True,
        webhook_shared_secret_header=False)

    def __init__(self, environment: str,
                 clock: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
        # Impossible to build outside development/test, so it cannot be enabled by
        # accident in staging or production.
        if environment not in MOCK_ENVIRONMENTS:
            raise ProviderConfigurationError("mock_not_allowed_in_environment")
        self._clock = clock
        self._states: dict[str, ConnectionState] = {}
        self._sequence = 0
        self._failures: dict[str, list[ProviderError]] = {}
        self.sent: list[tuple[str, str, str]] = []
        self.available = True

    # --- scripting for tests and demonstrations -------------------------------------
    def fail_next(self, operation: str, error: ProviderError) -> None:
        self._failures.setdefault(operation, []).append(error)

    def _guard(self, operation: str) -> None:
        queued = self._failures.get(operation)
        if queued:
            raise queued.pop(0)
        if not self.available:
            raise ProviderUnavailable()

    def _known(self, external_id: str) -> ConnectionState:
        state = self._states.get(external_id)
        if state is None:
            raise ProviderNotFound()
        return state

    def set_state(self, external_id: str, state: ConnectionState) -> None:
        self._known(external_id)
        self._states[external_id] = state

    def _next_id(self, prefix: str) -> str:
        self._sequence += 1
        return f"{SIMULATED_PREFIX}{prefix}.{self._sequence:06d}"

    # --- provider contract -------------------------------------------------------------
    def create_connection(self, external_id: str) -> ConnectionInfo:
        self._guard("create_connection")
        self._states.setdefault(external_id, ConnectionState.AWAITING_PAIRING)
        return ConnectionInfo(external_id, self._states[external_id])

    def get_connection_status(self, external_id: str) -> ConnectionInfo:
        self._guard("get_connection_status")
        return ConnectionInfo(external_id, self._known(external_id))

    def get_pairing_qr(self, external_id: str) -> PairingQr:
        self._guard("get_pairing_qr")
        if self._known(external_id) is not ConnectionState.AWAITING_PAIRING:
            raise ProviderProtocolError("not_awaiting_pairing")
        return PairingQr(QR_DEMO_PAYLOAD, simulated=True,
                         expires_at=self._clock() + timedelta(seconds=60))

    def disconnect(self, external_id: str) -> ConnectionInfo:
        self._guard("disconnect")
        self._known(external_id)
        self._states[external_id] = ConnectionState.DISCONNECTED
        return ConnectionInfo(external_id, ConnectionState.DISCONNECTED)

    def send_text(self, external_id: str, recipient: str, text: str) -> SendOutcome:
        self._guard("send_text")
        if self._known(external_id) is not ConnectionState.CONNECTED:
            return SendOutcome(MessageState.FAILED, failure_code="not_connected")
        self.sent.append((external_id, recipient, text))
        return SendOutcome(MessageState.ACCEPTED, external_message_id=self._next_id("msg"))

    def health_check(self) -> bool:
        return self.available

    # --- inbound simulation --------------------------------------------------------------
    def event(self, kind: str, external_id: str, event_id: str,
              **fields: object) -> dict[str, object]:
        """Build a mock webhook payload (what a test posts to the ingestion service)."""
        return {"kind": kind, "instance": external_id, "event_id": event_id,
                "at": self._clock().isoformat(), **fields}

    def normalize_event(self, payload: object) -> NormalizedEvent:
        if not isinstance(payload, dict):
            raise ProviderProtocolError()
        kind, instance, event_id = (payload.get("kind"), payload.get("instance"),
                                    payload.get("event_id"))
        if not (isinstance(kind, str) and isinstance(instance, str)
                and isinstance(event_id, str) and event_id):
            raise ProviderProtocolError()
        try:
            at = datetime.fromisoformat(str(payload.get("at")))
        except ValueError as error:
            raise ProviderProtocolError() from error
        if at.tzinfo is None:
            raise ProviderProtocolError()
        base = {"provider": self.name, "external_instance_id": instance,
                "external_event_id": event_id, "occurred_at": at}
        if kind == "connection":
            try:
                state = ConnectionState(str(payload.get("state")))
            except ValueError as error:
                raise ProviderProtocolError() from error
            return NormalizedEvent(type=EventType.CONNECTION_UPDATE, connection_state=state,
                                   failure_code=_code(payload), **base)  # type: ignore[arg-type]
        if kind == "receipt":
            message_id = payload.get("message_id")
            try:
                message_state = MessageState(str(payload.get("state")))
            except ValueError as error:
                raise ProviderProtocolError() from error
            if not isinstance(message_id, str):
                raise ProviderProtocolError()
            return NormalizedEvent(type=EventType.MESSAGE_STATUS, external_message_id=message_id,
                                   message_state=message_state, failure_code=_code(payload),
                                   **base)  # type: ignore[arg-type]
        if kind == "inbound":
            sender = payload.get("sender")
            if not isinstance(sender, str):
                raise ProviderProtocolError()
            return NormalizedEvent(type=EventType.MESSAGE_INBOUND, sender_ref=sender,
                                   external_message_id=event_id, **base)  # type: ignore[arg-type]
        return NormalizedEvent(type=EventType.IGNORED, **base)  # type: ignore[arg-type]


def _code(payload: dict[str, object]) -> str | None:
    value = payload.get("failure_code")
    return value[:40] if isinstance(value, str) else None
