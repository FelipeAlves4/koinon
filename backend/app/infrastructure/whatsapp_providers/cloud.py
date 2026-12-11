"""Meta WhatsApp Cloud API as a provider of the Communication Center (official API).

Reuses the Sprint 03 transport (``CloudWhatsAppProvider``: graph.facebook.com only, no redirects)
and credential cipher. The token is decrypted here, in the backend, for one call and never leaves
it: not to the browser, not to logs, not to the database in clear. The channel's external id is
the number id (``phone_number_id``) configured by the operator for the organization; the
organization of an incoming event is always the one stored for that number.
"""
from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Protocol

from app.application.whatsapp import SendResult
from app.domain.whatsapp_provider import (
    Capabilities,
    ConnectionInfo,
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
    PairingQr,
    ProviderAuthError,
    ProviderConfigurationError,
    ProviderNotFound,
    ProviderProtocolError,
    ProviderRejected,
    ProviderTimeout,
    ProviderUnavailable,
    SendOutcome,
)
from app.infrastructure.whatsapp import CloudWhatsAppProvider, CredentialCipher

_STATUS = {"sent": MessageState.SENT, "delivered": MessageState.DELIVERED,
           "read": MessageState.READ, "failed": MessageState.FAILED}
_MAX_KEYWORD = 40


class CloudBinding(Protocol):
    """What the database knows about the organization's Cloud number (gateway functions)."""

    def connection(self, organization_id: str) -> dict[str, Any] | None: ...

    def credential(self, external_id: str) -> dict[str, Any] | None: ...


def _outcome(result: SendResult) -> SendOutcome:
    """Meta's acceptance is not delivery: ``accepted`` only means the API took the message."""
    if result.outcome == "accepted" and result.message_id:
        return SendOutcome(MessageState.ACCEPTED, result.message_id)
    code = (result.error_code or "unknown")[:40]
    if result.blocks_connection:
        raise ProviderAuthError(code)       # token, permission or account problem
    if result.outcome == "retry":
        raise ProviderUnavailable(code)     # Meta states it did not process the request
    if result.outcome == "uncertain":
        raise ProviderTimeout(code)         # may have been sent: never retried blindly
    raise ProviderRejected(code)


def _text(value: object, limit: int = 200) -> str | None:
    return value if isinstance(value, str) and 0 < len(value) <= limit else None


def _moment(value: object) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(str(value)), UTC)
    except (ValueError, OverflowError, OSError):
        return None


def _records(value: object) -> list[dict[str, Any]]:
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


