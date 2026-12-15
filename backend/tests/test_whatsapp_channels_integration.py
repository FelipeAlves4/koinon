"""ChannelService and PostgresChannelStore against a disposable PostgreSQL, as the
least-privilege gateway login. CI sets KOINON_REQUIRE_DB_TESTS=1 so a missing database is a
failure, never a silent skip."""

from __future__ import annotations

import os
import threading
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import psycopg
import pytest

from app.application.whatsapp_channels import (
    ChannelAccessDenied,
    ChannelConflict,
    ChannelService,
    SendRefused,
)
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
    ProviderDisabled,
)
from app.infrastructure.whatsapp import WhatsAppUnavailable
from app.infrastructure.whatsapp_channels import PostgresChannelStore
from app.infrastructure.whatsapp_providers.mock import MockWhatsAppProvider
from tests.whatsapp_channel_fakes import ProviderRegistry

GATEWAY_DSN = os.getenv("KOINON_WHATSAPP_TEST_DSN", "")
ADMIN_DSN = os.getenv("KOINON_WHATSAPP_ADMIN_TEST_DSN", "")
HAVE_DB = bool(GATEWAY_DSN and ADMIN_DSN)
if os.getenv("KOINON_REQUIRE_DB_TESTS") == "1" and not HAVE_DB:
    raise RuntimeError("KOINON_REQUIRE_DB_TESTS=1 but the WhatsApp test DSNs are not set")
pytestmark = pytest.mark.skipif(not HAVE_DB, reason="needs a disposable local database")

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)


@pytest.fixture
def admin() -> Iterator[psycopg.Connection]:
    assert "127.0.0.1" in ADMIN_DSN or "localhost" in ADMIN_DSN
    with psycopg.connect(ADMIN_DSN, autocommit=True) as connection:
        yield connection


@pytest.fixture
def store() -> PostgresChannelStore:
    return PostgresChannelStore(GATEWAY_DSN)


def make_org(admin: psycopg.Connection) -> tuple[str, str]:
    """A synthetic organization with one person; returns (organization_id, person_id)."""
    org, congregation, person = str(uuid4()), uuid4(), str(uuid4())
    admin.execute(
        "insert into public.organizations(id, name) values (%s, 'Canais sintéticos')", [org]
    )
    admin.execute(
        "insert into public.congregations(id, organization_id, name) values (%s, %s, 'Sintética')",
        [congregation, org],
    )
    admin.execute(
        "insert into public.people(id, organization_id, congregation_id, name, status,"
        " phone) values (%s, %s, %s, 'Canal Sintético', 'membro', '+5511960000002')",
        [person, org, congregation],
    )
    return org, person


def authorize_evolution_pilot(admin: psycopg.Connection, organization_id: str) -> None:
    """Explicit synthetic authorization for integration cases that register Evolution."""
    admin.execute(
        "insert into koinon_whatsapp.evolution_campaign_pilots"
        " (organization_id, enabled, authorized_by, reason, valid_until)"
        " values (%s, true, 'isolated CI fixture',"
        " 'Synthetic channel integration test.', now() + interval '1 hour')",
        [organization_id],
    )


def external() -> str:
    return f"s23-it-{uuid4().hex[:16]}"


def mark_connected(store: PostgresChannelStore, channel_id: str, organization_id: str) -> None:
    """Messaging tests model an operator completing pairing before reserving a send."""
    store.set_state(channel_id, organization_id, ConnectionState.CONNECTED, None)


def row(admin: psycopg.Connection, query: str, args: list[Any]) -> tuple[Any, ...] | None:
    return admin.execute(query, args).fetchone()


# ---- store contract -------------------------------------------------------------------
def test_register_get_and_set_state_round_trip(admin, store) -> None:
    org, _ = make_org(admin)
    ext = external()
    channel_id = store.register(org, "mock", ext)
    channel = store.get(channel_id, org)
    assert channel is not None
    assert (channel.organization_id, channel.provider, channel.external_instance_id) == (
        org,
        "mock",
        ext,
    )
    assert channel.state is ConnectionState.CONNECTING and channel.simulated is True
    for state in ConnectionState:  # every normalized state round-trips
        store.set_state(
            channel_id, org, state, "x" * 80 if state is ConnectionState.FAILED else None
        )
        assert store.get(channel_id, org).state is state  # type: ignore[union-attr]
    failure = row(
        admin, "select last_failure_code from public.whatsapp_channels where id = %s", [channel_id]
    )
    assert failure == ("x" * 40,)  # truncated by the function


