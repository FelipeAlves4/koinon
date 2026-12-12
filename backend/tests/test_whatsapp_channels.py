from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from whatsapp_channel_fakes import MemoryChannelStore

from app.application.whatsapp_channels import (
    ChannelAccessDenied,
    ChannelConflict,
    ChannelProviderMismatch,
    ChannelService,
    SendRefused,
    valid_webhook_secret,
)
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.whatsapp_provider import (
    ConnectionState,
    MessageState,
    ProviderDisabled,
    ProviderTimeout,
    ProviderUnavailable,
)
from app.infrastructure.whatsapp_providers.evolution import EvolutionProvider, HttpResponse
from app.infrastructure.whatsapp_providers.mock import MockWhatsAppProvider

ORG_A, ORG_B = "aaaaaaaa-0000-4000-8000-000000000001", "bbbbbbbb-0000-4000-8000-000000000002"
NOW = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
SECRET = "s" * 40


def ctx(org: str, role: str = "gestor") -> TenantContext:
    return TenantContext(org, AuthenticatedPrincipal("user-" + org[:4]), role)


class Recipients:
    """Consent source: only 'p-ok' of org A may be contacted."""

    def authorized_number(self, organization_id: str, person_id: str,
                          purpose: str) -> str | None:
        return "5511999990000" if (organization_id, person_id) == (ORG_A, "p-ok") else None

    def options(self, organization_id: str, purpose: str, search: str | None,
                limit: int) -> list[dict[str, str]]:
        return []


@pytest.fixture
def world():
    mock = MockWhatsAppProvider("test", clock=lambda: NOW)
    store = MemoryChannelStore(suspended=frozenset({"cccccccc-0000-4000-8000-000000000003"}))
    ids = iter(f"s23-test{n:04d}" for n in range(100))
    service = ChannelService(lambda: mock, store, Recipients(), lambda: next(ids),
                             fingerprint_secrets=(SECRET,))
    return mock, store, service


def connected(world, org: str = ORG_A):
    mock, store, service = world
    channel = service.create_channel(ctx(org))
    mock.set_state(channel.external_instance_id, ConnectionState.CONNECTED)
    return service.refresh_status(ctx(org), channel.id)


def test_server_generates_external_ids_and_provider_is_the_selected_one(world) -> None:
    _, store, service = world
    channel = service.create_channel(ctx(ORG_A))
    assert channel.external_instance_id == "s23-test0000" and channel.provider == "mock"
    assert channel.state is ConnectionState.AWAITING_PAIRING


def test_disabled_provider_blocks_everything() -> None:
    def disabled():
        raise ProviderDisabled()
    service = ChannelService(disabled, MemoryChannelStore(), Recipients())
    with pytest.raises(ProviderDisabled):
        service.create_channel(ctx(ORG_A))
    assert service.ingest_event({"kind": "connection"}) == "disabled"


@pytest.mark.parametrize("role", ["colaborador", "membro", ""])
def test_non_manager_roles_cannot_do_anything(world, role) -> None:
    _, _, service = world
    channel = connected(world)
    who = ctx(ORG_A, role)
    for call in (lambda: service.create_channel(who),
                 lambda: service.refresh_status(who, channel.id),
                 lambda: service.pairing_qr(who, channel.id),
                 lambda: service.disconnect(who, channel.id),
                 lambda: service.send_text(who, channel.id, "p-ok", "oi", "key-12345678")):
        with pytest.raises(ChannelAccessDenied):
            call()


def test_organization_b_cannot_touch_organization_a_channel(world) -> None:
    mock, store, service = world
    channel = connected(world)
    attacker = ctx(ORG_B)
    for call in (lambda: service.refresh_status(attacker, channel.id),
                 lambda: service.pairing_qr(attacker, channel.id),
                 lambda: service.disconnect(attacker, channel.id),
                 lambda: service.send_text(attacker, channel.id, "p-ok", "oi", "key-12345678")):
        with pytest.raises(ChannelAccessDenied):
            call()
    assert mock.sent == [] and store.channels[channel.id]["state"] is ConnectionState.CONNECTED
    with pytest.raises(ChannelAccessDenied):       # unknown id looks the same as foreign id
        service.refresh_status(attacker, "ch-does-not-exist")


def test_suspended_organization_cannot_create_a_channel(world) -> None:
    _, _, service = world
    with pytest.raises(PermissionError):
        service.create_channel(ctx("cccccccc-0000-4000-8000-000000000003"))