class CloudChannelProvider:
    name = "cloud"
    capabilities = Capabilities(
        qr_pairing=False, delivery_receipts=True, official_api=True, simulated=False,
        webhook_shared_secret_header=False)

    def __init__(self, client: CloudWhatsAppProvider, cipher: CredentialCipher,
                 binding: CloudBinding) -> None:
        self._client = client
        self._cipher = cipher
        self._binding = binding

    # -- identity and credentials --------------------------------------------------------------
    def resolve_external_id(self, organization_id: str) -> str:
        """The organization's own configured number; users never choose provider identifiers."""
        row = self._binding.connection(organization_id)
        number = row.get("phoneNumberId") if isinstance(row, dict) else None
        if not isinstance(number, str) or not number:
            raise ProviderConfigurationError("cloud_not_configured")
        return number

    def _token(self, external_id: str) -> tuple[str, str]:
        row = self._binding.credential(external_id)
        if not isinstance(row, dict) or not row.get("ciphertext"):
            raise ProviderNotFound("cloud_not_configured")
        try:
            token = self._cipher.decrypt(
                str(row["ciphertext"]), str(row["organizationId"]), external_id)
        except (ValueError, KeyError):
            raise ProviderConfigurationError("credential_unreadable") from None
        return token, str(row.get("wabaId") or "")

    # -- provider contract -------------------------------------------------------------------
    def _verify(self, external_id: str) -> ConnectionInfo:
        token, waba = self._token(external_id)
        info = self._client.check(token, external_id, waba)
        if info.ok:
            return ConnectionInfo(external_id, ConnectionState.CONNECTED)
        code = (info.error_code or "check_failed")[:40]
        if code == "provider_unavailable":
            raise ProviderUnavailable(code)
        return ConnectionInfo(external_id, ConnectionState.FAILED, code)

    def create_connection(self, external_id: str) -> ConnectionInfo:
        return self._verify(external_id)

    def get_connection_status(self, external_id: str) -> ConnectionInfo:
        return self._verify(external_id)

    def get_pairing_qr(self, external_id: str) -> PairingQr:
        raise ProviderRejected("pairing_not_supported")

    def disconnect(self, external_id: str) -> ConnectionInfo:
        # Only the Salmo23 link: the token and the Meta account are managed by the operator.
        return ConnectionInfo(external_id, ConnectionState.DISCONNECTED)

    def send_text(self, external_id: str, recipient: str, text: str) -> SendOutcome:
        token, _ = self._token(external_id)
        return _outcome(self._client.send(token, {
            "phoneNumberId": external_id, "to": recipient, "kind": "livre", "text": text}))

    def send_template(self, external_id: str, recipient: str, name: str, language: str,
                      parameters: list[str]) -> SendOutcome:
        token, _ = self._token(external_id)
        return _outcome(self._client.send(token, {
            "phoneNumberId": external_id, "to": recipient, "kind": "modelo",
            "template": {"name": name, "language": language, "parameters": parameters}}))

    def health_check(self) -> bool:
        return True       # no local state; each call proves reachability by itself

    # -- webhook ---------------------------------------------------------------------------------
    def normalize_events(self, payload: object) -> list[NormalizedEvent]:
        """Meta batches many changes per call. The number id selects the stored channel (and so
        the organization); nothing else in the payload can name an organization."""
        if not isinstance(payload, dict) or payload.get("object") != "whatsapp_business_account":
            raise ProviderProtocolError()
        events: list[NormalizedEvent] = []
        for entry in _records(payload.get("entry")):
            for change in _records(entry.get("changes")):
                value = change.get("value")
                if change.get("field") != "messages" or not isinstance(value, dict):
                    continue
                metadata = value.get("metadata")
                number = _text(metadata.get("phone_number_id"), 64) if isinstance(
                    metadata, dict) else None
                if number is None:
                    continue
                for status in _records(value.get("statuses")):
                    message_id, state = _text(status.get("id")), _STATUS.get(
                        str(status.get("status")))
                    occurred = _moment(status.get("timestamp"))
                    if message_id is None or state is None or occurred is None:
                        continue
                    errors = _records(status.get("errors"))
                    code = str(errors[0].get("code"))[:20] if errors else None
                    events.append(NormalizedEvent(
                        provider=self.name, external_instance_id=number,
                        external_event_id=f"{message_id}:{state.value}",
                        type=EventType.MESSAGE_STATUS, occurred_at=occurred,
                        external_message_id=message_id, message_state=state,
                        failure_code=code if state is MessageState.FAILED else None))
                for message in _records(value.get("messages")):
                    message_id, sender = _text(message.get("id")), _text(message.get("from"), 20)
                    occurred = _moment(message.get("timestamp"))
                    if message_id is None or sender is None or occurred is None:
                        continue
                    body, button = message.get("text"), message.get("button")
                    keyword = _text(body.get("body"), _MAX_KEYWORD) if isinstance(
                        body, dict) else None
                    if keyword is None and isinstance(button, dict):
                        keyword = _text(button.get("text"), _MAX_KEYWORD)
                    events.append(NormalizedEvent(
                        provider=self.name, external_instance_id=number,
                        external_event_id=message_id, type=EventType.MESSAGE_INBOUND,
                        occurred_at=occurred, external_message_id=message_id,
                        sender_ref=sender, keyword=keyword))
        return events

    def normalize_event(self, payload: object) -> NormalizedEvent:
        events = self.normalize_events(payload)
        if events:
            return events[0]
        return NormalizedEvent(
            provider=self.name, external_instance_id="none", external_event_id="ignored",
            type=EventType.IGNORED, occurred_at=datetime.now(UTC))
