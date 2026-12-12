"""Simulated provider whose state lives in PostgreSQL, so it is the same across requests,
workers and restarts. Same contract as the in-memory mock; refused outside dev/test."""
from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Protocol

from app.domain.whatsapp_provider import (
    ConnectionInfo,
    ConnectionState,
    MessageState,
    PairingQr,
    ProviderError,
    ProviderNotFound,
    ProviderProtocolError,
    ProviderUnavailable,
    SendOutcome,
)
from app.infrastructure.whatsapp import WhatsAppUnavailable
from app.infrastructure.whatsapp_providers.mock import MockWhatsAppProvider


class MockStateStore(Protocol):
    def create(self, external_id: str) -> ConnectionState | None: ...

    def state(self, external_id: str) -> ConnectionState | None: ...

    def set_state(self, external_id: str, state: ConnectionState) -> bool: ...

    def pairing(self, external_id: str) -> tuple[str, datetime] | None: ...

    def next_message(self, external_id: str) -> str | None: ...


class PersistentMockProvider(MockWhatsAppProvider):
    def __init__(self, environment: str, state: MockStateStore,
                 clock: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
        super().__init__(environment, clock)
        self._store = state

    def _run(self, operation: str, call: Callable[[], object]) -> object:
        self._guard(operation)
        try:
            return call()
        except WhatsAppUnavailable:
            raise ProviderUnavailable() from None

    def _known(self, external_id: str) -> ConnectionState:
        state = self._run("state", lambda: self._store.state(external_id))
        if not isinstance(state, ConnectionState):
            raise ProviderNotFound()
        return state

    def create_connection(self, external_id: str) -> ConnectionInfo:
        state = self._run("create_connection", lambda: self._store.create(external_id))
        if not isinstance(state, ConnectionState):
            raise ProviderNotFound()          # not a simulated channel: never created
        return ConnectionInfo(external_id, state)

    def get_connection_status(self, external_id: str) -> ConnectionInfo:
        self._guard("get_connection_status")
        return ConnectionInfo(external_id, self._known(external_id))

    def get_pairing_qr(self, external_id: str) -> PairingQr:
        self._guard("get_pairing_qr")
        self._known(external_id)
        found = self._run("pairing", lambda: self._store.pairing(external_id))
        if not isinstance(found, tuple):
            raise ProviderProtocolError("not_awaiting_pairing")
        return PairingQr(found[0], simulated=True, expires_at=found[1])

    def disconnect(self, external_id: str) -> ConnectionInfo:
        self._guard("disconnect")
        self._known(external_id)
        self._run("disconnect", lambda: self._store.set_state(
            external_id, ConnectionState.DISCONNECTED))
        return ConnectionInfo(external_id, ConnectionState.DISCONNECTED)

    def send_text(self, external_id: str, recipient: str, text: str) -> SendOutcome:
        self._guard("send_text")
        self._known(external_id)
        message_id = self._run("send_text", lambda: self._store.next_message(external_id))
        if not isinstance(message_id, str):
            return SendOutcome(MessageState.FAILED, failure_code="not_connected")
        return SendOutcome(MessageState.ACCEPTED, external_message_id=message_id)

    def set_state(self, external_id: str, state: ConnectionState) -> None:
        self._known(external_id)
        try:
            self._store.set_state(external_id, state)
        except WhatsAppUnavailable:
            raise ProviderUnavailable() from None

    def health_check(self) -> bool:
        return self.available


__all__ = ["MockStateStore", "PersistentMockProvider", "ProviderError"]
