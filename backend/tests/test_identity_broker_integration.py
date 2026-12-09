"""AUTH-01B.2 integration against a disposable Supabase stack (CI auth-stack-smoke).

Runs the real psycopg adapter as a least-privilege login that is only a member of
koinon_identity_broker, and races concurrent calls. Skipped unless both DSNs are
set; never point these at a hosted database.
"""

from __future__ import annotations

import hashlib
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from threading import Barrier

import psycopg
import pytest

from app.domain.identity import FirebaseProof, SupabaseProof
from app.infrastructure.identity import IdentityRegistryMisconfigured, PostgresIdentityRegistry

BROKER_DSN = os.getenv("KOINON_IDENTITY_BROKER_TEST_DSN", "")
ADMIN_DSN = os.getenv("KOINON_IDENTITY_ADMIN_TEST_DSN", "")
ISSUER = "https://securetoken.google.com/koinon-isolated-e2e"
pytestmark = pytest.mark.skipif(
    not (BROKER_DSN and ADMIN_DSN), reason="disposable identity broker stack not configured")


@pytest.fixture(scope="module", autouse=True)
def firebase_issuer_configured_but_disabled() -> None:
    with psycopg.connect(ADMIN_DSN) as connection:
        connection.execute(
            "insert into koinon_private.identity_issuers(provider, issuer, audience, enabled) "
            "values ('firebase', %s, 'koinon-isolated-e2e', false) "
            "on conflict (provider, issuer) do update set enabled = false", (ISSUER,))
        enabled = connection.execute(
            "select count(*) from koinon_private.identity_issuers "
            "where provider = 'firebase' and enabled").fetchone()
    assert enabled == (0,)


def supabase_account() -> uuid.UUID:
    identity = uuid.uuid4()
    with psycopg.connect(ADMIN_DSN) as connection:
        connection.execute(
            "insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at) "
            "values (%s, '00000000-0000-0000-0000-000000000000', 'authenticated', "
            "'authenticated', %s, now(), now())",
            (identity, f"b2-{identity}@example.invalid"))
    return identity


def firebase(subject: str) -> FirebaseProof:
    return FirebaseProof(issuer=ISSUER, subject=subject, auth_time=datetime.now(UTC))


def supabase(identity: uuid.UUID, session: str) -> SupabaseProof:
    return SupabaseProof(identity_id=identity,
                         session_sha256=hashlib.sha256(session.encode()).digest(),
                         auth_time=datetime.now(UTC))


def race(count: int, call):  # type: ignore[no-untyped-def]
    barrier = Barrier(count)

    def run(_: int) -> str:
        barrier.wait()
        return str(call()["status"])

    with ThreadPoolExecutor(max_workers=count) as pool:
        return sorted(pool.map(run, range(count)))


def test_adapter_refuses_privileged_logins_and_broker_cannot_read_registry():
    with pytest.raises(IdentityRegistryMisconfigured):
        PostgresIdentityRegistry(ADMIN_DSN).provision_firebase(
            firebase(f"b2-priv-{uuid.uuid4()}"), uuid.uuid4())
    with psycopg.connect(BROKER_DSN) as connection:
        for statement in ("select 1 from koinon_private.identities limit 1",
                          "select 1 from public.organization_memberships limit 1",
                          "insert into koinon_private.identity_links default values"):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                connection.execute(statement)
            connection.rollback()


def test_concurrent_provisioning_creates_exactly_one_identity():
    registry = PostgresIdentityRegistry(BROKER_DSN)
    subject = f"b2-race-{uuid.uuid4()}"
    statuses = race(8, lambda: registry.provision_firebase(firebase(subject), uuid.uuid4()))
    assert statuses == ["existing"] * 7 + ["provisioned"]
    with psycopg.connect(ADMIN_DSN) as connection:
        links = connection.execute(
            "select count(*), count(distinct identity_id) from koinon_private.identity_links "
            "where provider = 'firebase' and issuer = %s and subject = %s",
            (ISSUER, subject)).fetchone()
    assert links == (1, 1)


def test_concurrent_confirmation_consumes_the_challenge_once():
    registry = PostgresIdentityRegistry(BROKER_DSN)
    identity, subject = supabase_account(), f"b2-confirm-{uuid.uuid4()}"
    nonce = hashlib.sha256(b"race-nonce").digest()
    started = registry.start_firebase_link(
        supabase(identity, "s"), firebase(subject), nonce, uuid.uuid4())
    challenge = uuid.UUID(str(started["challenge_id"]))
    statuses = race(6, lambda: registry.confirm_firebase_link(
        challenge, nonce, supabase(identity, "s"), firebase(subject), uuid.uuid4()))
    assert statuses == ["invalid_challenge"] * 5 + ["linked"]


def test_two_accounts_racing_for_one_firebase_subject_cannot_both_link():
    registry = PostgresIdentityRegistry(BROKER_DSN)
    first, second = supabase_account(), supabase_account()
    subject = f"b2-takeover-{uuid.uuid4()}"
    challenges = []
    for identity in (first, second):
        nonce = hashlib.sha256(identity.bytes).digest()
        started = registry.start_firebase_link(
            supabase(identity, str(identity)), firebase(subject), nonce, uuid.uuid4())
        assert started["status"] == "pending"
        challenges.append((identity, uuid.UUID(str(started["challenge_id"])), nonce))
    barrier = Barrier(2)

    def confirm(entry: tuple[uuid.UUID, uuid.UUID, bytes]) -> str:
        identity, challenge, nonce = entry
        barrier.wait()
        return str(registry.confirm_firebase_link(
            challenge, nonce, supabase(identity, str(identity)), firebase(subject),
            uuid.uuid4())["status"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = sorted(pool.map(confirm, challenges))
    assert statuses == ["conflict", "linked"]
    with psycopg.connect(ADMIN_DSN) as connection:
        owners = connection.execute(
            "select count(*) from koinon_private.identity_links "
            "where provider = 'firebase' and issuer = %s and subject = %s",
            (ISSUER, subject)).fetchone()
        memberships = connection.execute(
            "select count(*) from public.organization_memberships where user_id = any(%s)",
            ([first, second],)).fetchone()
    assert owners == (1,) and memberships == (0,)


def test_global_logout_is_recorded_on_the_link_and_audited():
    registry = PostgresIdentityRegistry(BROKER_DSN)
    subject = f"c1-{uuid.uuid4()}"
    assert registry.provision_firebase(firebase(subject), uuid.uuid4())["status"] == "provisioned"
    result = registry.revoke_firebase_sessions(
        ISSUER, subject, "user_global_logout", uuid.uuid4())
    assert result["status"] == "sessions_revoked"
    with psycopg.connect(ADMIN_DSN) as connection:
        row = connection.execute(
            "select tokens_valid_after is not null, state from koinon_private.identity_links "
            "where provider = 'firebase' and subject = %s", (subject,)).fetchone()
    assert row == (True, "active")
