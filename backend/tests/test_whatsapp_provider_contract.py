from __future__ import annotations

import json
import logging
from collections.abc import Mapping
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from app.config import Settings
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    ProviderAuthError,
    ProviderConfigurationError,
    ProviderDisabled,
    ProviderNotFound,
    ProviderProtocolError,
    ProviderRateLimited,
    ProviderRejected,
    ProviderTimeout,
    ProviderUnavailable,
    advance_message_state,
)
from app.infrastructure.whatsapp_providers import ChannelProviderResolver, build_provider
from app.infrastructure.whatsapp_providers.evolution import (
    EvolutionProvider,
    HttpResponse,
    TransportConnectError,
    TransportTimeout,
    validate_base_url,
)
from app.infrastructure.whatsapp_providers.mock import QR_DEMO_PAYLOAD, MockWhatsAppProvider

KEY = "synthetic-evolution-key-0123456789"
NOW = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)


def settings(monkeypatch: pytest.MonkeyPatch, **changes: object) -> Settings:
    monkeypatch.setenv("KOINON_ENV", "test")
    return replace(Settings.from_environment(), **changes)  # type: ignore[arg-type]


# ---- state machine -------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("current", "incoming", "expected"),
    [
        (MessageState.ACCEPTED, MessageState.SENT, MessageState.SENT),
        (MessageState.READ, MessageState.DELIVERED, MessageState.READ),  # out of order
        (MessageState.DELIVERED, MessageState.SENT, MessageState.DELIVERED),
        (MessageState.DELIVERED, MessageState.FAILED, MessageState.DELIVERED),  # late error
        (MessageState.SENT, MessageState.FAILED, MessageState.FAILED),
        (MessageState.FAILED, MessageState.DELIVERED, MessageState.FAILED),
        (MessageState.DELIVERY_UNKNOWN, MessageState.DELIVERED, MessageState.DELIVERED),
        (MessageState.DELIVERY_UNKNOWN, MessageState.ACCEPTED, MessageState.DELIVERY_UNKNOWN),
        (MessageState.CANCELLED, MessageState.SENT, MessageState.CANCELLED),
        (MessageState.SENT, MessageState.SENT, MessageState.SENT),  # idempotent
    ],
)
def test_message_state_only_moves_forward(current, incoming, expected) -> None:
    assert advance_message_state(current, incoming) is expected


# ---- selection, flags, fail-safe ----------------------------------------------------------
def test_everything_is_disabled_by_default(monkeypatch) -> None:
    s = settings(monkeypatch)
    assert (s.wa_connections_enabled, s.wa_connections_provider) == (False, "disabled")
    with pytest.raises(ProviderDisabled):
        build_provider(s, "evolution")


def test_mock_requires_two_switches_and_a_dev_environment(monkeypatch) -> None:
    base = settings(monkeypatch, wa_connections_enabled=True, wa_connections_provider="mock")
    with pytest.raises(ProviderDisabled):
        build_provider(base, "mock")  # mock flag off
    assert build_provider(replace(base, wa_mock_enabled=True), "mock").capabilities.simulated
    for environment in ("staging", "production"):
        with pytest.raises(ProviderDisabled):
            build_provider(replace(base, wa_mock_enabled=True, environment=environment), "mock")
        with pytest.raises(ProviderConfigurationError):
            MockWhatsAppProvider(environment)


def test_evolution_needs_deliberate_enablement_and_full_configuration(monkeypatch) -> None:
    base = settings(monkeypatch, wa_connections_enabled=True, wa_connections_provider="evolution")
    with pytest.raises(ProviderDisabled):
        build_provider(base, "evolution")
    with pytest.raises(ProviderConfigurationError):
        build_provider(replace(base, evolution_enabled=True), "evolution")  # incomplete
    full = replace(
        base,
        evolution_enabled=True,
        evolution_base_url="http://127.0.0.1:18080",
        evolution_api_key=KEY,
        evolution_origin="http://127.0.0.1:18080",
        evolution_webhook_url="http://api:8000/webhook",
    )
    assert build_provider(full, "evolution").name == "evolution"