def test_send_requires_connected_channel_policy_and_consent(world) -> None:
    mock, store, service = world
    channel = service.create_channel(ctx(ORG_A))
    with pytest.raises(SendRefused, match="channel_not_connected"):
        service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    mock.set_state(channel.external_instance_id, ConnectionState.CONNECTED)
    service.refresh_status(ctx(ORG_A), channel.id)
    channel = channel.id
    with pytest.raises(SendRefused, match="recipient_not_authorized"):
        service.send_text(ctx(ORG_A), channel, "p-other-org-person", "oi", "key-12345678")
    no_policy = ChannelService(lambda: mock, store, None, fingerprint_secrets=(SECRET,))
    with pytest.raises(SendRefused, match="recipient_policy_unavailable"):
        no_policy.send_text(ctx(ORG_A), channel, "p-ok", "oi", "key-12345678")
    assert mock.sent == []
    for text, key in (("", "key-12345678"), ("x" * 5000, "key-12345678"), ("oi", "short")):
        with pytest.raises(SendRefused):
            service.send_text(ctx(ORG_A), channel, "p-ok", text, key)


def test_idempotent_send_never_duplicates(world) -> None:
    mock, _, service = world
    channel = connected(world)
    first = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    again = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    assert first.created and not again.created and first.id == again.id
    assert first.state is MessageState.ACCEPTED and len(mock.sent) == 1
    other = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-87654321")
    assert other.id != first.id and len(mock.sent) == 2


def test_timeout_is_delivery_unknown_and_not_retried(world) -> None:
    mock, store, service = world
    channel = connected(world)
    mock.fail_next("send_text", ProviderTimeout())
    record = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    assert record.state is MessageState.DELIVERY_UNKNOWN and mock.sent == []
    service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")  # same key
    assert mock.sent == []                                  # no blind retry
    # A later real receipt resolves the uncertainty.
    store.msgs[record.id]["external"] = "mock.late"
    result = service.ingest_event(mock.event(
        "receipt", channel.external_instance_id, "r1", message_id="mock.late", state="delivered"))
    assert result == "processed" and store.msgs[record.id]["state"] is MessageState.DELIVERED


def test_provider_unavailable_marks_failed_without_exposing_detail(world) -> None:
    mock, _, service = world
    channel = connected(world)
    mock.fail_next("send_text", ProviderUnavailable())
    record = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    assert record.state is MessageState.FAILED


def test_status_refresh_degrades_when_provider_is_unreachable(world) -> None:
    mock, _, service = world
    channel = connected(world)
    mock.available = False
    assert service.refresh_status(ctx(ORG_A), channel.id).state is ConnectionState.DEGRADED


def test_pairing_qr_is_simulated_and_transient(world) -> None:
    _, store, service = world
    channel = service.create_channel(ctx(ORG_A))
    qr = service.pairing_qr(ctx(ORG_A), channel.id)
    assert qr.simulated and "NOT-A-PAIRING-CREDENTIAL" in qr.payload
    assert qr.payload not in repr(store.channels)         # nothing persisted


def test_events_are_deduplicated_ordered_and_tenant_bound(world) -> None:
    mock, store, service = world
    channel = connected(world)
    ext = channel.external_instance_id
    sent = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    mid = store.msgs[sent.id]["external"]

    def receipt(event_id: str, state: str) -> dict:
        return mock.event("receipt", ext, event_id, message_id=mid, state=state)

    assert service.ingest_event(receipt("e-read", "read")) == "processed"
    assert service.ingest_event(receipt("e-read", "read")) == "duplicate"
    assert service.ingest_event(receipt("e-deliv", "delivered")) == "stale"   # out of order
    assert store.msgs[sent.id]["state"] is MessageState.READ
    assert service.ingest_event(receipt("e-fail", "failed")) == "stale"       # late error
    assert store.msgs[sent.id]["state"] is MessageState.READ
    # A payload naming another tenant's instance, or a made-up one, resolves to nothing.
    assert service.ingest_event(mock.event("connection", "s23-unknown", "x1",
                                           state="connected")) == "unknown_instance"
    assert service.ingest_event({"garbage": True}) == "invalid"
    assert service.ingest_event(mock.event("other", ext, "x2")) == "ignored"


def test_stale_connection_updates_do_not_override_newer_state(world) -> None:
    mock, store, service = world
    channel = service.create_channel(ctx(ORG_A))
    ext = channel.external_instance_id
    newer = NOW + timedelta(minutes=5)

    def conn(event_id: str, state: str, at: datetime) -> dict:
        payload = mock.event("connection", ext, event_id, state=state)
        payload["at"] = at.isoformat()
        return payload

    assert service.ingest_event(conn("c2", "connected", newer)) == "processed"
    assert service.ingest_event(conn("c1", "connecting", NOW)) == "stale"
    assert store.channels[channel.id]["state"] is ConnectionState.CONNECTED


def test_inbound_keeps_only_a_sender_reference(world) -> None:
    mock, store, service = world
    channel = connected(world)
    assert service.ingest_event(mock.event(
        "inbound", channel.external_instance_id, "in1", sender="5511")) == "processed"
    assert "text" not in repr(store.msgs)


