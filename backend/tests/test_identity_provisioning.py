"""AUTH-01B.2 unit and HTTP tests with signed synthetic tokens and in-memory fakes.

These prove backend validation and flow control only. Database semantics are
covered by supabase/tests/auth_01b2_identity.sql and the broker integration test;
none of this is a real Firebase homologation (AUTH-01C).
"""

from __future__ import annotations

import hashlib
import logging
import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app import create_app
from app.application.identity import (
    IdentityDependencyUnavailable,
    IdentityFlowError,
    IdentityService,
    challenge_digest,
)
from app.domain.identity import (
    BrokerResult,
    FirebaseAccountState,
    FirebaseProof,
    SupabaseProof,
)
from app.infrastructure.auth import FirebaseIdTokenValidator, SupabaseJwtValidator
from tests.test_health import settings

PROJECT = "koinon-isolated-e2e"
FIREBASE_ISSUER = f"https://securetoken.google.com/{PROJECT}"
SUPABASE_ISSUER = "http://127.0.0.1:54321/auth/v1"
NOW = datetime.now(UTC).replace(microsecond=0)
FIREBASE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
SUPABASE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
MANAGER = uuid.UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
OTHER_MANAGER = uuid.UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
SESSION = uuid.UUID("cccccccc-cccc-4ccc-8ccc-cccccccccccc")


def _public_pem(key: rsa.RSAPrivateKey) -> str:
    return key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()


def firebase_token(subject: str = "firebase-user-a", *, auth_age: int = 30,
                   key: rsa.RSAPrivateKey = FIREBASE_KEY, **overrides: object) -> str:
    issued = int(NOW.timestamp())
    claims: dict[str, object] = {
        "sub": subject, "iss": FIREBASE_ISSUER, "aud": PROJECT,
        "iat": issued, "auth_time": issued - auth_age, "exp": issued + 3600,
        "email": "same@example.invalid", "email_verified": True,
        "firebase": {"sign_in_provider": "password"},
    }
    claims.update(overrides)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "firebase-key"})


def supabase_token(subject: uuid.UUID = MANAGER, *, session: uuid.UUID = SESSION,
                   auth_age: int = 30, **overrides: object) -> str:
    issued = int(NOW.timestamp())
    claims: dict[str, object] = {
        "sub": str(subject), "iss": SUPABASE_ISSUER, "aud": "authenticated",
        "role": "authenticated", "iat": issued, "exp": issued + 3600,
        "session_id": str(session), "is_anonymous": False,
        "amr": [{"method": "password", "timestamp": issued - auth_age}],
        "email": "same@example.invalid",
    }
    claims.update(overrides)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, SUPABASE_KEY, algorithm="RS256", headers={"kid": "sb-key"})


class FakeAdmin:
    def __init__(self) -> None:
        self.states: dict[str, FirebaseAccountState] = {}
        self.granted: list[str] = []
        self.revoked: list[str] = []
        self.unavailable = False
        self.signed_out: list[str] = []

    def revoke_sessions(self, subject: str) -> None:
        self.signed_out.append(subject)

    def account_state(self, subject: str) -> FirebaseAccountState | None:
        if self.unavailable:
            raise IdentityDependencyUnavailable("down")
        return self.states.get(subject, FirebaseAccountState(False, None))

    def grant_database_role(self, subject: str) -> None:
        self.granted.append(subject)

    def revoke_database_role(self, subject: str) -> None:
        self.revoked.append(subject)