def test_channel_number_and_pause_are_tenant_bound(admin, store) -> None:
    org, _ = make_org(admin)
    authorize_evolution_pilot(admin, org)
    other, _ = make_org(admin)
    channel_id = store.register(org, "evolution", external())
    mark_connected(store, channel_id, org)
    store.set_phone(channel_id, org, "5511999990000")
    store.set_sending_paused(channel_id, org, True)
    current = store.get(channel_id, org)
    assert current is not None and current.phone_number == "5511999990000"
    assert current.sending_paused is True
    with pytest.raises(ChannelAccessDenied):
        store.set_phone(channel_id, other, "5511888880000")
    with pytest.raises(ChannelAccessDenied):
        store.set_sending_paused(channel_id, other, False)
    assert store.get(channel_id, org).phone_number == "5511999990000"
    assert store.get(channel_id, org).sending_paused is True
    with pytest.raises(SendRefused, match="sending_paused"):
        store.message_begin(channel_id, org, "paused-send-0001", None,
                            "comunicados", 2, "f" * 64, [])


def test_provider_check_constraint_and_real_provider_is_not_simulated(admin, store) -> None:
    org, _ = make_org(admin)
    authorize_evolution_pilot(admin, org)
    channel_id = store.register(org, "evolution", external())
    assert store.get(channel_id, org).simulated is False  # type: ignore[union-attr]


def test_another_organization_sees_and_changes_nothing(admin, store) -> None:
    org_a, _ = make_org(admin)
    org_b, _ = make_org(admin)
    channel_id = store.register(org_a, "mock", external())
    assert store.get(channel_id, org_b) is None
    store.set_state(channel_id, org_b, ConnectionState.FAILED, "attack")
    assert store.get(channel_id, org_a).state is ConnectionState.CONNECTING  # type: ignore[union-attr]
    with pytest.raises(ChannelAccessDenied):
        store.message_begin(channel_id, org_b, "idem-cross-0001", None)


def test_conflicts_map_to_a_domain_error_without_driver_text(admin, store) -> None:
    org_a, _ = make_org(admin)
    org_b, _ = make_org(admin)
    ext = external()
    channel_id = store.register(org_a, "mock", ext)
    with pytest.raises(ChannelConflict):
        store.register(org_a, "mock", external())  # second live channel
    with pytest.raises(ChannelConflict):
        store.register(org_b, "mock", ext)  # external id of another tenant
    store.set_state(channel_id, org_a, ConnectionState.FAILED, "provider_unavailable")
    assert store.register(org_a, "mock", external())  # failed one is replaceable


def test_invalid_input_surfaces_only_the_sqlstate(admin, store) -> None:
    org, _ = make_org(admin)
    with pytest.raises(WhatsAppUnavailable) as caught:
        store.register(org, "mock", "../not valid")
    assert caught.value.sqlstate == "23514" and "not valid" not in str(caught.value)
    with pytest.raises(WhatsAppUnavailable) as unknown_provider:
        store.register(org, "telegram", external())
    assert unknown_provider.value.sqlstate == "23514"


def test_privileged_login_is_refused() -> None:
    with pytest.raises(WhatsAppUnavailable):
        PostgresChannelStore(ADMIN_DSN).get(str(uuid4()), str(uuid4()))


def test_suspended_organization_is_blocked_everywhere(admin, store) -> None:
    org, person = make_org(admin)
    channel_id = store.register(org, "mock", external())
    admin.execute("update public.organizations set status = 'suspended' where id = %s", [org])
    assert store.get(channel_id, org) is None
    with pytest.raises(ChannelAccessDenied):
        store.register(org, "evolution", external())
    with pytest.raises(ChannelAccessDenied):
        store.message_begin(channel_id, org, "idem-susp-0001", person)
    admin.execute("update public.organizations set status = 'pending' where id = %s", [org])
    assert store.get(channel_id, org) is None


