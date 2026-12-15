"""Communication Center on a disposable PostgreSQL, as the least-privilege gateway login:
persistent mock, real recipient policy, keyed idempotency, listings, reconciliation races.
CI sets KOINON_REQUIRE_DB_TESTS=1, so a missing database is a failure and never a skip."""

from __future__ import annotations

import os
import threading
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from typing import Any
from uuid import uuid4

import psycopg
import pytest

from app.application.whatsapp_channels import (
    ChannelAccessDenied,
    ChannelProviderMismatch,
    ChannelService,
    IdempotencyConflict,
    SendRefused,
    SimulationDisabled,
)
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.whatsapp_provider import ConnectionState, MessageState
from app.infrastructure.whatsapp import WhatsAppUnavailable
from app.infrastructure.whatsapp_channels import (
    PostgresChannelStore,
    PostgresMockState,
    PostgresRecipientPolicy,
)
from app.infrastructure.whatsapp_providers.mock_persistent import PersistentMockProvider
from tests.whatsapp_channel_fakes import ProviderRegistry

GATEWAY_DSN = os.getenv("KOINON_WHATSAPP_TEST_DSN", "")
ADMIN_DSN = os.getenv("KOINON_WHATSAPP_ADMIN_TEST_DSN", "")
HAVE_DB = bool(GATEWAY_DSN and ADMIN_DSN)
if os.getenv("KOINON_REQUIRE_DB_TESTS") == "1" and not HAVE_DB:
    raise RuntimeError("KOINON_REQUIRE_DB_TESTS=1 but the WhatsApp test DSNs are not set")
pytestmark = pytest.mark.skipif(not HAVE_DB, reason="needs a disposable local database")

SECRET = "c" * 40


@pytest.fixture
def admin() -> Iterator[psycopg.Connection]:
    assert "127.0.0.1" in ADMIN_DSN or "localhost" in ADMIN_DSN
    with psycopg.connect(ADMIN_DSN, autocommit=True) as connection:
        yield connection


def build_service(
    *, simulation: bool = True, secrets: tuple[str, ...] = (SECRET,)
) -> ChannelService:
    """A fresh service graph on every call: nothing is shared in memory between calls."""
    state = PostgresMockState(GATEWAY_DSN)
    return ChannelService(
        ProviderRegistry({"mock": PersistentMockProvider("test", state)}),
        PostgresChannelStore(GATEWAY_DSN),
        PostgresRecipientPolicy(GATEWAY_DSN),
        fingerprint_secrets=secrets,
        simulation_enabled=simulation,
    )


def ctx(org: str) -> TenantContext:
    return TenantContext(org, AuthenticatedPrincipal("it-user"), "gestor")


def make_org(admin: psycopg.Connection) -> str:
    org, congregation = str(uuid4()), uuid4()
    admin.execute(
        "insert into public.organizations(id, name) values (%s, 'Central sintética')", [org]
    )
    admin.execute(
        "insert into public.congregations(id, organization_id, name) values (%s, %s, 'Sintética')",
        [congregation, org],
    )
    admin.execute(
        "update public.organizations set congregation_default = null where false"
    ) if False else None
    return org


def authorize_evolution_pilot(admin: psycopg.Connection, organization_id: str) -> None:
    """Explicit synthetic authorization for integration cases that register Evolution."""
    admin.execute(
        "insert into koinon_whatsapp.evolution_campaign_pilots"
        " (organization_id, enabled, authorized_by, reason, valid_until)"
        " values (%s, true, 'isolated CI fixture',"
        " 'Synthetic channel integration test.', now() + interval '1 hour')",
        [organization_id],
    )


def make_person(
    admin: psycopg.Connection,
    org: str,
    phone: str,
    *,
    consent: bool = True,
    opted_out: bool = False,
    status: str = "membro",
) -> str:
    person = str(uuid4())
    congregation = admin.execute(
        "select id from public.congregations where organization_id = %s", [org]
    ).fetchone()
    assert congregation is not None
    admin.execute(
        "insert into public.people(id, organization_id, congregation_id, name, status,"
        " phone) values (%s, %s, %s, 'Pessoa Sintética', %s, %s)",
        [person, org, congregation[0], status, phone],
    )
    if consent:
        admin.execute(
            "insert into public.communication_preferences(organization_id, person_id,"
            " channel, purpose, allowed, recorded_at)"
            " values (%s, %s, 'whatsapp', 'comunicados', true, now())",
            [org, person],
        )
    if opted_out:
        admin.execute(
            "insert into koinon_whatsapp.contacts(organization_id, phone_key,"
            " opted_out_at) values (%s, koinon_whatsapp.phone_key(%s), now())",
            [org, phone],
        )
    return person


