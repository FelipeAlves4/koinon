"""Evolution API 2.3.8 adapter (unofficial Baileys transport).

Contract checked statically against the 2.3.8 source (see docs/design/whatsapp-foundation-01b.md
and tests/fixtures/evolution_2_3_8): routes, ``apikey`` header, request bodies, the
``instance.state`` values open/connecting/close, the ``connect`` QR object
(``code``, ``pairingCode``, ``base64``, ``count``), the 201 send response (``key.id``), the
webhook envelope (``event``, ``instance``, ``data``, ``date_time``, ``apikey``) and the
MESSAGES_UPDATE status names. This is NOT homologation: nothing here was observed on a real
instance. Evolution has no HMAC; webhook authenticity can only be a shared secret header.
The webhook body carries the instance ``apikey``: payloads must never be logged.
The API key is read server-side only; it never appears in errors, logs or ``repr``.
"""
from __future__ import annotations

import ipaddress
import json
import logging
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from http.client import HTTPConnection, HTTPException, HTTPSConnection
from typing import Any, Protocol
from urllib.parse import quote, urlsplit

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
    ProviderRateLimited,
    ProviderRejected,
    ProviderTimeout,
    ProviderUnavailable,
    SendOutcome,
)

logger = logging.getLogger("koinon.audit")

_INSTANCE = re.compile(r"[A-Za-z0-9_-]{3,64}")
_RECIPIENT = re.compile(r"[0-9]{8,15}")
_MAX_RESPONSE = 1_048_576
WEBHOOK_EVENTS = ("CONNECTION_UPDATE", "MESSAGES_UPSERT", "MESSAGES_UPDATE", "QRCODE_UPDATED")
INTEGRATION = "WHATSAPP-BAILEYS"
CREATE_TIMEOUT_SECONDS = 30.0
PAIRING_QR_LEASE_SECONDS = 60


@dataclass(frozen=True, slots=True)
class HttpResponse:
    status: int
    body: bytes


class TransportConnectError(Exception):
    """Nothing left this process."""


class TransportTimeout(Exception):
    """The request may have reached the server."""


class HttpTransport(Protocol):
    def request(self, method: str, url: str, headers: Mapping[str, str],
                body: bytes | None, timeout: float) -> HttpResponse: ...


class UrllibTransport:
    """http.client transport: no redirects, capped body, fixed destination per call."""

    def request(self, method: str, url: str, headers: Mapping[str, str],
                body: bytes | None, timeout: float) -> HttpResponse:
        parts = urlsplit(url)
        factory = HTTPSConnection if parts.scheme == "https" else HTTPConnection
        connection = factory(parts.hostname or "", parts.port, timeout=timeout)
        try:
            try:
                connection.connect()
            except TimeoutError as error:
                raise TransportConnectError() from error
            except (OSError, HTTPException) as error:
                raise TransportConnectError() from error
            try:
                connection.request(method, parts.path or "/", body=body, headers=dict(headers))
                response = connection.getresponse()
                return HttpResponse(response.status, response.read(_MAX_RESPONSE))
            except TimeoutError as error:
                raise TransportTimeout() from error
            except (OSError, HTTPException) as error:
                raise TransportTimeout() from error
        finally:
            connection.close()


def validate_base_url(value: str, require_https_for_public: bool = True) -> str:
    """Operator-configured destination only; never a user-supplied URL (SSRF guard)."""
    parts = urlsplit(value.strip())
    host = parts.hostname
    if (parts.scheme not in {"http", "https"} or not host or parts.username or parts.password
            or parts.query or parts.fragment or parts.path not in {"", "/"}):
        raise ProviderConfigurationError("evolution_base_url_invalid")
    private = host in {"localhost"} or "." not in host  # single-label docker/service name
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if address is not None:
        # Link-local covers cloud metadata (169.254.169.254); unspecified/multicast are never valid.
        if address.is_link_local or address.is_unspecified or address.is_multicast:
            raise ProviderConfigurationError("evolution_base_url_forbidden_host")
        private = address.is_loopback or address.is_private
    if parts.scheme == "http" and require_https_for_public and not private:
        raise ProviderConfigurationError("evolution_base_url_requires_https")
    return f"{parts.scheme}://{parts.netloc}"


