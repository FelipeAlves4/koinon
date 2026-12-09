from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
from datetime import datetime
from typing import Any

import pytest

from app import create_app
from app.application.whatsapp import (
    Dispatcher,
    NumberInfo,
    SendResult,
    ingest_webhook,
    valid_signature,
)
from app.celery_app import build_dispatcher
from app.config import Settings
from app.infrastructure.whatsapp import (
    CloudWhatsAppProvider,
    CredentialCipher,
    MockWhatsAppProvider,
    classify_response,
    message_payload,
)

KEY = base64.b64encode(bytes(range(32))).decode()
TOKEN = "synthetic-access-token-never-real"
SECRET = "synthetic-app-secret"
ORG, NUMBER = "11111111-1111-4111-8111-111111111111", "100000000000001"


class FakeStore:
    def __init__(self, queue: list[dict[str, Any]] | None = None,
                 checks: list[dict[str, Any]] | None = None) -> None:
        self.queue, self.checks = queue or [], checks or []
        self.sent: list[tuple[str, SendResult]] = []
        self.checked: list[tuple[str, bool, NumberInfo]] = []
        self.inbound: list[tuple[str, str, str, str | None]] = []
        self.statuses: list[tuple[str, str, str, str | None]] = []

    def claim_check(self, mock: bool) -> dict[str, Any] | None:
        return self.checks.pop(0) if self.checks else None

    def record_check(self, organization_id: str, mock: bool, info: NumberInfo) -> None:
        self.checked.append((organization_id, mock, info))

    def claim_send(self, mock: bool) -> dict[str, Any] | None:
        return self.queue.pop(0) if self.queue else None

    def record_send(self, message_id: str, result: SendResult) -> None:
        self.sent.append((message_id, result))

    def ingest_status(self, phone_number_id: str, message_id: str, status: str,
                      error_code: str | None, occurred_at: datetime) -> bool:
        self.statuses.append((phone_number_id, message_id, status, error_code))
        return phone_number_id == NUMBER

    def ingest_inbound(self, phone_number_id: str, message_id: str, sender: str,
                       text: str | None, occurred_at: datetime) -> bool:
        self.inbound.append((phone_number_id, message_id, sender, text))
        return phone_number_id == NUMBER


def item(number: int = 1, **changes: Any) -> dict[str, Any]:
    return {
        "id": f"outbox-{number}", "organizationId": ORG, "phoneNumberId": NUMBER,
        "token": CredentialCipher(KEY).encrypt(TOKEN, ORG, NUMBER), "to": "+5511900000001",
        "kind": "template", "text": None,
        "template": {"name": "aviso", "language": "pt_BR", "parameters": ["Maria"]},
        **changes,
    }


class Response:
    def __init__(self, status: int, body: object) -> None:
        self.status, self._body = status, json.dumps(body).encode()

    def read(self, _limit: int) -> bytes:
        return self._body


def connection(response: Response | None = None, connect_error: Exception | None = None,
               read_error: Exception | None = None) -> Any:
    requests: list[tuple[str, str]] = []

    class Connection:
        def __init__(self, host: str, timeout: float) -> None:
            assert host == "graph.facebook.com"

        def connect(self) -> None:
            if connect_error:
                raise connect_error

        def request(self, method: str, path: str, **_: object) -> None:
            requests.append((method, path))

        def getresponse(self) -> Response | None:
            if read_error:
                raise read_error
            return response

        def close(self) -> None:
            pass

    Connection.requests = requests  # type: ignore[attr-defined]
    return Connection


def send(factory: Any) -> SendResult:
    return CloudWhatsAppProvider("v27.0", connection=factory).send(TOKEN, item())


def test_cipher_is_bound_to_tenant_and_number() -> None:
    cipher = CredentialCipher(KEY)
    sealed = cipher.encrypt(TOKEN, ORG, NUMBER)
    assert TOKEN not in sealed
    assert cipher.decrypt(sealed, ORG, NUMBER) == TOKEN
    for organization, number in (("other", NUMBER), (ORG, "100000000000002")):
        with pytest.raises(ValueError):
            cipher.decrypt(sealed, organization, number)
    with pytest.raises(ValueError):
        CredentialCipher(base64.b64encode(b"short").decode())


def test_payloads_follow_the_official_shape() -> None:
    template = message_payload(item())
    assert template["type"] == "template" and template["template"]["components"] == [
        {"type": "body", "parameters": [{"type": "text", "text": "Maria"}]}]
    free = message_payload(item(kind="livre", text="Olá"))
    assert free["type"] == "text" and free["text"]["body"] == "Olá"


@pytest.mark.parametrize(("status", "body", "outcome", "blocks"), [
    (200, {"messages": [{"id": "wamid.1"}]}, "accepted", False),
    (200, {}, "uncertain", False),
    (400, {"error": {"code": 130429}}, "retry", False),
    (429, {}, "retry", False),
    (500, {"error": {"code": 131016}}, "retry", False),
    (500, {}, "uncertain", False),
    (400, {"error": {"code": 131000}}, "uncertain", False),
    (401, {"error": {"code": 190}}, "retry", True),
    (400, {"error": {"code": 131047}}, "failed", False),
    (400, {"error": {"code": 132001}}, "failed", False),
])
def test_response_classification(status: int, body: object, outcome: str, blocks: bool) -> None:
    result = classify_response(status, json.dumps(body).encode())
    assert (result.outcome, result.blocks_connection) == (outcome, blocks)


