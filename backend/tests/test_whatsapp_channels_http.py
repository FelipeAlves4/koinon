"""HTTP contract of the Communication Center (in-memory store; SQL is covered separately)."""

from __future__ import annotations

from dataclasses import replace
from itertools import count

import pytest

from app import create_app
from app.application.authorization import AuthenticationError, AuthorizationService
from app.application.whatsapp_channels import ChannelService
from app.domain.auth import AuthenticatedPrincipal, Membership, Organization
from app.domain.whatsapp_provider import MessageState
from app.infrastructure.whatsapp_providers.mock import MockWhatsAppProvider
from tests.test_health import settings
from tests.whatsapp_channel_fakes import MemoryChannelStore, ProviderRegistry

ORG_A = "11111111-1111-4111-8111-111111111111"
ORG_B = "22222222-2222-4222-8222-222222222222"
PERSON = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
SECRET = "k" * 40
AUTH = {"Authorization": "Bearer valid"}


class Auth:
    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        if token != "valid":
            raise AuthenticationError("invalid")
        return AuthenticatedPrincipal("user-a")


class Tenants:
    def __init__(self, role: str = "gestor", status: str = "active") -> None:
        self.role, self.status = role, status

    def active_membership(self, token: str, user_id: str, organization_id: str):
        # user-a belongs to ORG_A only
        if organization_id != ORG_A:
            return None
        return Membership(organization_id, user_id, self.role, True)

    def organization(self, token: str, organization_id: str) -> Organization:
        return Organization(organization_id, self.status)


class Policy:
    def authorized_number(self, organization_id, person_id, purpose):
        return "5511999990000" if (organization_id, person_id) == (ORG_A, PERSON) else None

    def options(self, organization_id, purpose, search, limit):
        return [{"id": PERSON, "name": "Pessoa Sintética"}] if organization_id == ORG_A else []


def make(role="gestor", status="active", simulation=True, wired=True, **overrides):
    cfg = replace(settings(), wa_simulation_enabled=simulation, **overrides)
    app = create_app(cfg)
    app.extensions["koinon_auth_provider"] = Auth()
    app.extensions["koinon_authorization"] = AuthorizationService(Tenants(role, status))
    mock = MockWhatsAppProvider("test")
    store = MemoryChannelStore()
    ids = count(1)
    if wired:
        app.extensions["koinon_channel_service"] = ChannelService(
            ProviderRegistry({"mock": mock}),
            store,
            Policy(),
            lambda: f"s23-{next(ids):06d}",
            fingerprint_secrets=(SECRET,),
            simulation_enabled=simulation,
        )
    return app.test_client(), store, mock


def url(org=ORG_A, suffix=""):
    return f"/api/v1/communication/organizations/{org}/channels{suffix}"


def connect(client):
    created = client.post(url(), headers=AUTH, json={"provider": "mock"})
    assert created.status_code == 201
    channel = created.json
    done = client.post(
        url(suffix=f"/{channel['id']}/simulate"), headers=AUTH, json={"kind": "complete_pairing"}
    )
    assert done.status_code == 200, done.json
    return channel["id"]


def test_module_absent_is_a_plain_404():
    client, _, _ = make(wired=False)
    assert client.get(url(), headers=AUTH).status_code == 404


def test_authn_authz_and_roles():
    client, _, _ = make()
    assert client.get(url()).status_code == 401
    assert client.get(url(ORG_B), headers=AUTH).status_code == 403  # not a member
    reader, _, _ = make(role="leitor")
    assert reader.get(url(), headers=AUTH).status_code == 403
    suspended, _, _ = make(status="suspended")
    assert suspended.get(url(), headers=AUTH).status_code == 403


def test_full_journey_contract_and_no_leaks():
    client, _, _ = make()
    providers = client.get(url(suffix="/providers"), headers=AUTH)
    assert providers.status_code == 200 and providers.json == {"items": [{"provider": "mock"}]}
    channel_id = connect(client)
    body = client.get(url(suffix=f"/{channel_id}"), headers=AUTH).json
    assert body["state"] == "connected" and body["simulated"] is True
    assert set(body) == {
        "id",
        "provider",
        "state",
        "simulated",
        "lastChangeAt",
        "lastFailure",
        "phoneNumber",
        "sendingPaused",
        "capabilities",
    }
    sent = client.post(
        url(suffix=f"/{channel_id}/messages"),
        headers={**AUTH, "Idempotency-Key": "send-key-0001"},
        json={"personId": PERSON, "text": "Olá"},
    )
    assert sent.status_code == 202 and sent.json["state"] == "accepted"
    again = client.post(
        url(suffix=f"/{channel_id}/messages"),
        headers={**AUTH, "Idempotency-Key": "send-key-0001"},
        json={"personId": PERSON, "text": "Olá"},
    )
    assert again.status_code == 200 and again.json["id"] == sent.json["id"]
    page = client.get(url(suffix=f"/{channel_id}/messages"), headers=AUTH)
    assert page.status_code == 200 and page.headers["Cache-Control"] == "no-store"
    text = page.get_data(as_text=True)
    assert "Olá" not in text and "5511" not in text and "s23-" not in text
    assert page.json["items"][0]["contentStored"] is False
    delivered = client.post(
        url(suffix=f"/{channel_id}/simulate"),
        headers=AUTH,
        json={"kind": "delivered", "messageId": sent.json["id"]},
    )
    assert delivered.json == {"outcome": "processed"}
    assert client.get(url(suffix=f"/{channel_id}/events"), headers=AUTH).status_code == 200
    assert client.get(url(suffix=f"/{channel_id}/summary"), headers=AUTH).json["processed"] == 1
    assert (
        client.post(url(suffix=f"/{channel_id}/disconnect"), headers=AUTH).json["state"]
        == "disconnected"
    )