def test_channel_provider_resolver_ignores_the_legacy_global_provider(monkeypatch) -> None:
    class Binding:
        def connection(self, organization_id: str):
            if organization_id == "org-a":
                return {"phoneNumberId": "number-a"}
            return None

        def credential(self, external_id: str):
            return None

    configured = replace(
        settings(monkeypatch, wa_connections_enabled=True),
        wa_connections_provider="mock",
        wa_cloud_enabled=True,
        whatsapp_credential_key="Y2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2M=",
        whatsapp_app_secret="a" * 32,
        wa_mock_enabled=True,
        environment="test",
    )
    resolver = ChannelProviderResolver(configured, cloud_binding=Binding())
    assert resolver.resolve("cloud").name == "cloud"
    assert resolver.resolve("mock").name == "mock"
    assert resolver.available_for("org-a") == ["cloud", "mock"]
    assert resolver.available_for("org-b") == ["mock"]


def test_evolution_commercial_gate_is_separate_and_off_by_default(monkeypatch) -> None:
    base = settings(
        monkeypatch,
        wa_connections_enabled=True,
        environment="production",
        evolution_enabled=True,
        evolution_base_url="https://evo.example.test",
        evolution_api_key=KEY,
        evolution_origin="https://api.example.test",
        evolution_webhook_url="https://api.example.test/webhook",
    )
    assert base.evolution_commercial_enabled is False
    with pytest.raises(ProviderDisabled, match="evolution_commercial_not_enabled"):
        build_provider(base, "evolution")
    assert (
        build_provider(replace(base, evolution_commercial_enabled=True), "evolution").name
        == "evolution"
    )


def test_production_evolution_visibility_is_scoped_to_a_live_pilot(monkeypatch) -> None:
    configured = replace(
        settings(
            monkeypatch,
            wa_connections_enabled=True,
            environment="production",
            evolution_enabled=True,
            evolution_commercial_enabled=True,
            evolution_base_url="https://evo.example.test",
            evolution_api_key=KEY,
            evolution_origin="https://api.example.test",
            evolution_webhook_url="https://api.example.test/webhook",
        ),
        wa_connections_provider="evolution",
    )
    resolver = ChannelProviderResolver(
        configured, evolution_pilot_authorized=lambda organization_id: organization_id == "pilot"
    )

    assert resolver.available_for("pilot") == ["evolution"]
    assert resolver.available_for("another-org") == []


def test_invalid_provider_name_is_rejected_at_startup(monkeypatch) -> None:
    monkeypatch.setenv("KOINON_ENV", "test")
    monkeypatch.setenv("KOINON_WHATSAPP_CONNECTIONS_PROVIDER", "baileys")
    with pytest.raises(RuntimeError):
        Settings.from_environment()


# ---- mock ---------------------------------------------------------------------------------------
def make_mock() -> MockWhatsAppProvider:
    return MockWhatsAppProvider("test", clock=lambda: NOW)


def test_mock_full_lifecycle_is_deterministic() -> None:
    mock = make_mock()
    assert mock.create_connection("s23-aaaa").state is ConnectionState.AWAITING_PAIRING
    qr = mock.get_pairing_qr("s23-aaaa")
    assert (
        qr.simulated
        and qr.payload == QR_DEMO_PAYLOAD
        and qr.expires_at == NOW + timedelta(seconds=60)
    )
    assert mock.send_text("s23-aaaa", "5511999990000", "oi").failure_code == "not_connected"
    mock.set_state("s23-aaaa", ConnectionState.CONNECTED)
    outcome = mock.send_text("s23-aaaa", "5511999990000", "oi")
    assert outcome.state is MessageState.ACCEPTED
    assert outcome.external_message_id == "mock.msg.000001"
    assert mock.disconnect("s23-aaaa").state is ConnectionState.DISCONNECTED
    with pytest.raises(ProviderNotFound):
        mock.get_connection_status("s23-zzzz")


def test_mock_failures_timeouts_and_unavailability() -> None:
    mock = make_mock()
    mock.create_connection("s23-aaaa")
    mock.set_state("s23-aaaa", ConnectionState.CONNECTED)
    mock.fail_next("send_text", ProviderTimeout())
    with pytest.raises(ProviderTimeout):
        mock.send_text("s23-aaaa", "5511999990000", "x")
    assert mock.send_text("s23-aaaa", "5511999990000", "x").state is MessageState.ACCEPTED
    mock.available = False
    assert mock.health_check() is False
    with pytest.raises(ProviderUnavailable):
        mock.get_connection_status("s23-aaaa")