def test_message_begin_result_and_idempotency(admin, store) -> None:
    org, person = make_org(admin)
    other_org, other_person = make_org(admin)
    channel_id = store.register(org, "mock", external())
    mark_connected(store, channel_id, org)
    first = store.message_begin(channel_id, org, "idem-key-0001", person)
    again = store.message_begin(channel_id, org, "idem-key-0001", person)
    assert first.created and not again.created and first.id == again.id
    assert first.state is MessageState.PROCESSING
    with pytest.raises(ChannelAccessDenied):  # recipient of another tenant
        store.message_begin(channel_id, org, "idem-key-0002", other_person)
    store.message_result(first.id, other_org, MessageState.ACCEPTED, "wrong", None)  # wrong tenant
    assert row(
        admin, "select state from koinon_whatsapp.channel_messages where id = %s", [first.id]
    ) == ("processing",)
    store.message_result(first.id, org, MessageState.ACCEPTED, "mock.msg.it1", None)
    assert (
        store.message_begin(channel_id, org, "idem-key-0001", person).state is MessageState.ACCEPTED
    )
    # A result is applied once: a second, different result cannot rewrite history.
    store.message_result(first.id, org, MessageState.FAILED, None, "late")
    assert row(
        admin,
        "select state, external_message_id from koinon_whatsapp.channel_messages where id = %s",
        [first.id],
    ) == ("accepted", "mock.msg.it1")


def event(
    ext: str,
    kind: EventType,
    dedup: str,
    at: datetime = NOW,
    **fields: Any,
) -> NormalizedEvent:
    return NormalizedEvent("mock", ext, dedup, kind, at, **fields)


def test_events_are_deduplicated_ordered_and_tenant_bound(admin, store) -> None:
    org, person = make_org(admin)
    ext = external()
    channel_id = store.register(org, "mock", ext)
    mark_connected(store, channel_id, org)
    message = store.message_begin(channel_id, org, "idem-event-001", person)
    store.message_result(message.id, org, MessageState.ACCEPTED, "mock.msg.ev", None)

    def receipt(key: str, state: MessageState) -> NormalizedEvent:
        return event(
            ext,
            EventType.MESSAGE_STATUS,
            key,
            external_message_id="mock.msg.ev",
            message_state=state,
        )

    assert store.ingest(receipt("r-read", MessageState.READ)) == "processed"
    assert store.ingest(receipt("r-read", MessageState.READ)) == "duplicate"
    assert store.ingest(receipt("r-del", MessageState.DELIVERED)) == "stale"  # out of order
    assert store.ingest(receipt("r-fail", MessageState.FAILED)) == "stale"  # late error
    assert row(
        admin, "select state from koinon_whatsapp.channel_messages where id = %s", [message.id]
    ) == ("read",)
    assert (
        store.ingest(
            event(
                "s23-nobody",
                EventType.CONNECTION_UPDATE,
                "u1",
                connection_state=ConnectionState.CONNECTED,
            )
        )
        == "unknown_instance"
    )
    # Same external instance under another provider name cannot reach this tenant.
    assert (
        store.ingest(
            NormalizedEvent(
                "evolution",
                ext,
                "x1",
                EventType.CONNECTION_UPDATE,
                NOW,
                connection_state=ConnectionState.FAILED,
            )
        )
        == "unknown_instance"
    )
    # Connection updates: newer wins, older is dropped.
    later = datetime.now(UTC) + timedelta(minutes=1)  # clamped to "now" by the function
    assert (
        store.ingest(
            event(
                ext,
                EventType.CONNECTION_UPDATE,
                "c-new",
                later,
                connection_state=ConnectionState.CONNECTED,
            )
        )
        == "processed"
    )
    assert (
        store.ingest(
            event(
                ext,
                EventType.CONNECTION_UPDATE,
                "c-old",
                NOW - timedelta(days=1),
                connection_state=ConnectionState.FAILED,
            )
        )
        == "stale"
    )
    assert store.get(channel_id, org).state is ConnectionState.CONNECTED  # type: ignore[union-attr]
    # Inbound keeps a reference only and is deduplicated by external id.
    inbound = event(
        ext, EventType.MESSAGE_INBOUND, "in-1", external_message_id="in-1", sender_ref="5511"
    )
    assert store.ingest(inbound) == "processed"
    assert (
        store.ingest(
            event(
                ext,
                EventType.MESSAGE_INBOUND,
                "in-1b",
                external_message_id="in-1",
                sender_ref="5511",
            )
        )
        == "processed"
    )
    count = row(
        admin,
        "select count(*) from koinon_whatsapp.channel_messages"
        " where channel_id = %s and direction = 'inbound'",
        [channel_id],
    )
    assert count == (1,)


