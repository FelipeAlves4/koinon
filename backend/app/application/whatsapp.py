"""WhatsApp dispatch and webhook rules. No driver or HTTP detail lives here."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal, Protocol

logger = logging.getLogger("koinon.audit")

Outcome = Literal["accepted", "retry", "failed", "uncertain"]


@dataclass(frozen=True, slots=True)
class SendResult:
    outcome: Outcome
    message_id: str | None = None
    error_code: str | None = None
    # The number or its credential is unusable: stop claiming for this tenant.
    blocks_connection: bool = False


@dataclass(frozen=True, slots=True)
class NumberInfo:
    ok: bool
    display_phone: str | None = None
    verified_name: str | None = None
    quality: str | None = None
    error_code: str | None = None


class WhatsAppProvider(Protocol):
    mocked: bool

    def send(self, token: str, message: dict[str, Any]) -> SendResult: ...

    def check(self, token: str, phone_number_id: str, waba_id: str) -> NumberInfo: ...


class WhatsAppStore(Protocol):
    def claim_check(self, mock: bool) -> dict[str, Any] | None: ...

    def record_check(self, organization_id: str, mock: bool, info: NumberInfo) -> None: ...

    def claim_send(self, mock: bool) -> dict[str, Any] | None: ...

    def record_send(self, message_id: str, result: SendResult) -> None: ...

    def ingest_status(self, phone_number_id: str, message_id: str, status: str,
                      error_code: str | None, occurred_at: datetime) -> bool: ...

    def ingest_inbound(self, phone_number_id: str, message_id: str, sender: str,
                       text: str | None, occurred_at: datetime) -> bool: ...


class Dispatcher:
    def __init__(self, store: WhatsAppStore, provider: WhatsAppProvider,
                 decrypt: Callable[[str, str, str], str], sending_enabled: bool,
                 clock: Callable[[], float] = time.monotonic) -> None:
        self._store = store
        self._provider = provider
        self._decrypt = decrypt
        self._sending_enabled = sending_enabled
        self._clock = clock

    def run(self, batch: int = 20, budget_seconds: float = 25.0) -> dict[str, int]:
        deadline = self._clock() + budget_seconds
        counts = {"checked": 0, "accepted": 0, "retry": 0, "failed": 0, "uncertain": 0}
        self._run_checks(counts)
        # A mock provider sends nothing, so it does not need the outbound switch.
        if not (self._sending_enabled or self._provider.mocked):
            return counts
        for _ in range(batch):
            if self._clock() >= deadline:
                break
            item = self._store.claim_send(self._provider.mocked)
            if item is None:
                break
            result = self._send(item)
            self._store.record_send(item["id"], result)
            counts[result.outcome] += 1
            logger.info("whatsapp_send", extra={
                "outbox_id": item["id"], "outcome": result.outcome,
                "error_code": result.error_code})
            if result.blocks_connection:
                self._store.record_check(
                    item["organizationId"], self._provider.mocked,
                    NumberInfo(ok=False, error_code=result.error_code))
        return counts

    def _send(self, item: dict[str, Any]) -> SendResult:
        try:
            token = self._decrypt(item["token"], item["organizationId"], item["phoneNumberId"])
        except ValueError:
            return SendResult("retry", error_code="credential_unreadable", blocks_connection=True)
        try:
            return self._provider.send(token, item)
        except Exception:  # noqa: BLE001 - an unknown failure may already have been sent
            # No traceback: it could carry the token or the recipient.
            logger.error("whatsapp_provider_error", extra={"outbox_id": item["id"]})
            return SendResult("uncertain", error_code="provider_exception")

    def _run_checks(self, counts: dict[str, int]) -> None:
        for _ in range(5):
            item = self._store.claim_check(self._provider.mocked)
            if item is None:
                return
            try:
                token = self._decrypt(
                    item["token"], item["organizationId"], item["phoneNumberId"])
                info = self._provider.check(token, item["phoneNumberId"], item["wabaId"])
            except ValueError:
                info = NumberInfo(ok=False, error_code="credential_unreadable")
            self._store.record_check(item["organizationId"], self._provider.mocked, info)
            counts["checked"] += 1


def valid_signature(raw: bytes, signature: str, app_secret: str) -> bool:
    expected = "sha256=" + hmac.new(app_secret.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), signature.encode())


def _records(value: object) -> list[dict[str, Any]]:
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def _text(value: object, limit: int = 200) -> str | None:
    return value if isinstance(value, str) and 0 < len(value) <= limit else None


def _moment(value: object) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(str(value)), UTC)
    except (ValueError, OverflowError, OSError):
        return None


def ingest_webhook(raw: bytes, store: WhatsAppStore) -> tuple[int, int]:
    """Store an already authenticated payload. Returns (handled, total) events.

    The receiving number in the payload selects the tenant inside the database;
    nothing else in the payload can name an organization.
    """
    payload = json.loads(raw)
    if not isinstance(payload, dict) or payload.get("object") != "whatsapp_business_account":
        return 0, 0
    handled = total = 0
    for entry in _records(payload.get("entry")):
        for change in _records(entry.get("changes")):
            value = change.get("value")
            if change.get("field") != "messages" or not isinstance(value, dict):
                continue
            metadata = value.get("metadata")
            number = _text(metadata.get("phone_number_id"), 32) if isinstance(
                metadata, dict) else None
            if number is None:
                continue
            for message in _records(value.get("messages")):
                message_id, sender = _text(message.get("id")), _text(message.get("from"), 20)
                occurred = _moment(message.get("timestamp"))
                if message_id is None or sender is None or occurred is None:
                    continue
                body = message.get("text")
                # Only a short text can be an opt-out keyword; content is not stored.
                text = _text(body.get("body"), 40) if isinstance(body, dict) else None
                button = message.get("button")
                if text is None and isinstance(button, dict):
                    text = _text(button.get("text"), 40)
                total += 1
                handled += store.ingest_inbound(number, message_id, sender, text, occurred)
            for status in _records(value.get("statuses")):
                message_id, state = _text(status.get("id")), _text(status.get("status"), 20)
                occurred = _moment(status.get("timestamp"))
                if message_id is None or state is None or occurred is None:
                    continue
                errors = _records(status.get("errors"))
                code = str(errors[0].get("code"))[:20] if errors else None
                total += 1
                handled += store.ingest_status(number, message_id, state, code, occurred)
    return handled, total