class InMemoryRegistry:
    """Mirrors the broker contract closely enough to exercise flow control."""

    def __init__(self) -> None:
        self.identities: dict[uuid.UUID, str] = {MANAGER: "active", OTHER_MANAGER: "active"}
        self.firebase: dict[tuple[str, str], tuple[uuid.UUID, str]] = {}
        self.challenges: dict[uuid.UUID, dict[str, object]] = {}
        self.calls: list[tuple[object, ...]] = []

    def provision_firebase(self, proof: FirebaseProof, request_id: uuid.UUID) -> BrokerResult:
        self.calls.append(("provision", proof, request_id))
        link = self.firebase.get((proof.issuer, proof.subject))
        if link:
            active = link[1] == "active" and self.identities[link[0]] == "active"
            return {"status": "existing" if active else "inactive"}
        identity = uuid.uuid4()
        self.identities[identity] = "active"
        self.firebase[(proof.issuer, proof.subject)] = (identity, "active")
        return {"status": "provisioned"}

    def start_firebase_link(self, supabase: SupabaseProof, firebase: FirebaseProof,
                            nonce_sha256: bytes, request_id: uuid.UUID) -> BrokerResult:
        self.calls.append(("start", supabase, firebase, nonce_sha256))
        if self.identities.get(supabase.identity_id) != "active":
            return {"status": "inactive"}
        if (firebase.issuer, firebase.subject) in self.firebase or any(
                identity == supabase.identity_id for identity, _ in self.firebase.values()):
            return {"status": "conflict"}
        challenge_id = uuid.uuid4()
        self.challenges[challenge_id] = {
            "identity": supabase.identity_id, "session": supabase.session_sha256,
            "subject": firebase.subject, "nonce": nonce_sha256, "state": "pending"}
        return {"status": "pending", "challenge_id": str(challenge_id),
                "expires_at": "2026-12-08T12:05:00+00:00"}

    def confirm_firebase_link(self, challenge_id: uuid.UUID, nonce_sha256: bytes,
                              supabase: SupabaseProof, firebase: FirebaseProof,
                              request_id: uuid.UUID) -> BrokerResult:
        self.calls.append(("confirm", challenge_id, nonce_sha256, supabase, firebase))
        challenge = self.challenges.get(challenge_id)
        if not challenge or challenge["state"] != "pending":
            return {"status": "invalid_challenge"}
        if (challenge["identity"] != supabase.identity_id
                or challenge["session"] != supabase.session_sha256
                or challenge["subject"] != firebase.subject):
            return {"status": "invalid_challenge"}
        if challenge["nonce"] != nonce_sha256:
            challenge["state"] = "cancelled"
            return {"status": "invalid_challenge"}
        challenge["state"] = "consumed"
        self.firebase[(firebase.issuer, firebase.subject)] = (supabase.identity_id, "active")
        return {"status": "linked"}

    def unlink_firebase(self, supabase: SupabaseProof, request_id: uuid.UUID) -> BrokerResult:
        for key, (identity, state) in self.firebase.items():
            if identity == supabase.identity_id and state == "active":
                self.firebase[key] = (identity, "disabled")
                return {"status": "unlinked", "issuer": key[0], "subject": key[1]}
        return {"status": "not_linked"}

    def revoke_firebase(self, issuer: str, subject: str, reason: str,
                        request_id: uuid.UUID) -> BrokerResult:
        link = self.firebase.get((issuer, subject))
        if link is None:
            return {"status": "not_found"}
        self.firebase[(issuer, subject)] = (link[0], "disabled")
        return {"status": "revoked" if link[1] == "active" else "already_revoked",
                "identity_deactivated": True}

    def revoke_firebase_sessions(self, issuer, subject, reason, request_id):
        self.calls.append("revoke_sessions")
        return {"status": "sessions_revoked"}

    def deactivate_identity(self, identity_id: uuid.UUID, reason: str,
                            request_id: uuid.UUID) -> BrokerResult:
        if identity_id not in self.identities:
            return {"status": "not_found"}
        self.identities[identity_id] = "deactivated"
        accounts = [{"issuer": i, "subject": s}
                    for (i, s), (identity, _) in self.firebase.items() if identity == identity_id]
        return {"status": "deactivated", "firebase_accounts": accounts}


def build_service() -> tuple[IdentityService, InMemoryRegistry, FakeAdmin]:
    registry, admin = InMemoryRegistry(), FakeAdmin()
    firebase = FirebaseIdTokenValidator(
        PROJECT, fetcher=lambda: {"firebase-key": _public_pem(FIREBASE_KEY)})
    supabase = SupabaseJwtValidator(
        issuer=SUPABASE_ISSUER, audience="authenticated", jwks_url="unused",
        fetcher=lambda: {"keys": [{**jwt.algorithms.RSAAlgorithm.to_jwk(
            SUPABASE_KEY.public_key(), as_dict=True), "kid": "sb-key"}]})
    return IdentityService(registry, admin, firebase, supabase, clock=lambda: NOW), registry, admin