def test_channel_creation_rejects_client_owned_instance_ids_and_unavailable_providers():
    client, store, _ = make()
    invalid = client.post(
        url(), headers=AUTH, json={"provider": "mock", "externalInstanceId": "foreign"}
    )
    assert invalid.status_code == 400
    unavailable = client.post(url(), headers=AUTH, json={"provider": "evolution"})
    assert unavailable.status_code == 503
    assert store.channels == {}


def test_channel_pause_is_manager_only_and_refuses_new_sends():
    client, _, mock = make()
    channel_id = connect(client)
    path = url(suffix=f"/{channel_id}/pause")
    paused = client.post(path, headers=AUTH, json={"paused": True})
    assert paused.status_code == 200 and paused.json["sendingPaused"] is True
    send = client.post(url(suffix=f"/{channel_id}/messages"), headers={
        **AUTH, "Idempotency-Key": "pause-send-0001"}, json={"personId": PERSON, "text": "oi"})
    assert send.status_code == 423 and send.json == {"error": "sending_paused"}
    assert mock.sent == []
    reader, _, _ = make(role="leitor")
    assert reader.post(path, headers=AUTH, json={"paused": False}).status_code == 403
    malformed = client.post(path, headers=AUTH, json={"paused": "true"})
    assert malformed.status_code == 400


def test_idempotency_key_reuse_with_other_content_is_409():
    client, _, mock = make()
    channel_id = connect(client)
    headers = {**AUTH, "Idempotency-Key": "send-key-0002"}
    path = url(suffix=f"/{channel_id}/messages")
    assert (
        client.post(path, headers=headers, json={"personId": PERSON, "text": "um"}).status_code
        == 202
    )
    other = client.post(path, headers=headers, json={"personId": PERSON, "text": "dois"})
    assert other.status_code == 409 and other.json == {"error": "idempotency_conflict"}
    assert len(mock.sent) == 1