def connected_channel(service: ChannelService, org: str) -> str:
    channel = service.create_channel(ctx(org), "mock")
    assert channel.state is ConnectionState.AWAITING_PAIRING and channel.simulated
    assert service.simulate(ctx(org), channel.id, "complete_pairing") == "processed"
    return channel.id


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


def scalar(admin: psycopg.Connection, query: str, args: list[Any]) -> Any:
    found = admin.execute(query, args).fetchone()
    return None if found is None else found[0]


def test_mock_state_survives_new_service_instances(admin) -> None:
    """Request A creates and pairs; request B (fresh objects, as after a restart) sees it."""
    org = make_org(admin)
    channel_id = connected_channel(build_service(), org)
    other = build_service()
    assert other.refresh_status(ctx(org), channel_id).state is ConnectionState.CONNECTED
    assert other.get_channel(ctx(org), channel_id).simulated is True
    assert (
        scalar(
            admin,
            "select state from koinon_whatsapp.mock_instances"
            " where external_instance_id = (select external_instance_id"
            " from public.whatsapp_channels where id = %s)",
            [channel_id],
        )
        == "connected"
    )
    assert other.disconnect(ctx(org), channel_id).state is ConnectionState.DISCONNECTED
    assert (
        build_service().refresh_status(ctx(org), channel_id).state is ConnectionState.DISCONNECTED
    )