def test_delivery_unknown_is_resolved_by_a_later_receipt(admin, store) -> None:
    org, person = make_org(admin)
    ext = external()
    channel_id = store.register(org, "mock", ext)
    mark_connected(store, channel_id, org)
    message = store.message_begin(channel_id, org, "idem-unknown-01", person)
    store.message_result(
        message.id, org, MessageState.DELIVERY_UNKNOWN, "mock.msg.un", "provider_timeout"
    )
    sent = event(
        ext,
        EventType.MESSAGE_STATUS,
        "u-sent",
        external_message_id="mock.msg.un",
        message_state=MessageState.SENT,
    )
    assert store.ingest(sent) == "processed"  # same rule as advance_message_state
    assert row(
        admin, "select state from koinon_whatsapp.channel_messages where id = %s", [message.id]
    ) == ("sent",)


def test_stuck_processing_messages_become_delivery_unknown(admin, store) -> None:
    org, person = make_org(admin)
    channel_id = store.register(org, "mock", external())
    mark_connected(store, channel_id, org)
    stuck = store.message_begin(channel_id, org, "idem-stuck-0001", person)
    fresh = store.message_begin(channel_id, org, "idem-stuck-0002", person)
    admin.execute(
        "update koinon_whatsapp.channel_messages set updated_at = now() - interval"
        " '2 hours' where id = %s",
        [stuck.id],
    )
    assert store.reconcile(900) >= 1
    states = dict(
        admin.execute(
            "select id::text, state from koinon_whatsapp.channel_messages"
            " where id = any(%s::uuid[])",
            [[stuck.id, fresh.id]],
        ).fetchall()
    )
    assert states[stuck.id] == "delivery_unknown" and states[fresh.id] == "processing"
    with pytest.raises(WhatsAppUnavailable):
        store.reconcile(5)  # a tiny window could race live sends


# ---- concurrency ----------------------------------------------------------------------
def race(count: int, work: Callable[[int], Any]) -> list[Any]:
    barrier = threading.Barrier(count)

    def run(index: int) -> Any:
        barrier.wait()
        try:
            return work(index)
        except Exception as error:  # noqa: BLE001 - the outcome type is what is asserted
            return error

    with ThreadPoolExecutor(count) as pool:
        return list(pool.map(run, range(count)))


def test_concurrent_channel_creation_yields_exactly_one_channel(admin, store) -> None:
    org, _ = make_org(admin)
    results = race(8, lambda i: store.register(org, "mock", external()))
    assert sum(isinstance(r, str) for r in results) == 1
    assert sum(isinstance(r, ChannelConflict) for r in results) == 7
    assert row(
        admin, "select count(*) from public.whatsapp_channels where organization_id = %s", [org]
    ) == (1,)


def test_concurrent_sends_with_one_key_create_exactly_one_message(admin, store) -> None:
    org, person = make_org(admin)
    channel_id = store.register(org, "mock", external())
    mark_connected(store, channel_id, org)
    results = race(8, lambda i: store.message_begin(channel_id, org, "idem-race-0001", person))
    assert all(not isinstance(r, Exception) for r in results)
    assert sum(r.created for r in results) == 1
    assert len({r.id for r in results}) == 1


def test_concurrent_duplicate_events_apply_once(admin, store) -> None:
    org, person = make_org(admin)
    ext = external()
    channel_id = store.register(org, "mock", ext)
    mark_connected(store, channel_id, org)
    message = store.message_begin(channel_id, org, "idem-race-0002", person)
    store.message_result(message.id, org, MessageState.ACCEPTED, "mock.msg.race", None)
    same = event(
        ext,
        EventType.MESSAGE_STATUS,
        "race-delivered",
        external_message_id="mock.msg.race",
        message_state=MessageState.DELIVERED,
    )
    results = race(8, lambda i: store.ingest(same))
    assert sorted(results) == ["duplicate"] * 7 + ["processed"]
    events = row(
        admin,
        "select count(*) from koinon_whatsapp.channel_events where channel_id = %s",
        [channel_id],
    )
    assert events == (1,)