def test_mock_events_normalize_and_dedup_key_is_stable() -> None:
    mock = make_mock()
    payload = mock.event(
        "receipt", "s23-aaaa", "e1", message_id="mock.msg.000001", state="delivered"
    )
    first, again = mock.normalize_event(payload), mock.normalize_event(dict(payload))
    assert first.type is EventType.MESSAGE_STATUS and first.message_state is MessageState.DELIVERED
    assert first.dedup_key == again.dedup_key
    inbound = mock.normalize_event(mock.event("inbound", "s23-aaaa", "e2", sender="5511"))
    assert inbound.type is EventType.MESSAGE_INBOUND and inbound.sender_ref == "5511"
    for bad in (
        {},
        "x",
        {"kind": "receipt", "instance": "a", "event_id": "e", "at": "nope"},
        mock.event("connection", "s23-aaaa", "e3", state="exploded"),
    ):
        with pytest.raises(ProviderProtocolError):
            mock.normalize_event(bad)


# ---- Evolution adapter over a scripted transport ------------------------------------------
class FakeTransport:
    def __init__(self, *replies: HttpResponse | Exception) -> None:
        self.replies = list(replies)
        self.calls: list[tuple[str, str, Mapping[str, str], bytes | None, float]] = []

    def request(self, method, url, headers, body, timeout):  # noqa: ANN001
        self.calls.append((method, url, dict(headers), body, timeout))
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply


def ok(body: object, status: int = 200) -> HttpResponse:
    return HttpResponse(status, json.dumps(body).encode())


def evolution(*replies: HttpResponse | Exception) -> tuple[EvolutionProvider, FakeTransport]:
    transport = FakeTransport(*replies)
    return EvolutionProvider(
        "http://127.0.0.1:18080", KEY, "http://127.0.0.1:18080", 7.0, transport
    ), transport


def test_evolution_uses_documented_routes_headers_and_origin() -> None:
    provider, t = evolution(
        ok({"instance": {"instanceName": "s23-aaaa"}, "hash": "instance-token"}, 201),
        ok({"instance": {"state": "open"}}),
        ok([{"instanceName": "s23-aaaa", "owner": "5511999990000@s.whatsapp.net",
             "apikey": "must-never-leak"}]),
        ok({"code": "2@abc", "count": 1}),
        ok({"status": "SUCCESS"}),
        ok({"key": {"id": "WAID1"}, "status": "PENDING"}, 201),
        ok([]),
    )
    assert provider.create_connection("s23-aaaa").state is ConnectionState.CONNECTING
    status = provider.get_connection_status("s23-aaaa")
    assert status.state is ConnectionState.CONNECTED and status.phone_number == "5511999990000"
    assert "must-never-leak" not in repr(status)
    qr = provider.get_pairing_qr("s23-aaaa")
    assert qr.payload == "2@abc" and qr.expires_at is not None
    assert provider.disconnect("s23-aaaa").state is ConnectionState.DISCONNECTED
    sent = provider.send_text("s23-aaaa", "5511999990000", "oi")
    assert sent.state is MessageState.ACCEPTED and sent.external_message_id == "WAID1"
    assert provider.health_check() is True
    routes = [(c[0], c[1].removeprefix("http://127.0.0.1:18080")) for c in t.calls]
    assert routes == [
        ("POST", "/instance/create"),
        ("GET", "/instance/connectionState/s23-aaaa"),
        ("GET", "/instance/fetchInstances?instanceName=s23-aaaa"),
        ("GET", "/instance/connect/s23-aaaa"),
        ("DELETE", "/instance/logout/s23-aaaa"),
        ("POST", "/message/sendText/s23-aaaa"),
        ("GET", "/instance/fetchInstances"),
    ]
    for index, (_, _, headers, _, timeout) in enumerate(t.calls):
        assert headers["apikey"] == KEY and headers["Origin"] == "http://127.0.0.1:18080"
        assert timeout == (30.0 if index == 0 else 7.0)  # only create waits for the QR
    assert json.loads(t.calls[5][3]) == {"number": "5511999990000", "text": "oi"}
    assert json.loads(t.calls[0][3])["integration"] == "WHATSAPP-BAILEYS"