def request_id() -> uuid.UUID:
    return uuid.uuid4()


# -- provisioning ---------------------------------------------------------------

def test_provisioning_is_idempotent_and_sets_only_the_backend_claim():
    service, registry, admin = build_service()
    assert service.provision_firebase(
        service.firebase_proof(firebase_token()), request_id()) == "provisioned"
    assert service.provision_firebase(
        service.firebase_proof(firebase_token()), request_id()) == "existing"
    assert len([key for key in registry.firebase if key[1] == "firebase-user-a"]) == 1
    assert admin.granted == ["firebase-user-a", "firebase-user-a"]
    proof = registry.calls[0][1]
    assert isinstance(proof, FirebaseProof) and proof.issuer == FIREBASE_ISSUER


@pytest.mark.parametrize("token", [
    firebase_token(key=rsa.generate_private_key(public_exponent=65537, key_size=2048)),
    firebase_token(aud="another-project"),
    firebase_token(iss="https://securetoken.google.com/another-project"),
    firebase_token(exp=int(NOW.timestamp()) - 60),
    firebase_token(role="service_role"),
    firebase_token(firebase={"sign_in_provider": "anonymous"}),
    firebase_token(auth_time=None),
    firebase_token(sub=""),
    "not-a-jwt",
])
def test_provisioning_rejects_invalid_tokens(token: str):
    service, registry, admin = build_service()
    with pytest.raises(IdentityFlowError) as error:
        service.provision_firebase(service.firebase_proof(token), request_id())
    assert error.value.http_status == 401
    assert registry.calls == [] and admin.granted == []


def test_provisioning_requires_recent_authentication_and_live_account():
    service, registry, admin = build_service()
    with pytest.raises(IdentityFlowError) as stale:
        service.provision_firebase(
            service.firebase_proof(firebase_token(auth_age=11 * 60)), request_id())
    assert stale.value.code == "reauthentication_required"

    admin.states["firebase-user-a"] = FirebaseAccountState(disabled=True, tokens_valid_after=None)
    with pytest.raises(IdentityFlowError) as disabled:
        service.provision_firebase(service.firebase_proof(firebase_token()), request_id())
    assert disabled.value.code == "identity_inactive"

    admin.states["firebase-user-a"] = FirebaseAccountState(
        disabled=False, tokens_valid_after=NOW - timedelta(seconds=5))
    with pytest.raises(IdentityFlowError) as revoked:
        service.provision_firebase(
            service.firebase_proof(firebase_token(auth_age=30)), request_id())
    assert revoked.value.code == "session_revoked"
    assert registry.calls == [] and admin.granted == []


def test_inactive_identity_gets_no_claim():
    service, registry, admin = build_service()
    service.provision_firebase(service.firebase_proof(firebase_token()), request_id())
    identity, _ = registry.firebase[(FIREBASE_ISSUER, "firebase-user-a")]
    registry.identities[identity] = "deactivated"
    admin.granted.clear()
    with pytest.raises(IdentityFlowError) as error:
        service.provision_firebase(service.firebase_proof(firebase_token()), request_id())
    assert error.value.code == "identity_inactive" and admin.granted == []


def test_firebase_admin_outage_fails_closed():
    service, registry, admin = build_service()
    admin.unavailable = True
    with pytest.raises(IdentityDependencyUnavailable):
        service.provision_firebase(service.firebase_proof(firebase_token()), request_id())
    assert registry.calls == []


# -- linking --------------------------------------------------------------------

