"""AUTH-01B.3: sessions, Admin adapter and limits. Synthetic tokens and fakes only."""

from __future__ import annotations

import json
import uuid
from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives import serialization

from app import _firebase_account_admin
from app.application.authorization import AuthenticationError
from app.application.identity import IdentityDependencyUnavailable, IdentityFlowError
from app.config import Settings
from app.domain.auth import AuthenticatedPrincipal
from app.domain.identity import FirebaseAccountState
from app.infrastructure.auth import (
    FirebaseIdTokenValidator,
    FirebaseTenantAuthProvider,
    IssuerRoutingAuthProvider,
)
from app.infrastructure.firebase_admin_adapter import FirebaseAdminAccountAdmin
from app.infrastructure.identity import UnavailableFirebaseAccountAdmin
from app.infrastructure.rate_limit import RateLimiter
from tests.test_health import settings
from tests.test_identity_provisioning import (
    FIREBASE_ISSUER,
    FIREBASE_KEY,
    NOW,
    PROJECT,
    _public_pem,
    build_service,
    firebase_token,
    http_client,
    supabase_token,
)


def active_token(**overrides: object) -> str:
    return firebase_token(role="authenticated", **overrides)  # type: ignore[arg-type]


def test_session_survives_renewal_but_not_age_revocation_or_disable():
    service, _, admin = build_service()
    # A refreshed ID token keeps the original auth_time (hours old).
    assert service.verify_session(active_token(auth_age=3 * 3600)) == "active"
    assert service.verify_session(firebase_token()) == "provision_required"
    with pytest.raises(IdentityFlowError, match="reauthentication_required"):
        service.verify_session(active_token(auth_age=13 * 3600))
    admin.states["firebase-user-a"] = FirebaseAccountState(False, NOW)
    with pytest.raises(IdentityFlowError, match="session_revoked"):
        service.verify_session(active_token(auth_age=60))
    admin.states["firebase-user-a"] = FirebaseAccountState(True, None)
    with pytest.raises(IdentityFlowError, match="identity_inactive"):
        service.verify_session(active_token())


def test_expired_token_and_unverified_password_email_are_refused():
    service, _, _ = build_service()
    with pytest.raises(IdentityFlowError, match="unauthenticated"):
        service.verify_session(active_token(exp=int(NOW.timestamp()) - 60))
    with pytest.raises(IdentityFlowError, match="email_not_verified"):
        service.verify_session(active_token(email_verified=False))
    social = active_token(email_verified=False, firebase={"sign_in_provider": "facebook.com"})
    assert service.verify_session(social) == "active"


def test_global_logout_cuts_the_registry_before_firebase():
    service, registry, admin = build_service()
    assert service.revoke_sessions(active_token(), uuid.uuid4()) == "revoked"
    assert registry.calls == ["revoke_sessions"]
    assert admin.signed_out == ["firebase-user-a"]


def test_registry_cut_stays_when_firebase_fails():
    service, registry, admin = build_service()

    def down(subject: str) -> None:
        raise IdentityDependencyUnavailable("down")

    admin.revoke_sessions = down  # type: ignore[method-assign]
    with pytest.raises(IdentityDependencyUnavailable):
        service.revoke_sessions(active_token(), uuid.uuid4())
    assert registry.calls == ["revoke_sessions"]


@pytest.mark.parametrize("mode", ["require", "prefer", "disable", ""])
def test_production_broker_connection_must_authenticate_the_server(monkeypatch, mode):
    monkeypatch.setenv("KOINON_ENV", "production")
    monkeypatch.setenv("KOINON_CORS_ALLOWED_ORIGINS", "https://app.example.test")
    suffix = f"?sslmode={mode}" if mode else ""
    monkeypatch.setenv("KOINON_IDENTITY_BROKER_DATABASE_URL",
                       "postgresql://u:p@db.example.test/postgres" + suffix)
    with pytest.raises(RuntimeError, match="verify-full"):
        Settings.from_environment()
    monkeypatch.setenv("KOINON_IDENTITY_BROKER_DATABASE_URL",
                       "postgresql://u:p@db.example.test/postgres?sslmode=verify-full")
    assert Settings.from_environment().identity_broker_database_url


def test_session_endpoints_and_provision_rate_limit():
    service, _, _ = build_service()
    client = http_client(service)
    checked = client.post("/api/v1/identity/firebase/session",
                          json={"firebase_id_token": active_token()})
    assert (checked.status_code, checked.get_json()) == (200, {"status": "active"})
    assert checked.headers["Cache-Control"] == "no-store"
    extra = client.post("/api/v1/identity/firebase/session",
                        json={"firebase_id_token": active_token(), "uid": "x"})
    assert extra.status_code == 400
    statuses = [client.post("/api/v1/identity/firebase/provision",
                            json={"firebase_id_token": firebase_token()}).status_code
                for _ in range(6)]
    assert statuses == [200] * 5 + [429]