def test_instance_token_from_create_is_never_exposed() -> None:
    provider, _ = evolution(ok({"instance": {}, "hash": "instance-token"}, 201))
    assert "instance-token" not in repr(provider.create_connection("s23-aaaa"))


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (400, ProviderRejected),
        (401, ProviderAuthError),
        (403, ProviderAuthError),
        (404, ProviderNotFound),
        (429, ProviderRateLimited),
        (500, ProviderUnavailable),
    ],
)
def test_http_errors_map_to_domain_errors(status, error) -> None:
    provider, _ = evolution(HttpResponse(status, b'{"message": "secret detail"}'))
    with pytest.raises(error) as caught:
        provider.get_connection_status("s23-aaaa")
    assert "secret detail" not in str(caught.value)


def test_send_uncertainty_is_never_a_safe_retry() -> None:
    provider, _ = evolution(TransportTimeout(), HttpResponse(500, b"{}"), TransportConnectError())
    with pytest.raises(ProviderTimeout) as timeout:
        provider.send_text("s23-aaaa", "5511999990000", "x")
    assert timeout.value.safe_to_retry is False
    with pytest.raises(ProviderTimeout):
        provider.send_text("s23-aaaa", "5511999990000", "x")  # 500 on send: unknown
    with pytest.raises(ProviderUnavailable) as unreachable:  # never left the process
        provider.send_text("s23-aaaa", "5511999990000", "x")
    assert unreachable.value.safe_to_retry is True


def test_malformed_and_unexpected_responses() -> None:
    provider, _ = evolution(
        HttpResponse(200, b"<html>"),
        ok({"instance": {"state": "weird"}}),
        ok({"nope": 1}),
        ok({"status": "x"}, 201),
        HttpResponse(302, b""),
    )
    with pytest.raises(ProviderProtocolError):
        provider.get_connection_status("s23-aaaa")
    with pytest.raises(ProviderProtocolError):
        provider.get_connection_status("s23-aaaa")
    with pytest.raises(ProviderProtocolError):
        provider.get_pairing_qr("s23-aaaa")
    # HTTP accepted but no message id: may have been sent, so uncertain, not failed.
    assert (
        provider.send_text("s23-aaaa", "5511999990000", "x").state is MessageState.DELIVERY_UNKNOWN
    )
    with pytest.raises(ProviderProtocolError):
        provider.disconnect("s23-aaaa")


def test_health_check_never_uses_the_root_route_and_swallows_failures() -> None:
    provider, t = evolution(HttpResponse(500, b""), TransportTimeout())
    assert provider.health_check() is False and provider.health_check() is False
    assert all(c[1].endswith("/instance/fetchInstances") for c in t.calls)


@pytest.mark.parametrize("bad", ["../etc", "a b", "x" * 80, "a/b", "ab", "inst?x=1", "a\r\nb"])
def test_instance_identifier_cannot_inject_paths(bad) -> None:
    provider, t = evolution()
    with pytest.raises(ProviderRejected):
        provider.get_connection_status(bad)
    assert t.calls == []


def test_recipient_must_be_digits_only() -> None:
    provider, t = evolution()
    for bad in ("+5511999990000", "55 11", "abc", ""):
        with pytest.raises(ProviderRejected):
            provider.send_text("s23-aaaa", bad, "x")
    assert t.calls == []


@pytest.mark.parametrize(
    "url",
    [
        "ftp://host",
        "http://user:pw@host:1",
        "http://169.254.169.254",
        "http://0.0.0.0:8080",
        "http://host/path",
        "http://host?x=1",
        "http://host#f",
        "http://api.example.com",
        "http://[fe80::1]",
        "",
        "javascript:alert(1)",
    ],
)
def test_base_url_ssrf_guard(url) -> None:
    with pytest.raises(ProviderConfigurationError):
        validate_base_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:18080",
        "http://evolution:8080",
        "http://10.0.0.5:8080",
        "https://api.example.com",
    ],
)
def test_base_url_allowed_destinations(url) -> None:
    assert validate_base_url(url).startswith("http")


def test_configuration_validation_and_secret_redaction(caplog) -> None:
    for kwargs in (
        {"api_key": ""},
        {"api_key": "short"},
        {"origin": "http://h/path"},
        {"timeout_seconds": 0},
        {"timeout_seconds": 600},
    ):
        args = {
            "base_url": "http://127.0.0.1:18080",
            "api_key": KEY,
            "origin": "http://127.0.0.1:18080",
            "timeout_seconds": 5.0,
            **kwargs,
        }
        with pytest.raises(ProviderConfigurationError):
            EvolutionProvider(**args, transport=FakeTransport())
    provider, _ = evolution(HttpResponse(401, b"{}"))
    assert KEY not in repr(provider)
    with caplog.at_level(logging.DEBUG, logger="koinon.audit"), pytest.raises(ProviderAuthError):
        provider.disconnect("s23-aaaa")
    assert KEY not in caplog.text and "127.0.0.1" not in caplog.text