def test_link_requires_both_recent_proofs_and_is_single_use():
    service, registry, admin = build_service()
    challenge = service.start_link(supabase_token(), firebase_token("fb-link"), request_id())
    start = registry.calls[-1]
    # Only digests leave the backend: neither tokens nor the raw challenge.
    assert start[3] == challenge_digest(challenge.challenge)
    assert all(challenge.challenge not in repr(part) for part in start)
    assert isinstance(start[1], SupabaseProof) and start[1].identity_id == MANAGER
    assert start[1].session_sha256 == hashlib.sha256(
        b"koinon.supabase.session:" + SESSION.bytes).digest()

    assert service.confirm_link(supabase_token(), firebase_token("fb-link"),
                                challenge.challenge_id, challenge.challenge,
                                request_id()) == "linked"
    assert admin.granted == ["fb-link"]
    assert registry.firebase[(FIREBASE_ISSUER, "fb-link")] == (MANAGER, "active")

    with pytest.raises(IdentityFlowError) as replay:
        service.confirm_link(supabase_token(), firebase_token("fb-link"),
                             challenge.challenge_id, challenge.challenge, request_id())
    assert replay.value.code == "invalid_challenge"


def test_link_is_bound_to_the_session_and_accounts():
    service, registry, _ = build_service()
    challenge = service.start_link(supabase_token(), firebase_token("fb-bound"), request_id())
    for supabase, firebase in (
        (supabase_token(session=uuid.uuid4()), firebase_token("fb-bound")),
        (supabase_token(OTHER_MANAGER), firebase_token("fb-bound")),
        (supabase_token(), firebase_token("fb-other")),
    ):
        with pytest.raises(IdentityFlowError) as error:
            service.confirm_link(supabase, firebase, challenge.challenge_id,
                                 challenge.challenge, request_id())
        assert error.value.code == "invalid_challenge"
    # A different nonce from the bound session burns the challenge.
    with pytest.raises(IdentityFlowError):
        service.confirm_link(supabase_token(), firebase_token("fb-bound"),
                             challenge.challenge_id, "A" * 43, request_id())
    with pytest.raises(IdentityFlowError):
        service.confirm_link(supabase_token(), firebase_token("fb-bound"),
                             challenge.challenge_id, challenge.challenge, request_id())
    assert (FIREBASE_ISSUER, "fb-bound") not in registry.firebase


@pytest.mark.parametrize("token", [
    supabase_token(auth_age=11 * 60),
    supabase_token(amr=None),
    supabase_token(session_id=None),
    supabase_token(is_anonymous=True),
    supabase_token(role="service_role"),
    supabase_token(sub="not-a-uuid"),
    supabase_token(aud="other"),
])
def test_link_rejects_weak_or_invalid_supabase_sessions(token: str):
    service, registry, _ = build_service()
    with pytest.raises(IdentityFlowError) as error:
        service.start_link(token, firebase_token("fb-weak"), request_id())
    assert error.value.http_status == 401
    assert registry.calls == []


def test_link_conflicts_never_merge_identities_or_follow_email():
    service, registry, admin = build_service()
    service.provision_firebase(
        service.firebase_proof(firebase_token("fb-standalone")), request_id())
    with pytest.raises(IdentityFlowError) as in_use:
        service.start_link(supabase_token(), firebase_token("fb-standalone"), request_id())
    assert in_use.value.code == "identity_conflict"

    challenge = service.start_link(supabase_token(), firebase_token("fb-first"), request_id())
    service.confirm_link(supabase_token(), firebase_token("fb-first"),
                         challenge.challenge_id, challenge.challenge, request_id())
    with pytest.raises(IdentityFlowError) as second:
        service.start_link(supabase_token(), firebase_token("fb-second"), request_id())
    assert second.value.code == "identity_conflict"
    # Same e-mail claim on both tokens never links OTHER_MANAGER.
    with pytest.raises(IdentityFlowError):
        service.start_link(supabase_token(OTHER_MANAGER), firebase_token("fb-first"),
                           request_id())
    assert registry.firebase[(FIREBASE_ISSUER, "fb-first")][0] == MANAGER