def test_address_limit_ignores_spoofed_forwarded_header_without_trusted_proxy():
    service, _, _ = build_service()
    client = http_client(service)
    statuses = [
        client.post("/api/v1/identity/links/firebase/unlink", json={"confirm": False},
                    headers={"X-Forwarded-For": f"203.0.113.{n}"}).status_code
        for n in range(31)
    ]
    assert statuses[:30] == [400] * 30
    assert statuses[30] == 429


def test_rate_limiter_fails_closed_without_redis_outside_development():
    with pytest.raises(IdentityDependencyUnavailable):
        RateLimiter(None, "koinon:production", allow_memory=False).allow("x", "y", 1, 60)
    with pytest.raises(IdentityDependencyUnavailable):
        RateLimiter("redis://127.0.0.1:1/0", "n", allow_memory=True).allow("x", "y", 1, 60)


class NotFound(Exception):
    pass


class FakeSdk:
    UserNotFoundError = NotFound

    def __init__(self, claims: dict[str, object] | None = None) -> None:
        self.user = SimpleNamespace(disabled=False, tokens_valid_after_timestamp=1000,
                                    custom_claims=claims)
        self.calls: list[tuple[object, ...]] = []
        self.fail = False

    def get_user(self, uid: str, app: object) -> SimpleNamespace:
        if self.fail:
            raise RuntimeError("secret provider detail")
        if uid == "missing":
            raise NotFound
        return self.user

    def set_custom_user_claims(self, uid: str, claims: object, app: object) -> None:
        self.calls.append(("claims", uid, claims))

    def revoke_refresh_tokens(self, uid: str, app: object) -> None:
        self.calls.append(("revoke", uid))


def test_admin_adapter_preserves_other_claims():
    sdk = FakeSdk({"locale": "pt"})
    admin = FirebaseAdminAccountAdmin(object(), sdk)
    admin.grant_database_role("u")
    assert sdk.calls == [("claims", "u", {"locale": "pt", "role": "authenticated"})]
    sdk.user.custom_claims = {"locale": "pt", "role": "authenticated"}
    sdk.calls.clear()
    admin.grant_database_role("u")
    assert sdk.calls == []
    admin.revoke_database_role("u")
    assert sdk.calls == [("claims", "u", {"locale": "pt"}), ("revoke", "u")]
    state = admin.account_state("u")
    assert state is not None and state.tokens_valid_after is not None


def test_admin_adapter_never_overwrites_a_foreign_role_and_fails_closed():
    sdk = FakeSdk({"role": "service_role"})
    admin = FirebaseAdminAccountAdmin(object(), sdk)
    with pytest.raises(IdentityDependencyUnavailable):
        admin.grant_database_role("u")
    assert sdk.calls == []
    assert admin.account_state("missing") is None
    sdk.fail = True
    with pytest.raises(IdentityDependencyUnavailable) as failure:
        admin.account_state("u")
    assert "secret" not in str(failure.value)


def test_admin_is_unavailable_without_flag_or_valid_credential(tmp_path):
    base = replace(settings(), firebase_project_id=PROJECT)
    broken = tmp_path / "broken.json"
    broken.write_text(json.dumps({"type": "service_account"}))
    for candidate in (
        base,
        replace(base, firebase_admin_enabled=True),
        replace(base, firebase_admin_enabled=True,
                firebase_admin_credentials_file=str(tmp_path / "absent.json")),
        replace(base, firebase_admin_enabled=True, firebase_admin_credentials_file=str(broken)),
    ):
        assert isinstance(_firebase_account_admin(candidate), UnavailableFirebaseAccountAdmin)


def test_admin_rejects_a_credential_from_another_project(tmp_path):
    pem = FIREBASE_KEY.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption()).decode()
    path = tmp_path / "synthetic.json"
    path.write_text(json.dumps({
        "type": "service_account", "project_id": "some-other-project", "private_key": pem,
        "client_email": "synthetic@example.invalid",
        "token_uri": "https://oauth2.googleapis.com/token"}))
    with pytest.raises(ValueError, match="another project"):
        FirebaseAdminAccountAdmin.from_credentials_file(str(path), PROJECT)


class Default:
    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        return AuthenticatedPrincipal(subject="supabase")


def routed(session: str = "active", identity: object = "canonical-id"):
    validator = FirebaseIdTokenValidator(
        PROJECT, fetcher=lambda: {"firebase-key": _public_pem(FIREBASE_KEY)})
    return IssuerRoutingAuthProvider(
        Default(), FIREBASE_ISSUER,
        FirebaseTenantAuthProvider(validator, lambda _: session, lambda _: identity))


def test_operational_routes_use_the_canonical_identity_for_firebase():
    assert routed().authenticate(active_token()).subject == "canonical-id"
    assert routed().authenticate(supabase_token()).subject == "supabase"


@pytest.mark.parametrize("provider,token", [
    (routed(identity=None), active_token()),
    (routed(session="provision_required"), active_token()),
    (routed(), firebase_token()),
    (routed(), active_token(exp=int((NOW - timedelta(hours=1)).timestamp()))),
    (routed(), "not-a-token"),
])
def test_operational_routes_deny_unresolved_or_invalid_firebase(provider, token):
    with pytest.raises(AuthenticationError):
        provider.authenticate(token)