def test_webhook_registration_sends_a_secret_header_not_a_signature() -> None:
    provider, t = evolution(ok({}, 201))
    provider.configure_webhook("s23-aaaa", "https://hooks.example.com/w", "s" * 40)
    body = json.loads(t.calls[0][3])["webhook"]
    assert t.calls[0][1].endswith("/webhook/set/s23-aaaa") and body["enabled"] is True
    assert body["headers"] == {"x-salmo23-webhook-secret": "s" * 40}
    assert "MESSAGES_UPDATE" in body["events"]


def test_evolution_webhook_normalization() -> None:
    provider, _ = evolution()
    at = "2026-12-09T12:00:00Z"
    conn = provider.normalize_event(
        {
            "event": "connection.update",
            "instance": "s23-aaaa",
            "date_time": at,
            "data": {"state": "open"},
        }
    )
    assert conn.type is EventType.CONNECTION_UPDATE
    assert conn.connection_state is ConnectionState.CONNECTED
    receipt = provider.normalize_event(
        {
            "event": "messages.update",
            "instance": "s23-aaaa",
            "date_time": at,
            "data": {"keyId": "W1", "status": "DELIVERY_ACK"},
        }
    )
    assert receipt.message_state is MessageState.DELIVERED and receipt.external_message_id == "W1"
    jid = "5511999990000@s.whatsapp.net"
    inbound = provider.normalize_event(
        {
            "event": "messages.upsert",
            "instance": "s23-aaaa",
            "data": {
                "key": {"id": "W2", "fromMe": False, "remoteJid": jid},
                "message": {"conversation": "private text"},
            },
        }
    )
    assert inbound.sender_ref == "5511999990000" and "private text" not in repr(inbound)
    own = provider.normalize_event(
        {
            "event": "messages.upsert",
            "instance": "s23-aaaa",
            "data": {"key": {"id": "W3", "fromMe": True}},
        }
    )
    assert own.type is EventType.IGNORED
    assert (
        provider.normalize_event(
            {"event": "contacts.update", "instance": "s23-aaaa", "data": {}}
        ).type
        is EventType.IGNORED
    )
    for bad in (
        None,
        [],
        {"event": 1},
        {"event": "x", "instance": "../x", "data": {}},
        {"event": "connection.update", "instance": "s23-aaaa", "data": {"state": "?"}},
    ):
        with pytest.raises(ProviderProtocolError):
            provider.normalize_event(bad)


# ---- Evolution 2.3.8 static contract fixtures (derived from the source, not captured) ------
FIXTURES = Path(__file__).parent / "fixtures" / "evolution_2_3_8"


def fx(name: str) -> Any:
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))["body"]


def test_fixtures_are_marked_as_derived_not_captured() -> None:
    paths = list(FIXTURES.glob("*.json"))
    assert len(paths) >= 15
    for path in paths:
        document = json.loads(path.read_text(encoding="utf-8"))
        assert "not captured" in document["_note"]
        assert document["_derived_from"].startswith("evolution-foundation/evolution-api@2.3.8")


def test_create_connect_state_logout_and_send_follow_the_source_shapes() -> None:
    provider, t = evolution(
        ok(fx("create_instance_response"), 201),
        ok(fx("connect_connecting")),
        ok(fx("connection_state_connecting")),
        ok(fx("logout_ok")),
        ok(fx("send_text_response"), 201),
    )
    created = provider.create_connection("s23-fixture")
    assert created.state is ConnectionState.AWAITING_PAIRING  # qrcode.code present
    assert "synthetic-instance-token" not in repr(created)
    assert provider.get_pairing_qr("s23-fixture").payload == "data:image/png;base64,AAAA"
    assert provider.get_connection_status("s23-fixture").state is ConnectionState.CONNECTING
    assert provider.disconnect("s23-fixture").state is ConnectionState.DISCONNECTED
    sent = provider.send_text("s23-fixture", "5511999990000", "oi")
    assert (sent.state, sent.external_message_id) == (MessageState.ACCEPTED, "3EB0SYNTHETIC")
    assert json.loads(t.calls[0][3]) == {
        "instanceName": "s23-fixture",
        "integration": "WHATSAPP-BAILEYS",
        "qrcode": True,
    }
    assert t.calls[0][4] >= 30.0  # create waits ~5 s server-side


