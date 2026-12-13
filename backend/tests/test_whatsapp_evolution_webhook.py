"""Evolution webhook endpoint + webhook registration on channel creation (simulated transport)."""

from __future__ import annotations

import json
from pathlib import Path

from app.application.whatsapp_channels import ChannelService
from app.domain.whatsapp_provider import ProviderTimeout
from tests.test_whatsapp_channels_http import ORG_A, make
from tests.whatsapp_channel_fakes import MemoryChannelStore, ProviderRegistry

SECRET = "w" * 40
HEADER = "x-salmo23-webhook-secret"
FIX = Path(__file__).parent / "fixtures" / "evolution_2_3_8"
PATH = "/api/v1/communication/whatsapp/evolution/webhook"


class WebhookService:
    """Synthetic enabled endpoint; provider execution is covered by its own contract tests."""

    def provider_enabled(self, provider_name: str) -> bool:
        return provider_name == "evolution"

    def ingest_event(self, provider_name: str, payload: object) -> str:
        assert provider_name == "evolution"
        return "unknown_instance"


def webhook_client(**overrides):
    client, _, _ = make(**overrides)
    service = client.application.extensions["koinon_channel_service"]
    service.provider_enabled = WebhookService().provider_enabled
    service.ingest_event = WebhookService().ingest_event
    return client


def test_webhook_rejects_missing_or_wrong_secret_and_absent_module():
    client = webhook_client(evolution_webhook_secret=SECRET)
    payload = json.loads((FIX / "webhook_connection_update_open.json").read_text("utf-8"))
    assert client.post(PATH, json=payload).status_code == 401
    assert client.post(PATH, json=payload, headers={HEADER: "x" * 40}).status_code == 401
    absent, _, _ = make(wired=False, evolution_webhook_secret=SECRET)
    assert absent.post(PATH, json=payload, headers={HEADER: SECRET}).status_code == 404


def test_webhook_unset_secret_never_authenticates():
    client = webhook_client()
    assert client.post(PATH, json={}, headers={HEADER: ""}).status_code == 401
    assert client.post(PATH, json={}, headers={HEADER: "a" * 40}).status_code == 401


def test_webhook_with_secret_answers_uniformly_and_bad_json_is_400():
    client = webhook_client(evolution_webhook_secret=SECRET)
    ok = client.post(PATH, json={"event": "unknown", "instance": "nope"}, headers={HEADER: SECRET})
    assert ok.status_code == 200 and ok.json == {"result": "accepted"}
    bad = client.post(
        PATH, data="not json", content_type="application/json", headers={HEADER: SECRET}
    )
    assert bad.status_code == 400


def test_create_registers_webhook_and_failure_marks_channel_failed():
    import pytest

    from app.domain.auth import AuthenticatedPrincipal, TenantContext
    from app.domain.whatsapp_provider import ConnectionInfo, ConnectionState

    calls: list[tuple[str, str, str]] = []
    fail = {"on": False}

    class Provider:
        name = "evolution"

        def create_connection(self, external_id):
            return ConnectionInfo(external_id, ConnectionState.CONNECTING)

        def configure_webhook(self, external_id, url_, shared_secret):
            calls.append((external_id, url_, shared_secret))
            if fail["on"]:
                raise ProviderTimeout()

    ids = iter(["s23-000001", "s23-000002"])
    store = MemoryChannelStore()
    service = ChannelService(
        ProviderRegistry({"evolution": Provider()}),
        store,
        None,
        lambda: next(ids),
        webhook_url="http://api:8000/hook",
        webhook_secret=SECRET,
    )
    ctx = TenantContext(ORG_A, AuthenticatedPrincipal("user-a"), "gestor")
    channel = service.create_channel(ctx, "evolution")
    assert calls == [("s23-000001", "http://api:8000/hook", SECRET)]
    assert channel.state is ConnectionState.CONNECTING
    fail["on"] = True
    other = TenantContext(
        "22222222-2222-4222-8222-222222222222", AuthenticatedPrincipal("u"), "gestor"
    )
    with pytest.raises(ProviderTimeout):
        service.create_channel(other, "evolution")
    failed = [c for c in service.list_channels(other) if c.state is ConnectionState.DEGRADED]
    assert len(failed) == 1