def test_send_flow_with_real_consent_policy_and_idempotency(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000001")
    service = build_service()
    channel_id = connected_channel(service, org)
    first = service.send_text(ctx(org), channel_id, person, "Olá", "it-key-0000001")
    assert first.state is MessageState.ACCEPTED and first.created
    again = build_service().send_text(ctx(org), channel_id, person, "Olá", "it-key-0000001")
    assert not again.created and again.id == first.id
    with pytest.raises(IdempotencyConflict):
        build_service().send_text(ctx(org), channel_id, person, "Outro texto", "it-key-0000001")
    other_person = make_person(admin, org, "+5511961000002")
    with pytest.raises(IdempotencyConflict):
        service.send_text(ctx(org), channel_id, other_person, "Olá", "it-key-0000001")
    assert (
        scalar(
            admin,
            "select count(*) from koinon_whatsapp.channel_messages"
            " where channel_id = %s and direction = 'outbound'",
            [channel_id],
        )
        == 1
    )
    # The text is never stored; only its size and the keyed fingerprint.
    stored = admin.execute(
        "select body_length, request_fingerprint, fingerprint_version"
        " from koinon_whatsapp.channel_messages where id = %s",
        [first.id],
    ).fetchone()
    assert stored is not None and stored[0] == 3 and len(stored[1]) == 64 and stored[2] == 1
    assert "Olá" not in str(
        admin.execute(
            "select to_jsonb(m) from koinon_whatsapp.channel_messages m where id = %s", [first.id]
        ).fetchone()
    )


def test_secret_rotation_keeps_old_requests_recognisable(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000003")
    channel_id = connected_channel(build_service(), org)
    old = build_service(secrets=("o" * 40,))
    first = old.send_text(ctx(org), channel_id, person, "Oi", "it-key-rotate-1")
    rotated = build_service(secrets=("n" * 40, "o" * 40))
    assert rotated.send_text(ctx(org), channel_id, person, "Oi", "it-key-rotate-1").id == first.id
    with pytest.raises(IdempotencyConflict):
        rotated.send_text(ctx(org), channel_id, person, "Diferente", "it-key-rotate-1")


@pytest.mark.parametrize(
    "case", ["no_consent", "opted_out", "invalid_phone", "archived", "other_org", "unknown"]
)
def test_recipients_that_may_not_be_contacted_are_refused(admin, case) -> None:
    org, other = make_org(admin), make_org(admin)
    people = {
        "no_consent": make_person(admin, org, "+5511961000011", consent=False),
        "opted_out": make_person(admin, org, "+5511961000012", opted_out=True),
        "invalid_phone": make_person(admin, org, "+55111234"),
        "archived": make_person(admin, org, "+5511961000014", status="arquivado"),
        "other_org": make_person(admin, other, "+5511961000015"),
        "unknown": str(uuid4()),
    }
    service = build_service()
    channel_id = connected_channel(service, org)
    with pytest.raises(SendRefused) as refused:
        service.send_text(ctx(org), channel_id, people[case], "Oi", "it-key-refuse-01")
    assert refused.value.code == "recipient_not_authorized"
    assert (
        scalar(
            admin,
            "select count(*) from koinon_whatsapp.channel_messages where channel_id = %s",
            [channel_id],
        )
        == 0
    )


def test_recipient_options_list_only_eligible_people_without_phones(admin) -> None:
    org = make_org(admin)
    good = make_person(admin, org, "+5511961000021")
    make_person(admin, org, "+5511961000022", consent=False)
    make_person(admin, org, "+5511961000023", opted_out=True)
    options = build_service().recipient_options(ctx(org), "comunicados", None)
    assert [item["id"] for item in options] == [good]
    assert set(options[0]) == {"id", "name"}
    assert build_service().recipient_options(ctx(org), "eventos", None) == []


def test_another_organization_cannot_reach_the_channel(admin) -> None:
    org, other = make_org(admin), make_org(admin)
    service = build_service()
    channel_id = connected_channel(service, org)
    person = make_person(admin, other, "+5511961000031")
    for call in (
        lambda: service.get_channel(ctx(other), channel_id),
        lambda: service.refresh_status(ctx(other), channel_id),
        lambda: service.pairing_qr(ctx(other), channel_id),
        lambda: service.disconnect(ctx(other), channel_id),
        lambda: service.messages(ctx(other), channel_id, 20, None),
        lambda: service.activity(ctx(other), channel_id, 20, None),
        lambda: service.summary(ctx(other), channel_id),
        lambda: service.send_text(ctx(other), channel_id, person, "x", "it-key-cross-001"),
        lambda: service.simulate(ctx(other), channel_id, "inbound"),
    ):
        with pytest.raises(ChannelAccessDenied):
            call()
    assert service.list_channels(ctx(other)) == []


def test_simulation_requires_the_flag_and_a_simulated_channel(admin) -> None:
    org = make_org(admin)
    channel_id = connected_channel(build_service(), org)
    with pytest.raises(SimulationDisabled):
        build_service(simulation=False).simulate(ctx(org), channel_id, "inbound")
    authorize_evolution_pilot(admin, org)
    real = PostgresChannelStore(GATEWAY_DSN).register(
        org, "evolution", f"s23-it-{uuid4().hex[:12]}"
    )
    with pytest.raises(ChannelProviderMismatch):  # a real channel is never driven by the mock
        build_service().simulate(ctx(org), real, "inbound")


def test_receipts_reach_the_message_and_the_timeline(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000041")
    service = build_service()
    channel_id = connected_channel(service, org)
    sent = service.send_text(ctx(org), channel_id, person, "Oi", "it-key-receipt-1")
    assert service.simulate(ctx(org), channel_id, "delivered", sent.id) == "processed"
    assert service.simulate(ctx(org), channel_id, "read", sent.id) == "processed"
    assert service.simulate(ctx(org), channel_id, "delivered", sent.id) == "stale"  # never back
    assert service.simulate(ctx(org), channel_id, "failed", sent.id) == "stale"  # not after read
    assert service.simulate(ctx(org), channel_id, "inbound") == "processed"
    page = service.messages(ctx(org), channel_id, 20, None)
    states = {item["direction"]: item["state"] for item in page["items"]}
    assert states == {"outbound": "read", "inbound": "delivered"}
    summary = service.summary(ctx(org), channel_id)
    assert (summary["processed"], summary["delivered"], summary["received"]) == (1, 1, 1)
    kinds = {item["kind"] for item in service.activity(ctx(org), channel_id, 50, None)["items"]}
    assert {
        "channel_created",
        "state_changed",
        "message_submitted",
        "message_accepted",
        "message_delivered",
        "message_read",
        "message_received",
    } <= kinds


def test_pagination_is_keyset_ordered_and_clamped(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000051")
    service = build_service()
    channel_id = connected_channel(service, org)
    for index in range(5):
        service.send_text(ctx(org), channel_id, person, f"m{index}", f"it-key-page-{index:04d}")
    first = service.messages(ctx(org), channel_id, 2, None)
    assert len(first["items"]) == 3  # one extra row signals "more"
    last = first["items"][1]
    second = service.messages(ctx(org), channel_id, 2, (last["createdAt"], last["id"]))
    seen = {item["id"] for item in first["items"][:2]}
    assert not seen & {item["id"] for item in second["items"]}
    assert service.messages(ctx(org), channel_id, 1000, None)["limit"] == 50


def test_concurrent_sends_with_one_key_reach_the_provider_once(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000061")
    channel_id = connected_channel(build_service(), org)
    results = race(
        8,
        lambda i: build_service().send_text(ctx(org), channel_id, person, "Oi", "it-key-race-0001"),
    )
    assert all(not isinstance(item, Exception) for item in results), results
    assert sum(1 for item in results if item.created) == 1
    assert len({item.id for item in results}) == 1
    assert (
        scalar(
            admin,
            "select count(*) from koinon_whatsapp.channel_messages where channel_id = %s",
            [channel_id],
        )
        == 1
    )
    assert (
        scalar(
            admin,
            "select message_seq from koinon_whatsapp.mock_instances"
            " where external_instance_id = (select external_instance_id"
            " from public.whatsapp_channels where id = %s)",
            [channel_id],
        )
        == 1
    )


def test_concurrent_sends_with_one_key_and_different_content_conflict(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000062")
    channel_id = connected_channel(build_service(), org)
    results = race(
        6,
        lambda i: build_service().send_text(
            ctx(org), channel_id, person, f"Texto {i % 2}", "it-key-race-0002"
        ),
    )
    created = [item for item in results if not isinstance(item, Exception) and item.created]
    assert len(created) == 1
    assert all(
        isinstance(item, IdempotencyConflict) or not item.created
        for item in results
        if item is not created[0]
    )
    assert (
        scalar(
            admin,
            "select count(*) from koinon_whatsapp.channel_messages where channel_id = %s",
            [channel_id],
        )
        == 1
    )


def test_distinct_keys_get_distinct_sequential_provider_ids(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000063")
    channel_id = connected_channel(build_service(), org)
    results = race(
        6,
        lambda i: build_service().send_text(
            ctx(org), channel_id, person, "Oi", f"it-key-seq-{i:05d}"
        ),
    )
    assert all(not isinstance(item, Exception) for item in results), results
    ids = [
        row[0]
        for row in admin.execute(
            "select external_message_id from koinon_whatsapp.channel_messages"
            " where channel_id = %s",
            [channel_id],
        ).fetchall()
    ]
    assert len(set(ids)) == 6 and all(item for item in ids)


def test_reconcile_races_with_a_receipt_without_losing_it(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000071")
    service = build_service()
    channel_id = connected_channel(service, org)
    external_instance = scalar(
        admin,
        "select external_instance_id from public.whatsapp_channels where id = %s",
        [channel_id],
    )
    sent = service.send_text(ctx(org), channel_id, person, "Oi", "it-key-recon-001")
    # A result that was never saved: still 'processing' but the provider id is known.
    admin.execute(
        "update koinon_whatsapp.channel_messages set state = 'processing',"
        " updated_at = now() - interval '1 hour' where id = %s",
        [sent.id],
    )
    ref = PostgresChannelStore(GATEWAY_DSN).message_ref(sent.id, channel_id, org)
    assert ref is not None and ref["externalMessageId"]

    def work(index: int) -> Any:
        if index == 0:
            return build_service().reconcile_stuck(900)
        return build_service().simulate(ctx(org), channel_id, "delivered", sent.id)

    race(2, work)
    final = scalar(
        admin, "select state from koinon_whatsapp.channel_messages where id = %s", [sent.id]
    )
    assert final in {"delivered", "delivery_unknown"}
    if final == "delivery_unknown":  # reconcile won the race: the receipt still resolves it
        assert build_service().simulate(ctx(org), channel_id, "delivered", sent.id) == "processed"
    assert (
        scalar(admin, "select state from koinon_whatsapp.channel_messages where id = %s", [sent.id])
        == "delivered"
    )
    assert external_instance


def test_reconcile_is_idempotent_and_never_touches_advanced_states(admin) -> None:
    org = make_org(admin)
    person = make_person(admin, org, "+5511961000072")
    service = build_service()
    channel_id = connected_channel(service, org)
    done = service.send_text(ctx(org), channel_id, person, "Oi", "it-key-recon-002")
    service.simulate(ctx(org), channel_id, "delivered", done.id)
    admin.execute(
        "update koinon_whatsapp.channel_messages set updated_at = now() - interval"
        " '1 hour' where id = %s",
        [done.id],
    )
    stuck = service.send_text(ctx(org), channel_id, person, "Oi 2", "it-key-recon-003")
    admin.execute(
        "update koinon_whatsapp.channel_messages set state = 'processing',"
        " updated_at = now() - interval '1 hour' where id = %s",
        [stuck.id],
    )
    changed = build_service().reconcile_stuck(900)
    assert changed >= 1
    build_service().reconcile_stuck(900)  # a second pass changes nothing more
    states = dict(
        admin.execute(
            "select id::text, state from koinon_whatsapp.channel_messages where channel_id = %s",
            [channel_id],
        ).fetchall()
    )
    assert states[done.id] == "delivered" and states[stuck.id] == "delivery_unknown"
    with pytest.raises(WhatsAppUnavailable):
        build_service().reconcile_stuck(5)  # the window has a floor


def test_gateway_cannot_read_the_new_tables_or_internal_functions() -> None:
    with psycopg.connect(GATEWAY_DSN, autocommit=True) as connection:
        for query in (
            "select * from koinon_whatsapp.mock_instances",
            "select * from koinon_whatsapp.channel_activity",
            "select koinon_whatsapp.mock_assert('x')",
            "select koinon_whatsapp.activity_add(gen_random_uuid(), gen_random_uuid(),"
            " 'channel_created', null, null)",
        ):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                connection.execute(query)  # type: ignore[call-overload]