def test_create_without_qr_is_connecting() -> None:
    provider, _ = evolution(ok({**fx("create_instance_response"), "qrcode": None}, 201))
    assert provider.create_connection("s23-fixture").state is ConnectionState.CONNECTING


def test_create_timeout_is_uncertain_and_never_safe_to_retry() -> None:
    provider, _ = evolution(TransportTimeout())
    with pytest.raises(ProviderTimeout) as error:
        provider.create_connection("s23-fixture")
    assert not error.value.safe_to_retry


def test_real_qr_image_is_returned_as_transient_data_uri() -> None:
    provider, _ = evolution(ok({"base64": "iVBORw0KGgo=", "code": "2@synthetic", "count": 1}))
    qr = provider.get_pairing_qr("s23-fixture")
    assert qr.payload == "data:image/png;base64,iVBORw0KGgo="
    assert qr.expires_at is not None


def test_connect_edge_cases_from_the_controller() -> None:
    provider, _ = evolution(
        ok(fx("connect_open")),
        ok(fx("connect_qr_not_ready")),
        ok(fx("connect_error_http200")),
        ok(fx("connection_state_close")),
    )
    with pytest.raises(ProviderRejected) as already:
        provider.get_pairing_qr("s23-fixture")
    assert already.value.code == "already_connected"
    with pytest.raises(ProviderUnavailable) as not_ready:
        provider.get_pairing_qr("s23-fixture")
    assert not_ready.value.code == "qr_not_ready" and not_ready.value.safe_to_retry
    with pytest.raises(ProviderRejected) as reported:  # {"error": true} with HTTP 200
        provider.get_pairing_qr("s23-fixture")
    assert reported.value.code == "provider_reported_error"
    with pytest.raises(ProviderProtocolError):  # a state body, not a QR
        provider.get_pairing_qr("s23-fixture")


def test_disconnect_of_an_already_closed_instance_is_idempotent() -> None:
    provider, t = evolution(
        HttpResponse(400, b'{"message":"not connected"}'), ok(fx("connection_state_close"))
    )
    assert provider.disconnect("s23-fixture").state is ConnectionState.DISCONNECTED
    assert [c[0] for c in t.calls] == ["DELETE", "GET"]
    still_open, _ = evolution(HttpResponse(400, b"{}"), ok(fx("connection_state_open")), ok([]))
    with pytest.raises(ProviderRejected):
        still_open.disconnect("s23-fixture")


def test_webhook_fixtures_normalize_and_never_keep_content_or_the_instance_key() -> None:
    provider, _ = evolution()
    opened = provider.normalize_event(fx("webhook_connection_update_open"))
    closed = provider.normalize_event(fx("webhook_connection_update_close"))
    assert opened.connection_state is ConnectionState.CONNECTED
    assert closed.connection_state is ConnectionState.DISCONNECTED
    assert opened.occurred_at.utcoffset() == timedelta(hours=-3)
    assert opened.dedup_key != closed.dedup_key
    qr = provider.normalize_event(fx("webhook_qrcode_updated"))
    assert qr.type is EventType.PAIRING_UPDATE
    receipt = provider.normalize_event(fx("webhook_messages_update_delivered"))
    assert (receipt.external_message_id, receipt.message_state) == (
        "3EB0SYNTHETIC",
        MessageState.DELIVERED,
    )
    received = provider.normalize_event(fx("webhook_messages_update_received"))
    assert received.type is EventType.IGNORED
    inbound = provider.normalize_event(fx("webhook_messages_upsert_inbound"))
    assert inbound.type is EventType.MESSAGE_INBOUND and inbound.sender_ref == "5511999990000"
    for event in (opened, qr, receipt, inbound):
        text = repr(event)
        for secret in ("synthetic-instance-key", "texto privado", "AAAA", "synthetic-qr"):
            assert secret not in text


def test_webhook_registration_matches_the_documented_request_fixture() -> None:
    provider, t = evolution(ok({}, 201))
    expected = fx("webhook_set_request")
    provider.configure_webhook(
        "s23-fixture",
        "https://hooks.example.test/w",
        expected["webhook"]["headers"]["x-salmo23-webhook-secret"],
    )
    assert json.loads(t.calls[0][3]) == expected