def test_webhook_secret_comparison() -> None:
    secret = "s" * 40
    assert valid_webhook_secret(secret, secret)
    for provided, expected in ((None, secret), ("", secret), ("x", secret), (secret, None),
                               (secret, "short"), ("t" * 40, secret)):
        assert not valid_webhook_secret(provided, expected)


# ---- Foundation 01B regressions ---------------------------------------------------------
class SpyTransport:
    def __init__(self) -> None:
        self.calls = 0

    def request(self, method, url, headers, body, timeout):  # noqa: ANN001
        self.calls += 1
        return HttpResponse(200, b"{}")


def real_service(store: MemoryChannelStore) -> tuple[ChannelService, SpyTransport]:
    spy = SpyTransport()
    provider = EvolutionProvider("http://127.0.0.1:18080", "k" * 24, "http://127.0.0.1:18080",
                                 transport=spy)
    return ChannelService(lambda: provider, store, Recipients(), fingerprint_secrets=(SECRET,)), spy


def test_every_operation_refuses_a_channel_of_another_provider(world) -> None:
    _, store, _ = world
    channel = connected(world)                      # a *mock* channel
    service, spy = real_service(store)              # the active provider is now Evolution
    who = ctx(ORG_A)
    for call in (lambda: service.refresh_status(who, channel.id),
                 lambda: service.pairing_qr(who, channel.id)):
        with pytest.raises(ChannelProviderMismatch):
            call()
    with pytest.raises(SendRefused, match="provider_mismatch"):
        service.send_text(who, channel.id, "p-ok", "oi", "key-12345678")
    assert spy.calls == 0                           # nothing reached the real transport
    assert store.channels[channel.id]["state"] is ConnectionState.CONNECTED
    # Closing the link is the one allowed exit: local only, no provider is called.
    assert service.disconnect(who, channel.id).state is ConnectionState.DISCONNECTED
    assert spy.calls == 0


def test_a_real_channel_is_never_driven_through_the_mock(world) -> None:
    mock, store, service = world
    store.channels["ch-real"] = {"org": ORG_A, "provider": "evolution", "external": "s23-real",
                                 "state": ConnectionState.CONNECTED, "at": None}
    for call in (lambda: service.refresh_status(ctx(ORG_A), "ch-real"),
                 lambda: service.pairing_qr(ctx(ORG_A), "ch-real")):
        with pytest.raises(ChannelProviderMismatch):
            call()
    assert mock.sent == []
    # The orphan can still be closed (locally), so it never blocks a new connection.
    assert service.disconnect(ctx(ORG_A), "ch-real").state is ConnectionState.DISCONNECTED
    assert mock.sent == []


def test_second_live_channel_conflicts_but_a_failed_one_can_be_replaced(world) -> None:
    mock, _, service = world
    first = service.create_channel(ctx(ORG_A))
    with pytest.raises(ChannelConflict):
        service.create_channel(ctx(ORG_A))
    other_org = service.create_channel(ctx(ORG_B))          # another tenant is independent
    assert other_org.id != first.id
    service.disconnect(ctx(ORG_A), first.id)
    assert service.create_channel(ctx(ORG_A)).id != first.id
    service.disconnect(ctx(ORG_B), other_org.id)
    mock.fail_next("create_connection", ProviderUnavailable())
    with pytest.raises(ProviderUnavailable):
        service.create_channel(ctx(ORG_B))                   # registered, then marked failed
    assert service.create_channel(ctx(ORG_B)).state is ConnectionState.AWAITING_PAIRING


def test_result_not_persisted_is_reported_as_processing_and_never_resent(world, caplog) -> None:
    mock, store, service = world
    channel = connected(world)

    def broken(*args, **kwargs):  # noqa: ANN002, ANN003
        raise RuntimeError("database went away: 5511999990000")

    original, store.message_result = store.message_result, broken
    record = service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    store.message_result = original
    assert record.state is MessageState.PROCESSING and len(mock.sent) == 1
    assert "5511999990000" not in caplog.text
    service.send_text(ctx(ORG_A), channel.id, "p-ok", "oi", "key-12345678")
    assert len(mock.sent) == 1                               # same key: never resent
    assert service.reconcile_stuck() == 1
    assert store.msgs[record.id]["state"] is MessageState.DELIVERY_UNKNOWN


def test_suspended_tenant_gets_no_channel_operations(world) -> None:
    _, store, service = world
    suspended = "cccccccc-0000-4000-8000-000000000003"
    store.channels["ch-s"] = {"org": suspended, "provider": "mock", "external": "s23-susp",
                              "state": ConnectionState.CONNECTED, "at": None}
    with pytest.raises(ChannelAccessDenied):
        service.pairing_qr(ctx(suspended), "ch-s")
