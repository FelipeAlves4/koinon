from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from app.application.whatsapp_campaigns import EvolutionCampaignDispatcher
from app.application.whatsapp_channels import SendRefused
from app.domain.whatsapp_provider import MessageState


class Store:
    def __init__(self, items: list[dict[str, Any] | None]) -> None:
        self.items = items
        self.released: list[tuple[str, str]] = []

    def claim_evolution_campaign(self) -> dict[str, Any] | None:
        return self.items.pop(0)

    def release_evolution_campaign(self, outbox_id: str, error: str) -> None:
        self.released.append((outbox_id, error))


class Channels:
    def __init__(self, result: Any = None, error: Exception | None = None) -> None:
        self.result = result or SimpleNamespace(state=MessageState.ACCEPTED)
        self.error = error
        self.calls: list[tuple[Any, ...]] = []

    def send_text(self, *args: Any) -> Any:
        self.calls.append(args)
        if self.error:
            raise self.error
        return self.result


def campaign() -> dict[str, str]:
    return {"id": "outbox-1", "organizationId": "org-1", "channelId": "channel-1",
            "personId": "person-1", "purpose": "comunicados", "text": "Aviso",
            "idempotencyKey": "f" * 64}


def test_dispatcher_sends_claimed_work_via_channel_service_and_stable_key() -> None:
    store = Store([campaign(), None])
    channels = Channels()

    counts = EvolutionCampaignDispatcher(store, channels).run()

    assert counts["accepted"] == 1
    assert not store.released
    context, channel_id, person_id, body, key, purpose = channels.calls[0]
    assert context.organization_id == "org-1"
    assert context.role == "gestor"
    assert (channel_id, person_id, body, key, purpose) == (
        "channel-1", "person-1", "Aviso", "f" * 64, "comunicados")


def test_dispatcher_releases_recipient_revoked_after_claim_without_provider_send() -> None:
    store = Store([campaign(), None])
    channels = Channels(error=SendRefused("recipient_not_authorized"))

    counts = EvolutionCampaignDispatcher(store, channels).run()

    assert counts["blocked"] == 1
    assert store.released == [("outbox-1", "recipient_not_authorized")]


def test_dispatcher_caps_one_tick_to_five_recipients() -> None:
    store = Store([campaign() for _ in range(6)])
    channels = Channels()

    counts = EvolutionCampaignDispatcher(store, channels).run(batch=20)

    assert counts["accepted"] == 5
    assert len(channels.calls) == 5
