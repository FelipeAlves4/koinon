"""Meta Cloud API as a Communication Center provider: simulated Graph transport only.

No test here ever opens a socket. SQL behaviour (window, consent, tenant isolation) is covered
by supabase/tests/whatsapp_cloud_channel.sql; here the same rules are exercised through the
service, the provider adapter and the HTTP webhook with in-memory doubles.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
from dataclasses import replace
from itertools import count
from typing import Any

import pytest

from app import create_app
from app.application.whatsapp_channels import (
    ChannelService,
    IdempotencyConflict,
    SendRefused,
)
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    ProviderConfigurationError,
    ProviderDisabled,
    ProviderProtocolError,
)
from app.infrastructure.whatsapp import CloudWhatsAppProvider, CredentialCipher
from app.infrastructure.whatsapp_providers import build_provider
from app.infrastructure.whatsapp_providers.cloud import CloudChannelProvider
from app.infrastructure.whatsapp_providers.mock import MockWhatsAppProvider
from tests.test_health import settings
from tests.whatsapp_channel_fakes import (
    DisabledProviderRegistry,
    MemoryChannelStore,
    ProviderRegistry,
)

ORG_A, ORG_B = "aaaaaaaa-0000-4000-8000-000000000001", "bbbbbbbb-0000-4000-8000-000000000002"
NUM_A, NUM_B = "100000000000001", "100000000000002"
IN_WINDOW, OUT_WINDOW, TEMPLATE = "p-window", "p-closed", "t-welcome"
TOKEN_A = "EAAG-token-of-org-a"
KEY = base64.b64encode(b"k" * 32).decode()
APP_SECRET = "app-secret-for-tests-0123456789ab"
SECRET = "s" * 40
PATH = "/api/v1/communication/whatsapp/cloud/webhook"
STAMP = "1797000000"


def ctx(org: str = ORG_A, role: str = "gestor") -> TenantContext:
    return TenantContext(org, AuthenticatedPrincipal("user-" + org[:4]), role)


class Binding:
    def __init__(self) -> None:
        cipher = CredentialCipher(KEY)
        self.sealed = {NUM_A: (ORG_A, cipher.encrypt(TOKEN_A, ORG_A, NUM_A))}

    def connection(self, organization_id: str) -> dict[str, Any] | None:
        return {"phoneNumberId": NUM_A, "wabaId": "200000"} if organization_id == ORG_A else None

    def credential(self, external_id: str) -> dict[str, Any] | None:
        row = self.sealed.get(external_id)
        return (
            None
            if row is None
            else {"organizationId": row[0], "wabaId": "200000", "ciphertext": row[1]}
        )


class Recipients:
    """Consent + window: IN_WINDOW wrote recently, OUT_WINDOW did not; both consented."""

    def authorized_number(self, organization_id: str, person_id: str, purpose: str) -> str | None:
        raise AssertionError("the Cloud path must use cloud_authorization")

    def cloud_authorization(
        self, organization_id: str, person_id: str, purpose: str, kind: str
    ) -> tuple[str | None, str | None]:
        if organization_id != ORG_A or person_id not in {IN_WINDOW, OUT_WINDOW}:
            return None, "nao_encontrado"
        if kind == "livre" and person_id == OUT_WINDOW:
            return None, "fora_da_janela"
        return "5511999990000", None

    def options(
        self, organization_id: str, purpose: str, search: str | None, limit: int
    ) -> list[dict[str, str]]:
        return []


class Templates:
    def templates(self, organization_id: str) -> list[dict[str, Any]]:
        return []

    def render(
        self, organization_id: str, person_id: str, template_id: str, texts: dict[str, str] | None
    ) -> dict[str, Any] | None:
        if (
            organization_id != ORG_A
            or template_id != TEMPLATE
            or person_id not in {IN_WINDOW, OUT_WINDOW}
        ):
            return None
        return {
            "name": "boas_vindas",
            "purpose": "acolhimento",
            "language": "pt_BR",
            "parameters": ["Ana", "Igreja Teste"],
            "renderedLength": 30,
        }


class Graph:
    """Scripted graph.facebook.com: records requests, answers with the next scripted reply."""

    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.replies: list[tuple[int, object] | Exception] = []
        self.counter = count(1)

    def factory(self, host: str, timeout: float) -> Any:
        assert host == "graph.facebook.com"
        graph = self

        class Connection:
            def connect(self) -> None:
                reply = graph.replies[0] if graph.replies else None
                if isinstance(reply, ConnectionError):
                    graph.replies.pop(0)
                    raise reply

            def request(
                self,
                method: str,
                path: str,
                body: bytes | None = None,
                headers: dict[str, str] | None = None,
            ) -> None:
                graph.requests.append(
                    {
                        "method": method,
                        "path": path,
                        "headers": headers or {},
                        "body": json.loads(body) if body else None,
                    }
                )

            def getresponse(self) -> Any:
                reply = (
                    graph.replies.pop(0)
                    if graph.replies
                    else (200, {"messages": [{"id": f"wamid.OUT{next(graph.counter):04d}"}]})
                )
                if isinstance(reply, Exception):
                    raise reply
                status, payload = reply

                class Response:
                    pass

                response = Response()
                response.status = status  # type: ignore[attr-defined]
                response.read = lambda _n=0: json.dumps(payload).encode()  # type: ignore[attr-defined]
                return response

            def close(self) -> None:
                pass

        return Connection()


def build(graph: Graph | None = None):
    graph = graph or Graph()
    provider = CloudChannelProvider(
        CloudWhatsAppProvider("v27.0", connection=graph.factory), CredentialCipher(KEY), Binding()
    )
    store = MemoryChannelStore()
    service = ChannelService(
        ProviderRegistry({provider.name: provider}),
        store,
        Recipients(),
        fingerprint_secrets=(SECRET,),
        templates=Templates(),
    )
    return service, store, graph, provider


def connected(service: ChannelService, graph: Graph, org: str = ORG_A):
    graph.replies.append((200, {"data": [{"id": NUM_A, "display_phone_number": "+55 11 0000"}]}))
    channel = service.create_channel(ctx(org), "cloud")
    assert channel.state is ConnectionState.CONNECTED
    return channel


def test_channel_uses_the_organizations_own_number_and_decrypts_the_token_server_side() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    assert channel.provider == "cloud" and channel.external_instance_id == NUM_A
    assert graph.requests[0]["headers"]["Authorization"] == f"Bearer {TOKEN_A}"
    assert "200000/phone_numbers" in graph.requests[0]["path"]


def test_organization_without_a_configured_number_cannot_create_a_channel() -> None:
    service, store, _, _ = build()
    with pytest.raises(ProviderConfigurationError):
        service.create_channel(ctx(ORG_B), "cloud")
    assert store.channels == {}


def test_number_outside_the_declared_account_marks_the_channel_failed() -> None:
    service, _, graph, _ = build()
    graph.replies.append((200, {"data": [{"id": "999"}]}))
    channel = service.create_channel(ctx(), "cloud")
    assert channel.state is ConnectionState.FAILED


def test_free_text_inside_the_window_is_accepted_and_never_marked_delivered() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    record = service.send_text(ctx(), channel.id, IN_WINDOW, "Olá", "key-0000001")
    assert (record.state, record.created) == (MessageState.ACCEPTED, True)
    sent = graph.requests[-1]
    assert sent["path"] == f"/v27.0/{NUM_A}/messages" and sent["body"]["type"] == "text"


def test_free_text_outside_the_window_is_refused_without_calling_meta() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    before = len(graph.requests)
    with pytest.raises(SendRefused) as refused:
        service.send_text(ctx(), channel.id, OUT_WINDOW, "Olá", "key-0000002")
    assert refused.value.code == "outside_window" and len(graph.requests) == before


def test_template_goes_outside_the_window_and_is_idempotent() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    first = service.send_template(ctx(), channel.id, OUT_WINDOW, TEMPLATE, None, "key-0000003")
    again = service.send_template(ctx(), channel.id, OUT_WINDOW, TEMPLATE, None, "key-0000003")
    assert first.created and not again.created and first.id == again.id
    sends = [r for r in graph.requests if r["path"].endswith("/messages")]
    assert len(sends) == 1
    template = sends[0]["body"]["template"]
    assert template["name"] == "boas_vindas" and template["language"] == {"code": "pt_BR"}
    assert [p["text"] for p in template["components"][0]["parameters"]] == ["Ana", "Igreja Teste"]


def test_same_key_for_another_person_conflicts() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    service.send_template(ctx(), channel.id, OUT_WINDOW, TEMPLATE, None, "key-0000004")
    with pytest.raises(IdempotencyConflict):
        service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000004")


def test_unknown_foreign_or_unapproved_template_is_refused() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    before = len(graph.requests)
    for template in ("t-other-tenant", "t-paused"):
        with pytest.raises(SendRefused) as refused:
            service.send_template(ctx(), channel.id, IN_WINDOW, template, None, "key-0000005")
        assert refused.value.code == "template_not_available"
    assert len(graph.requests) == before


def test_another_organization_cannot_use_the_channel() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    from app.application.whatsapp_channels import ChannelAccessDenied

    with pytest.raises(ChannelAccessDenied):
        service.send_template(ctx(ORG_B), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000006")


@pytest.mark.parametrize(
    ("reply", "state"),
    [
        ((400, {"error": {"code": 131047}}), MessageState.FAILED),  # re-engagement required
        ((400, {"error": {"code": 130429}}), MessageState.FAILED),  # transient: nothing sent
        ((401, {"error": {"code": 190}}), MessageState.FAILED),  # token problem
        ((500, {}), MessageState.DELIVERY_UNKNOWN),  # may have been sent
        (TimeoutError(), MessageState.DELIVERY_UNKNOWN),  # no answer
        (ConnectionRefusedError(), MessageState.FAILED),  # nothing left the host
    ],
)
def test_failures_are_classified_and_never_retried(reply: Any, state: MessageState) -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    graph.replies.append(reply)
    record = service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000007")
    assert record.state is state
    assert len([r for r in graph.requests if r["path"].endswith("/messages")]) <= 1


def test_a_cloud_channel_is_never_driven_through_another_provider() -> None:
    service, store, graph, provider = build()
    channel = connected(service, graph)
    mock = MockWhatsAppProvider("test")
    other = ChannelService(
        ProviderRegistry({"mock": mock}), store, Recipients(), fingerprint_secrets=(SECRET,)
    )
    with pytest.raises(ProviderDisabled):
        other.refresh_status(ctx(), channel.id)
    with pytest.raises(ProviderDisabled):
        other.send_text(ctx(), channel.id, IN_WINDOW, "x", "key-0000008")


def payload(
    number: str = NUM_A,
    statuses: list[dict] | None = None,
    messages: list[dict] | None = None,
    field: str = "messages",
) -> dict[str, Any]:
    value: dict[str, Any] = {"metadata": {"phone_number_id": number}}
    if statuses is not None:
        value["statuses"] = statuses
    if messages is not None:
        value["messages"] = messages
    return {
        "object": "whatsapp_business_account",
        "entry": [{"id": "200000", "changes": [{"field": field, "value": value}]}],
    }


def status(message: str, name: str, errors: list[dict] | None = None) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": message,
        "status": name,
        "timestamp": STAMP,
        "recipient_id": "5511999990000",
    }
    if errors:
        item["errors"] = errors
    return item


def test_normalization_of_a_batch_keeps_only_minimal_data() -> None:
    _, _, _, provider = build()
    events = provider.normalize_events(
        payload(
            statuses=[
                status("wamid.A", "delivered"),
                status("wamid.B", "failed", [{"code": 131026}]),
                status("wamid.C", "unknown_state"),
                {"id": "x"},
            ],
            messages=[
                {
                    "id": "wamid.IN1",
                    "from": "5511999990000",
                    "timestamp": STAMP,
                    "type": "text",
                    "text": {"body": "PARAR"},
                },
                {
                    "id": "wamid.IN2",
                    "from": "5511999990000",
                    "timestamp": STAMP,
                    "type": "image",
                    "image": {"id": "media"},
                },
            ],
        )
    )
    kinds = [EventType.MESSAGE_STATUS] * 2 + [EventType.MESSAGE_INBOUND] * 2
    assert [e.type for e in events] == kinds
    assert events[1].failure_code == "131026" and events[1].message_state is MessageState.FAILED
    assert events[2].keyword == "PARAR" and events[3].keyword is None
    assert all(not hasattr(e, "text") for e in events)


def test_payload_of_another_shape_is_a_protocol_error_and_other_fields_are_ignored() -> None:
    _, _, _, provider = build()
    with pytest.raises(ProviderProtocolError):
        provider.normalize_events({"object": "page"})
    assert provider.normalize_events(payload(statuses=[status("w", "read")], field="other")) == []


def test_receipts_dedup_out_of_order_and_tenant_binding() -> None:
    service, store, graph, _ = build()
    channel = connected(service, graph)
    sent = service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000009")
    wamid = store.msgs[sent.id]["external"]
    read = payload(statuses=[status(wamid, "read")])
    assert service.ingest_event("cloud", read) == "processed"
    assert store.msgs[sent.id]["state"] is MessageState.READ
    assert service.ingest_event("cloud", read) == "duplicate"
    # a delivery receipt that arrives after "read" never moves the state back
    assert service.ingest_event("cloud", payload(statuses=[status(wamid, "delivered")])) == "stale"
    assert store.msgs[sent.id]["state"] is MessageState.READ
    # the same message id reported for another organization's number changes nothing
    assert (
        service.ingest_event("cloud", payload(NUM_B, [status(wamid, "failed")]))
        == "unknown_instance"
    )
    assert store.msgs[sent.id]["state"] is MessageState.READ


def test_build_provider_is_off_by_default_and_fails_closed() -> None:
    base = replace(settings(), wa_connections_enabled=True, wa_connections_provider="cloud")
    with pytest.raises(ProviderDisabled):
        build_provider(base, "cloud", cloud_binding=Binding())
    enabled = replace(base, wa_cloud_enabled=True)
    with pytest.raises(ProviderConfigurationError):
        build_provider(enabled, "cloud", cloud_binding=Binding())  # no key, no app secret
    full = replace(enabled, whatsapp_credential_key=KEY, whatsapp_app_secret=APP_SECRET)
    with pytest.raises(ProviderConfigurationError):
        build_provider(full, "cloud", cloud_binding=None)
    assert isinstance(build_provider(full, "cloud", cloud_binding=Binding()), CloudChannelProvider)
    # selecting another provider never falls back to Cloud, and vice versa
    assert (
        build_provider(replace(full, wa_mock_enabled=True, environment="test"), "mock").name
        == "mock"
    )


def http_client(active: str = "cloud"):
    graph = Graph()
    cfg = replace(settings(), whatsapp_app_secret=APP_SECRET, whatsapp_verify_token="verify-me-123")
    app = create_app(cfg)
    service, store, graph, provider = build(graph)
    if active != "cloud":
        mock = MockWhatsAppProvider("test")
        service = ChannelService(
            ProviderRegistry({"mock": mock}), store, Recipients(), fingerprint_secrets=(SECRET,)
        )
    app.extensions["koinon_channel_service"] = service
    return app.test_client(), service, store, graph


def sign(raw: bytes, secret: str = APP_SECRET) -> dict[str, str]:
    digest = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return {"X-Hub-Signature-256": f"sha256={digest}", "Content-Type": "application/json"}


def test_verification_challenge_requires_the_token_and_the_cloud_provider() -> None:
    client, *_ = http_client()
    good = client.get(
        PATH,
        query_string={
            "hub.mode": "subscribe",
            "hub.verify_token": "verify-me-123",
            "hub.challenge": "1158201444",
        },
    )
    assert (good.status_code, good.get_data(as_text=True)) == (200, "1158201444")
    for params in (
        {"hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "1"},
        {"hub.mode": "unsubscribe", "hub.verify_token": "verify-me-123", "hub.challenge": "1"},
        {"hub.mode": "subscribe", "hub.challenge": "1"},
    ):
        assert client.get(PATH, query_string=params).status_code == 403
    off, *_ = http_client(active="mock")
    assert (
        off.get(
            PATH,
            query_string={
                "hub.mode": "subscribe",
                "hub.verify_token": "verify-me-123",
                "hub.challenge": "1",
            },
        ).status_code
        == 404
    )


def test_signature_is_checked_over_the_exact_body() -> None:
    client, service, store, graph = http_client()
    channel = connected(service, graph)
    sent = service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000010")
    wamid = store.msgs[sent.id]["external"]
    raw = json.dumps(payload(statuses=[status(wamid, "delivered")])).encode()
    assert client.post(PATH, data=raw).status_code == 401
    assert client.post(PATH, data=raw, headers=sign(raw, "another-secret")).status_code == 401
    assert client.post(PATH, data=raw + b" ", headers=sign(raw)).status_code == 401
    assert store.msgs[sent.id]["state"] is MessageState.ACCEPTED
    ok = client.post(PATH, data=raw, headers=sign(raw))
    assert (ok.status_code, ok.json) == (200, {"result": "accepted"})
    assert store.msgs[sent.id]["state"] is MessageState.DELIVERED
    assert client.post(PATH, data=raw, headers=sign(raw)).status_code == 200  # duplicate


def test_webhook_rejects_bad_json_oversize_and_inactive_provider() -> None:
    client, *_ = http_client()
    bad = b"not json"
    assert client.post(PATH, data=bad, headers=sign(bad)).status_code == 400
    huge = b" " * 1_000_001
    assert client.post(PATH, data=huge, headers=sign(huge)).status_code == 413
    off, *_ = http_client(active="mock")
    raw = json.dumps(payload(statuses=[status("w", "read")])).encode()
    assert off.post(PATH, data=raw, headers=sign(raw)).status_code == 404


def test_inbound_message_is_acknowledged_without_storing_its_text() -> None:
    client, service, store, graph = http_client()
    connected(service, graph)
    raw = json.dumps(
        payload(
            messages=[
                {
                    "id": "wamid.IN9",
                    "from": "5511999990000",
                    "timestamp": STAMP,
                    "type": "text",
                    "text": {"body": "segredo da conversa"},
                }
            ]
        )
    ).encode()
    assert client.post(PATH, data=raw, headers=sign(raw)).status_code == 200
    assert "segredo" not in json.dumps(store.channels, default=str)
    assert ("cloud", f"cloud:{NUM_A}:message_inbound:wamid.IN9") in store.events


# -- validação real (11/12/2026): regressões ---------------------------------------------------
def test_a_rejected_send_returns_failed_with_the_provider_code_not_a_success() -> None:
    """Meta error 131030 (recipient not in the allowed list): the record is failed and says why."""
    from app.presentation.whatsapp_channels import _failure

    service, _, graph, _ = build()
    channel = connected(service, graph)
    graph.replies.append((400, {"error": {"code": 131030}}))
    record = service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000031")
    assert record.state is MessageState.FAILED
    assert record.failure_code == "131030"
    text = _failure(record.failure_code)
    assert text is not None and "lista de autorizados" in text
    # the same intent replays the same failed result and never reaches Meta a second time
    again = service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000031")
    assert again.created is False
    assert len([r for r in graph.requests if r["path"].endswith("/messages")]) == 1


def test_an_accepted_send_carries_no_failure() -> None:
    service, _, graph, _ = build()
    channel = connected(service, graph)
    record = service.send_template(ctx(), channel.id, IN_WINDOW, TEMPLATE, None, "key-0000032")
    assert record.state is MessageState.ACCEPTED and record.failure_code is None


def test_a_link_of_another_provider_can_be_disconnected_without_calling_any_provider() -> None:
    """Mock link left behind while Cloud is the active provider: closing it must not deadlock."""
    service, store, graph, _ = build()
    mock = MockWhatsAppProvider("test")
    legacy = ChannelService(
        ProviderRegistry({"mock": mock}), store, Recipients(), fingerprint_secrets=(SECRET,)
    )
    old = legacy.create_channel(ctx(), "mock")
    requests_before = len(graph.requests)
    closed = service.disconnect(ctx(), old.id)  # the active provider is cloud
    assert closed.state is ConnectionState.DISCONNECTED
    assert len(graph.requests) == requests_before  # nothing went to Meta
    # and the church can now create its Cloud connection
    assert connected(service, graph).state is ConnectionState.CONNECTED


def test_disconnect_still_requires_the_owning_organization_and_the_manager_role() -> None:
    from app.application.whatsapp_channels import ChannelAccessDenied

    service, store, graph, _ = build()
    mock = MockWhatsAppProvider("test")
    legacy = ChannelService(
        ProviderRegistry({"mock": mock}), store, Recipients(), fingerprint_secrets=(SECRET,)
    )
    old = legacy.create_channel(ctx(), "mock")
    with pytest.raises(ChannelAccessDenied):
        service.disconnect(ctx(ORG_B), old.id)
    with pytest.raises(ChannelAccessDenied):
        service.disconnect(ctx(role="colaborador"), old.id)
    assert store.channels[old.id]["state"] is not ConnectionState.DISCONNECTED


def test_a_link_can_be_closed_when_no_provider_is_enabled() -> None:
    service, store, graph, _ = build()
    channel = connected(service, graph)

    def off() -> Any:
        raise ProviderDisabled("off")

    closed = ChannelService(
        DisabledProviderRegistry(), store, Recipients(), fingerprint_secrets=(SECRET,)
    ).disconnect(ctx(), channel.id)
    assert closed.state is ConnectionState.DISCONNECTED