def _origin(value: str) -> str:
    parts = urlsplit(value.strip())
    if (parts.scheme not in {"http", "https"} or not parts.netloc or parts.path not in {"", "/"}
            or parts.query or parts.fragment or parts.username):
        raise ProviderConfigurationError("evolution_origin_invalid")
    return f"{parts.scheme}://{parts.netloc}"


class EvolutionProvider:
    name = "evolution"
    capabilities = Capabilities(
        qr_pairing=True, delivery_receipts=True, official_api=False, simulated=False,
        webhook_shared_secret_header=True)

    def __init__(self, base_url: str, api_key: str, origin: str, timeout_seconds: float = 10.0,
                 transport: HttpTransport | None = None, require_https_for_public: bool = True,
                 ) -> None:
        if not api_key or len(api_key) < 16:
            raise ProviderConfigurationError("evolution_api_key_missing")
        if not 0 < timeout_seconds <= 60:
            raise ProviderConfigurationError("evolution_timeout_invalid")
        self._base = validate_base_url(base_url, require_https_for_public)
        self._origin = _origin(origin)
        self._key = api_key
        self._timeout = timeout_seconds
        self._transport = transport or UrllibTransport()

    def __repr__(self) -> str:  # never exposes the key or the destination
        return "EvolutionProvider(<configured>)"

    # --- transport ---------------------------------------------------------------------
    def _call(self, method: str, path: str, body: dict[str, Any] | None = None,
              *, uncertain_on_failure: bool = False, expected: tuple[int, ...] = (200, 201),
              timeout: float | None = None) -> Any:
        headers = {"apikey": self._key, "Origin": self._origin, "Accept": "application/json"}
        raw: bytes | None = None
        if body is not None:
            raw = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        try:
            response = self._transport.request(method, f"{self._base}{path}", headers, raw,
                                               timeout or self._timeout)
        except TransportConnectError:
            logger.warning("evolution_unreachable", extra={"operation": path.split("/")[1]})
            raise ProviderUnavailable() from None
        except TransportTimeout:
            logger.warning("evolution_timeout", extra={"operation": path.split("/")[1]})
            raise (ProviderTimeout() if uncertain_on_failure else ProviderUnavailable()) from None
        status = response.status
        logger.info("evolution_call", extra={"operation": path.split("/")[1], "status": status})
        if status in expected:
            try:
                parsed = json.loads(response.body) if response.body else {}
            except ValueError:
                raise ProviderProtocolError() from None
            # 2.3.8 reports some failures as {"error": true, "message": ...} with HTTP 200.
            if isinstance(parsed, dict) and parsed.get("error") is True:
                raise ProviderRejected("provider_reported_error")
            return parsed
        if status in {401, 403}:
            raise ProviderAuthError()
        if status == 404:
            raise ProviderNotFound()
        if status == 429:
            raise ProviderRateLimited()
        if status in {400, 409, 422}:
            raise ProviderRejected()
        if status >= 500:
            # The server may have acted on a send: uncertain, not retryable blindly.
            raise (ProviderTimeout("provider_server_error") if uncertain_on_failure
                   else ProviderUnavailable("provider_server_error"))
        raise ProviderProtocolError()

    @staticmethod
    def _instance(external_id: str) -> str:
        if not _INSTANCE.fullmatch(external_id):
            raise ProviderRejected("invalid_instance_id")
        return quote(external_id, safe="")

    # --- contract -------------------------------------------------------------------------
    def create_connection(self, external_id: str) -> ConnectionInfo:
        name = self._instance(external_id)
        # The server waits ~5 s for the QR before answering: allow more than the default.
        body = self._call("POST", "/instance/create", {
            "instanceName": name, "integration": INTEGRATION, "qrcode": True},
            uncertain_on_failure=True, timeout=max(self._timeout, CREATE_TIMEOUT_SECONDS))
        # The response also carries the instance token: it is discarded on purpose.
        if not isinstance(body, dict) or not isinstance(body.get("instance"), dict):
            raise ProviderProtocolError()
        qr = body.get("qrcode")
        has_qr = isinstance(qr, dict) and bool(qr.get("code"))
        return ConnectionInfo(
            external_id, ConnectionState.AWAITING_PAIRING if has_qr else ConnectionState.CONNECTING)

    def get_connection_status(self, external_id: str) -> ConnectionInfo:
        name = self._instance(external_id)
        body = self._call("GET", f"/instance/connectionState/{name}")
        state = _state(_nested(body, "instance", "state"))
        phone_number = None
        if state is ConnectionState.CONNECTED:
            # Read only the selected instance and only the owner identity. The fetch response
            # also contains provider API keys, so it is never logged or returned wholesale.
            instances = self._call("GET", f"/instance/fetchInstances?instanceName={name}")
            if isinstance(instances, list):
                for item in instances:
                    if isinstance(item, dict) and item.get("instanceName") == external_id:
                        owner = item.get("owner")
                        if isinstance(owner, str):
                            digits = re.sub(r"\D", "", owner)
                            if 8 <= len(digits) <= 15:
                                phone_number = digits
                        break
        return ConnectionInfo(external_id, state, phone_number=phone_number)

    def get_pairing_qr(self, external_id: str) -> PairingQr:
        body = self._call("GET", f"/instance/connect/{self._instance(external_id)}")
        if not isinstance(body, dict):
            raise ProviderProtocolError()
        code = body.get("code")
        if isinstance(code, str) and code:
            # Real pairing material: transient, and the caller must not log or cache it.
            image = body.get("base64")
            payload = (
                image if image.startswith("data:image/") else f"data:image/png;base64,{image}"
            ) if isinstance(image, str) and image else code
            return PairingQr(payload, simulated=False,
                             expires_at=datetime.now(UTC) + timedelta(
                                 seconds=PAIRING_QR_LEASE_SECONDS))
        instance = body.get("instance")
        if isinstance(instance, dict) and instance.get("state") == "open":
            raise ProviderRejected("already_connected")   # connect on an open instance
        if "count" in body or not body:
            raise ProviderUnavailable("qr_not_ready")     # connecting, QR not generated yet
        raise ProviderProtocolError()

    def disconnect(self, external_id: str) -> ConnectionInfo:
        try:
            self._call("DELETE", f"/instance/logout/{self._instance(external_id)}")
        except ProviderRejected:
            # 2.3.8 answers 400 when the instance is already closed: that is the goal state.
            if self.get_connection_status(external_id).state is ConnectionState.DISCONNECTED:
                return ConnectionInfo(external_id, ConnectionState.DISCONNECTED)
            raise
        return ConnectionInfo(external_id, ConnectionState.DISCONNECTED)

    def send_text(self, external_id: str, recipient: str, text: str) -> SendOutcome:
        if not _RECIPIENT.fullmatch(recipient):
            raise ProviderRejected("invalid_recipient")
        try:
            body = self._call("POST", f"/message/sendText/{self._instance(external_id)}",
                              {"number": recipient, "text": text}, uncertain_on_failure=True,
                              expected=(200, 201))
            message_id = _nested(body, "key", "id")
        except ProviderProtocolError:
            # A 2xx we cannot read may still have been sent: uncertain, never "failed".
            return SendOutcome(MessageState.DELIVERY_UNKNOWN, failure_code="invalid_response")
        if not isinstance(message_id, str) or not message_id:
            return SendOutcome(MessageState.DELIVERY_UNKNOWN, failure_code="invalid_response")
        # HTTP acceptance is not delivery.
        return SendOutcome(MessageState.ACCEPTED, external_message_id=message_id)

    def health_check(self) -> bool:
        # Not "/": that route queries WhatsApp Web's version over the internet.
        try:
            self._call("GET", "/instance/fetchInstances", expected=(200,))
        except Exception:  # noqa: BLE001 - any failure means "not healthy"
            return False
        return True

    def configure_webhook(self, external_id: str, url: str, shared_secret: str) -> None:
        """Register our endpoint. The secret travels as a custom header Evolution echoes
        back; Evolution 2.3.8 has no HMAC, so this is a bearer secret, not a signature."""
        parts = urlsplit(url)
        if parts.scheme not in {"http", "https"} or not parts.hostname or parts.username:
            raise ProviderConfigurationError("webhook_url_invalid")
        self._call("POST", f"/webhook/set/{self._instance(external_id)}", {"webhook": {
            "enabled": True, "url": url, "events": list(WEBHOOK_EVENTS),
            "headers": {"x-salmo23-webhook-secret": shared_secret}}})

    # --- webhook normalization ------------------------------------------------------------
    def normalize_event(self, payload: object) -> NormalizedEvent:
        if not isinstance(payload, dict):
            raise ProviderProtocolError()
        event, instance, data = payload.get("event"), payload.get("instance"), payload.get("data")
        if not (isinstance(event, str) and isinstance(instance, str)
                and _INSTANCE.fullmatch(instance) and isinstance(data, dict)):
            raise ProviderProtocolError()
        at = _moment(payload.get("date_time"))
        base = {"provider": self.name, "external_instance_id": instance, "occurred_at": at}
        name = event.upper().replace(".", "_")
        if name == "CONNECTION_UPDATE":
            state = _state(data.get("state"))
            stamp = f"{state.value}@{at.isoformat()}"
            return NormalizedEvent(type=EventType.CONNECTION_UPDATE, connection_state=state,
                                   external_event_id=stamp, **base)  # type: ignore[arg-type]
        if name == "MESSAGES_UPDATE":
            if data.get("fromMe") is False:       # receipts for messages we received
                return _ignored(base, name)
            key_id, status = data.get("keyId"), data.get("status")
            mapped = _RECEIPT.get(status) if isinstance(status, str) else None
            if not isinstance(key_id, str) or mapped is None:
                return _ignored(base, name)
            return NormalizedEvent(
                type=EventType.MESSAGE_STATUS, external_message_id=key_id, message_state=mapped,
                external_event_id=f"{key_id}:{mapped.value}", **base)  # type: ignore[arg-type]
        if name == "MESSAGES_UPSERT":
            key = data.get("key")
            if not isinstance(key, dict) or key.get("fromMe") is not False:
                return _ignored(base, name)
            message_id, sender = key.get("id"), key.get("remoteJid")
            if not isinstance(message_id, str) or not isinstance(sender, str):
                return _ignored(base, name)
            # Only the sender reference is kept; the body is never read.
            return NormalizedEvent(
                type=EventType.MESSAGE_INBOUND, external_event_id=message_id,
                external_message_id=message_id,
                sender_ref=sender.split("@")[0][:20], **base)  # type: ignore[arg-type]
        if name == "QRCODE_UPDATED":
            return NormalizedEvent(
                type=EventType.PAIRING_UPDATE, connection_state=ConnectionState.AWAITING_PAIRING,
                external_event_id=f"qr@{at.isoformat()}", **base)  # type: ignore[arg-type]
        return _ignored(base, name)


_RECEIPT = {"PENDING": MessageState.ACCEPTED, "SERVER_ACK": MessageState.SENT,
            "DELIVERY_ACK": MessageState.DELIVERED, "READ": MessageState.READ,
            "PLAYED": MessageState.READ, "ERROR": MessageState.FAILED}


def _ignored(base: dict[str, Any], name: str) -> NormalizedEvent:
    return NormalizedEvent(type=EventType.IGNORED, external_event_id=f"ignored:{name[:40]}",
                           **base)


def _nested(body: object, *path: str) -> object:
    for key in path:
        if not isinstance(body, dict):
            raise ProviderProtocolError()
        body = body.get(key)
    return body


def _state(value: object) -> ConnectionState:
    mapped = {"open": ConnectionState.CONNECTED, "connecting": ConnectionState.CONNECTING,
              "close": ConnectionState.DISCONNECTED}.get(value) if isinstance(value, str) else None
    if mapped is None:
        raise ProviderProtocolError()
    return mapped


def _moment(value: object) -> datetime:
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if parsed.tzinfo is not None:
                return parsed
        except ValueError:
            pass
    # A missing or unreadable stamp must not abort ingestion; reception time is a safe floor.
    return datetime.now(UTC)