def test_unlink_revoke_and_deactivate_remove_the_claim():
    service, registry, admin = build_service()
    challenge = service.start_link(supabase_token(), firebase_token("fb-life"), request_id())
    service.confirm_link(supabase_token(), firebase_token("fb-life"),
                         challenge.challenge_id, challenge.challenge, request_id())
    assert service.unlink_firebase(supabase_token(), request_id()) == "unlinked"
    assert admin.revoked == ["fb-life"]
    with pytest.raises(IdentityFlowError) as again:
        service.unlink_firebase(supabase_token(), request_id())
    assert again.value.code == "not_linked"

    service.provision_firebase(service.firebase_proof(firebase_token("fb-op")), request_id())
    assert service.revoke_firebase(FIREBASE_ISSUER, "fb-op", "account_compromised",
                                   request_id()) == "revoked"
    assert service.revoke_firebase(FIREBASE_ISSUER, "fb-op", "account_compromised",
                                   request_id()) == "already_revoked"
    with pytest.raises(IdentityFlowError):
        service.revoke_firebase(FIREBASE_ISSUER, "fb-op", "Bad Reason!", request_id())
    assert service.deactivate_identity(MANAGER, "offboarded", request_id()) == "deactivated"
    assert admin.revoked.count("fb-life") == 2 and "fb-op" in admin.revoked


# -- HTTP -----------------------------------------------------------------------

def http_client(service: IdentityService | None):
    app = create_app(replace(settings(), firebase_auth_enabled=False))
    if service is not None:
        app.extensions["koinon_identity_service"] = service
    return app.test_client()


def test_endpoints_are_absent_while_not_configured():
    response = http_client(None).post("/api/v1/identity/firebase/provision",
                                      json={"firebase_id_token": firebase_token()})
    assert response.status_code == 404


def test_http_csrf_and_shape_guards():
    service, registry, _ = build_service()
    client = http_client(service)
    url = "/api/v1/identity/firebase/provision"
    assert client.post(url, data="firebase_id_token=x",
                       content_type="application/x-www-form-urlencoded").status_code == 415
    assert client.post(url, json={"firebase_id_token": firebase_token()},
                       headers={"Origin": "https://evil.example"}).status_code == 403
    # A client-chosen UUID is never accepted, not even alongside a valid token.
    extra = client.post(url, json={"firebase_id_token": firebase_token(),
                                   "identity_id": str(MANAGER)})
    assert extra.status_code == 400
    assert registry.calls == []


def test_http_link_flow_requires_explicit_confirmation_and_hides_tokens(caplog):
    service, _, admin = build_service()
    client = http_client(service)
    headers = {"Authorization": f"Bearer {supabase_token()}",
               "Origin": "http://localhost:3000"}
    fb = firebase_token("fb-http")
    audit_logger = logging.getLogger("koinon")
    audit_logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="koinon")
    try:
        started = client.post("/api/v1/identity/links/firebase/challenge",
                              json={"firebase_id_token": fb}, headers=headers)
        assert started.status_code == 201
        assert started.headers["Cache-Control"] == "no-store"
        body = started.json
        unconfirmed = client.post("/api/v1/identity/links/firebase/confirm", json={
            "firebase_id_token": fb, "challenge_id": body["challenge_id"],
            "challenge": body["challenge"], "confirm": "yes"}, headers=headers)
        assert unconfirmed.status_code == 400
        confirmed = client.post("/api/v1/identity/links/firebase/confirm", json={
            "firebase_id_token": fb, "challenge_id": body["challenge_id"],
            "challenge": body["challenge"], "confirm": True}, headers=headers)
        assert confirmed.status_code == 200 and confirmed.json["status"] == "linked"
        replay = client.post("/api/v1/identity/links/firebase/confirm", json={
            "firebase_id_token": fb, "challenge_id": body["challenge_id"],
            "challenge": body["challenge"], "confirm": True}, headers=headers)
        assert replay.status_code == 409
    finally:
        audit_logger.removeHandler(caplog.handler)
    assert admin.granted == ["fb-http"]
    logged = caplog.text
    assert fb not in logged and body["challenge"] not in logged
    assert "fb-http" not in logged and "example.invalid" not in logged
    assert "identity_link_confirm_success" in logged
    assert "identity_link_confirm_invalid_challenge" in logged


def test_http_maps_dependency_outage_to_503():
    service, _, admin = build_service()
    admin.unavailable = True
    response = http_client(service).post("/api/v1/identity/firebase/provision",
                                         json={"firebase_id_token": firebase_token()})
    assert response.status_code == 503
    assert response.json == {"error": "dependency_unavailable"}