def test_recipient_without_authorization_and_validation():
    client, _, mock = make()
    channel_id = connect(client)
    path = url(suffix=f"/{channel_id}/messages")
    key = {**AUTH, "Idempotency-Key": "send-key-0003"}
    stranger = client.post(
        path, headers=key, json={"personId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "text": "oi"}
    )
    assert stranger.status_code == 422 and stranger.json == {"error": "recipient_not_authorized"}
    assert (
        client.post(path, headers=AUTH, json={"personId": PERSON, "text": "x"}).status_code == 400
    )  # key required
    assert (
        client.post(
            path, headers=key, json={"personId": PERSON, "text": "x", "phone": "5511"}
        ).status_code
        == 400
    )
    assert client.post(path, headers=key, json={"personId": "nope", "text": "x"}).status_code == 400
    assert client.post(path, headers=key, json={"personId": PERSON, "text": ""}).status_code == 422
    assert mock.sent == []


def test_cross_tenant_channel_is_indistinguishable_from_missing():
    client, store, _ = make()
    other = store.register(ORG_B, "mock", "s23-other")
    missing = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
    for target in (other, missing):
        assert client.get(url(suffix=f"/{target}"), headers=AUTH).status_code == 404
    assert client.post(url(suffix=f"/{other}/refresh"), headers=AUTH).status_code == 404
    assert client.get(url(suffix=f"/{other}/messages"), headers=AUTH).status_code == 404


def test_simulation_is_unavailable_when_disabled_and_in_production():
    client, _, _ = make(simulation=False)
    created = client.post(url(), headers=AUTH, json={"provider": "mock"}).json
    assert (
        client.post(
            url(suffix=f"/{created['id']}/simulate"),
            headers=AUTH,
            json={"kind": "complete_pairing"},
        ).status_code
        == 404
    )


def test_simulation_flag_is_ignored_outside_development_and_test(monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("KOINON_WHATSAPP_SIMULATION_ENABLED", "true")
    monkeypatch.setenv("KOINON_ENV", "test")
    assert Settings.from_environment().wa_simulation_enabled is True
    monkeypatch.setenv("KOINON_ENV", "development")
    assert Settings.from_environment().wa_simulation_enabled is True
    monkeypatch.setenv("KOINON_ENV", "production")
    monkeypatch.setenv("KOINON_CORS_ALLOWED_ORIGINS", "https://app.example.test")
    assert Settings.from_environment().wa_simulation_enabled is False
    monkeypatch.setenv("KOINON_EVOLUTION_ENABLED", "true")
    monkeypatch.setenv("KOINON_WHATSAPP_SIMULATION_ENABLED", "false")
    monkeypatch.setenv("KOINON_WHATSAPP_MOCK_ENABLED", "false")
    assert Settings.from_environment().evolution_enabled is True
    monkeypatch.setenv("KOINON_WHATSAPP_SIMULATION_ENABLED", "true")
    with pytest.raises(RuntimeError, match="Evolution cannot run with Mock or simulation"):
        Settings.from_environment()
    monkeypatch.setenv("KOINON_WHATSAPP_SIMULATION_ENABLED", "false")
    monkeypatch.setenv("KOINON_WHATSAPP_MOCK_ENABLED", "true")
    with pytest.raises(RuntimeError, match="Evolution cannot run with Mock or simulation"):
        Settings.from_environment()


def test_mock_is_refused_in_production_and_module_failure_is_503():
    client, _, _ = make()
    app = client.application
    app.extensions["koinon_channel_service"] = ChannelService(
        ProviderRegistry({}), MemoryChannelStore(), Policy(), fingerprint_secrets=(SECRET,)
    )
    response = client.post(url(), headers=AUTH, json={"provider": "mock"})
    assert response.status_code == 503 and response.json == {"error": "module_unavailable"}


def test_real_channel_reports_disabled_provider_and_simulation_mismatch():
    client, store, mock = make()
    channel_id = store.register(ORG_A, "evolution", "s23-real-channel")

    # Ordinary operations resolve the persisted provider and report it unavailable.
    disabled = client.post(url(suffix=f"/{channel_id}/refresh"), headers=AUTH)
    assert disabled.status_code == 503
    assert disabled.json == {"error": "module_unavailable"}

    # Simulation is only for mock channels and rejects before provider resolution.
    simulation = client.post(
        url(suffix=f"/{channel_id}/simulate"), headers=AUTH, json={"kind": "inbound"}
    )
    assert simulation.status_code == 409
    assert simulation.json == {"error": "provider_mismatch"}
    assert mock.sent == []


def test_pagination_limits_and_filters_are_validated():
    client, _, _ = make()
    channel_id = connect(client)
    for query in ("?limit=0", "?limit=51", "?limit=x", "?cursor=bad", "?type=nope"):
        assert (
            client.get(url(suffix=f"/{channel_id}/events") + query, headers=AUTH).status_code == 400
        )


def test_recipient_options_are_minimal():
    client, _, _ = make()
    items = client.get(url(suffix="/recipients"), headers=AUTH).json["items"]
    assert items == [{"id": PERSON, "name": "Pessoa Sintética"}]
    assert client.get(url(suffix="/recipients?purpose=x"), headers=AUTH).status_code == 400


@pytest.mark.parametrize("kind", ["read", "failed"])
def test_simulated_receipts_reach_the_message(kind):
    client, store, _ = make()
    channel_id = connect(client)
    sent = client.post(
        url(suffix=f"/{channel_id}/messages"),
        headers={**AUTH, "Idempotency-Key": f"send-key-{kind}-01"},
        json={"personId": PERSON, "text": "a"},
    )
    client.post(
        url(suffix=f"/{channel_id}/simulate"),
        headers=AUTH,
        json={"kind": kind, "messageId": sent.json["id"]},
    )
    assert store.msgs[sent.json["id"]]["state"].value == kind


def test_reconcile_command_is_operator_only_and_never_resends():
    client, store, mock = make()
    channel_id = connect(client)
    sent = client.post(
        url(suffix=f"/{channel_id}/messages"),
        headers={**AUTH, "Idempotency-Key": "send-key-recon-1"},
        json={"personId": PERSON, "text": "a"},
    )
    store.msgs[sent.json["id"]]["state"] = MessageState.PROCESSING
    runner = client.application.test_cli_runner()
    result = runner.invoke(args=["whatsapp-channels", "reconcile"])
    assert result.exit_code == 0 and "reconciled=1" in result.output
    assert store.msgs[sent.json["id"]]["state"] is MessageState.DELIVERY_UNKNOWN
    assert len(mock.sent) == 1  # nothing was resent
    assert runner.invoke(args=["whatsapp-channels", "reconcile", "--window", "5"]).exit_code != 0


def test_reconcile_command_fails_clearly_when_the_module_is_off():
    client, _, _ = make(wired=False)
    result = client.application.test_cli_runner().invoke(args=["whatsapp-channels", "reconcile"])
    assert result.exit_code != 0 and "not enabled" in result.output


def test_scheduled_reconcile_task_is_database_only_and_survives_an_outage():
    from app.celery_app import reconcile_channels
    from app.infrastructure.whatsapp import WhatsAppUnavailable

    class Store:
        def __init__(self, fail: bool) -> None:
            self.fail, self.windows = fail, []

        def reconcile(self, window: int) -> int:
            self.windows.append(window)
            if self.fail:
                raise WhatsAppUnavailable("down")
            return 3

    ok, down = Store(False), Store(True)
    assert reconcile_channels(ok) == 3 and ok.windows == [900]
    assert reconcile_channels(down) == 0 and down.windows == [900]