def test_outage_is_retried_but_a_lost_answer_is_not() -> None:
    assert send(connection(connect_error=OSError())).outcome == "retry"
    lost = send(connection(read_error=TimeoutError()))
    assert (lost.outcome, lost.error_code) == ("uncertain", "no_response")


def test_check_requires_the_number_inside_the_account() -> None:
    factory = connection(Response(200, {"data": [{"id": "999999"}]}))
    info = CloudWhatsAppProvider("v27.0", connection=factory).check(TOKEN, NUMBER, "200000")
    assert (info.ok, info.error_code) == (False, "number_not_in_account")


def test_full_mock_flow_records_without_logging_secrets(
        caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    check = {**item(), "wabaId": "200000"}
    store = FakeStore([item(1), item(2)], [check])
    counts = Dispatcher(store, MockWhatsAppProvider(), CredentialCipher(KEY).decrypt,
                        sending_enabled=False).run()
    assert counts["checked"] == 1 and counts["accepted"] == 2
    assert store.checked[0][2].ok and store.checked[0][1] is True
    assert [result.message_id for _, result in store.sent if result.message_id]
    logged = "".join(str(record.__dict__) for record in caplog.records)
    assert TOKEN not in logged and "+5511900000001" not in logged


def test_outbound_switch_stops_the_real_provider() -> None:
    store = FakeStore([item()])
    provider = CloudWhatsAppProvider("v27.0", connection=connection())
    Dispatcher(store, provider, CredentialCipher(KEY).decrypt, sending_enabled=False).run()
    assert store.queue and not store.sent


def test_provider_exception_is_uncertain_and_leaks_nothing(
        caplog: pytest.LogCaptureFixture) -> None:
    class Broken(MockWhatsAppProvider):
        def send(self, token: str, message: dict[str, Any]) -> SendResult:
            raise RuntimeError(f"boom {token}")

    store = FakeStore([item()])
    Dispatcher(store, Broken(), CredentialCipher(KEY).decrypt, True).run()
    assert store.sent[0][1].outcome == "uncertain"
    assert TOKEN not in caplog.text


def test_unreadable_credential_blocks_the_connection() -> None:
    store = FakeStore([item(token=base64.b64encode(b"x" * 40).decode())])
    Dispatcher(store, MockWhatsAppProvider(), CredentialCipher(KEY).decrypt, True).run()
    assert store.sent[0][1].outcome == "retry"
    assert store.checked[0][2].ok is False


def test_dispatcher_stays_off_by_default() -> None:
    assert build_dispatcher(Settings.from_environment()) is None


def payload(number: str = NUMBER) -> bytes:
    return json.dumps({"object": "whatsapp_business_account", "entry": [{"changes": [{
        "field": "messages", "value": {
            "metadata": {"phone_number_id": number},
            "messages": [{"id": "wamid.in", "from": "551190000001", "timestamp": "1760000000",
                          "type": "text", "text": {"body": "PARAR"}}],
            "statuses": [{"id": "wamid.out", "status": "failed", "timestamp": "1760000001",
                          "errors": [{"code": 131026}]}],
        }}]}]}).encode()


def sign(raw: bytes) -> str:
    return "sha256=" + hmac.new(SECRET.encode(), raw, hashlib.sha256).hexdigest()


def test_signature_covers_the_original_bytes() -> None:
    raw = payload()
    assert valid_signature(raw, sign(raw), SECRET)
    assert not valid_signature(raw + b" ", sign(raw), SECRET)
    assert not valid_signature(raw, "sha256=é", SECRET)


def test_webhook_events_are_bound_to_the_receiving_number() -> None:
    store = FakeStore()
    assert ingest_webhook(payload(), store) == (2, 2)
    assert store.inbound[0][3] == "PARAR" and store.statuses[0][3] == "131026"
    assert ingest_webhook(payload("100000000000999"), FakeStore()) == (0, 2)


def test_webhook_endpoint() -> None:
    app = create_app()
    client, raw = app.test_client(), payload()
    headers = {"X-Hub-Signature-256": sign(raw)}
    assert client.post("/api/v1/whatsapp/webhook", data=raw, headers=headers).status_code == 503
    store = FakeStore()
    app.extensions["koinon_whatsapp_store"] = store
    app.extensions["koinon_whatsapp_app_secret"] = SECRET
    invalid = client.post("/api/v1/whatsapp/webhook", data=raw,
                          headers={"X-Hub-Signature-256": "sha256=00"})
    assert invalid.status_code == 401 and not store.inbound
    accepted = client.post("/api/v1/whatsapp/webhook", data=raw, headers=headers)
    assert accepted.get_json() == {"handled": 2, "total": 2}
    bad = b"not json"
    assert client.post("/api/v1/whatsapp/webhook", data=bad,
                       headers={"X-Hub-Signature-256": sign(bad)}).status_code == 400