# ---- service on top of the real store -------------------------------------------------
class Policy:
    def __init__(self, org: str, person: str) -> None:
        self._allowed = (org, person)

    def authorized_number(self, organization_id: str, person_id: str, purpose: str) -> str | None:
        return "5511999990000" if (organization_id, person_id) == self._allowed else None

    def options(
        self, organization_id: str, purpose: str, search: str | None, limit: int
    ) -> list[dict[str, str]]:
        return []


def ctx(org: str) -> TenantContext:
    return TenantContext(org, AuthenticatedPrincipal("it-user"), "gestor")


def test_service_flow_against_postgres(admin, store) -> None:
    org, person = make_org(admin)
    other_org, _ = make_org(admin)
    mock = MockWhatsAppProvider("test", clock=lambda: NOW)
    service = ChannelService(
        ProviderRegistry({"mock": mock}),
        store,
        Policy(org, person),
        fingerprint_secrets=("k" * 40,),
    )
    channel = service.create_channel(ctx(org), "mock")
    assert channel.state is ConnectionState.AWAITING_PAIRING and channel.simulated
    with pytest.raises(ChannelAccessDenied):
        service.refresh_status(ctx(other_org), channel.id)
    assert service.pairing_qr(ctx(org), channel.id).simulated
    mock.set_state(channel.external_instance_id, ConnectionState.CONNECTED)
    assert service.refresh_status(ctx(org), channel.id).state is ConnectionState.CONNECTED
    sent = service.send_text(ctx(org), channel.id, person, "oi", "idem-flow-00001")
    assert sent.state is MessageState.ACCEPTED
    assert not service.send_text(ctx(org), channel.id, person, "oi", "idem-flow-00001").created
    assert len(mock.sent) == 1
    receipt = mock.event(
        "receipt",
        channel.external_instance_id,
        "flow-1",
        message_id="mock.msg.000001",
        state="delivered",
    )
    assert service.ingest_event("mock", receipt) == "processed"
    assert service.ingest_event("mock", receipt) == "duplicate"
    assert row(
        admin,
        "select state, external_message_id from koinon_whatsapp.channel_messages where id = %s",
        [sent.id],
    ) == ("delivered", "mock.msg.000001")
    assert service.disconnect(ctx(org), channel.id).state is ConnectionState.DISCONNECTED


def test_service_never_drives_a_stored_channel_of_another_provider(
    admin, store, monkeypatch
) -> None:
    org, _ = make_org(admin)
    authorize_evolution_pilot(admin, org)
    channel_id = store.register(org, "evolution", external())
    mock = MockWhatsAppProvider("test", clock=lambda: NOW)
    registry = ProviderRegistry({"mock": mock})
    # This case targets provider resolution after the organization has passed the pilot
    # gate; keep the registered channel unavailable in the resolver.
    monkeypatch.setattr(registry, "available_for", lambda _organization_id: ["evolution"])
    service = ChannelService(registry, store, None)
    # Anything that would drive the foreign link through the active provider stays refused.
    # Resolution follows the persisted provider. Since Evolution is not registered,
    # availability fails closed instead of silently selecting the active Mock.
    with pytest.raises(ProviderDisabled, match="provider_not_enabled"):
        service._bound(ctx(org), channel_id)
    assert mock.sent == []
    # A disabled provider cannot confirm disconnection, so this operation fails closed and
    # preserves the last known remote state. The current provider must never touch this link.
    with pytest.raises(ProviderDisabled, match="provider_not_enabled"):
        service.disconnect(ctx(org), channel_id)
    assert mock.sent == []
    assert store.get(channel_id, org).state is ConnectionState.CONNECTING  # type: ignore[union-attr]


def test_resolver_cannot_bind_mock_to_a_real_channel(admin, store) -> None:
    org, _ = make_org(admin)
    authorize_evolution_pilot(admin, org)
    channel_id = store.register(org, "evolution", external())
    mock = MockWhatsAppProvider("test", clock=lambda: NOW)
    service = ChannelService(ProviderRegistry({"evolution": mock}), store, None)

    # A broken/misconfigured resolver cannot relabel Mock as Evolution and use it.
    with pytest.raises(ProviderDisabled, match="provider_resolution_mismatch"):
        service._bound(ctx(org), channel_id)
    assert mock.sent == []
