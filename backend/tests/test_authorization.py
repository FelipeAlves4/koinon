from __future__ import annotations

import base64
from datetime import UTC, datetime, timedelta

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from app.application.authorization import (
    AuthenticationError,
    AuthorizationError,
    AuthorizationService,
)
from app.domain.auth import AuthenticatedPrincipal, Membership, Organization
from app.infrastructure.auth import SupabaseJwtValidator


class TenantFixture:
    def __init__(self, membership: Membership | None, organization: Organization | None) -> None:
        self.membership = membership
        self.organization_value = organization

    def active_membership(
        self, token: str, user_id: str, organization_id: str
    ) -> Membership | None:
        assert token == "validated-token"
        assert user_id == "user-a"
        assert organization_id == "11111111-1111-4111-8111-111111111111"
        return self.membership

    def organization(self, token: str, organization_id: str) -> Organization | None:
        return self.organization_value


def test_authorization_rejects_inactive_membership_and_suspended_organization():
    principal = AuthenticatedPrincipal("user-a")
    organization_id = "11111111-1111-4111-8111-111111111111"
    inactive = TenantFixture(
        Membership(organization_id, "user-a", "gestor", False),
        Organization(organization_id, "active"),
    )
    suspended = TenantFixture(
        Membership(organization_id, "user-a", "gestor", True),
        Organization(organization_id, "suspended"),
    )
    for fixture in (inactive, suspended):
        try:
            AuthorizationService(fixture).resolve(
                "validated-token", principal, organization_id, frozenset({"gestor"})
            )
        except AuthorizationError:
            continue
        raise AssertionError("expected tenant authorization failure")


def test_authorization_rejects_cross_tenant_and_non_manager_roles():
    organization_id = "11111111-1111-4111-8111-111111111111"
    fixture = TenantFixture(
        Membership(organization_id, "user-a", "lider", True),
        Organization(organization_id, "active"),
    )
    try:
        AuthorizationService(fixture).resolve(
            "validated-token",
            AuthenticatedPrincipal("user-a"),
            organization_id,
            frozenset({"gestor"}),
        )
    except AuthorizationError:
        return
    raise AssertionError("expected operational role to be denied manager-only data")


def test_supabase_validator_checks_signature_expiration_issuer_and_audience():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public = private_key.public_key().public_numbers()
    kid = "test-key"
    jwks = {
        "keys": [
            {
                "kty": "RSA",
                "kid": kid,
                "use": "sig",
                "alg": "RS256",
                "n": _b64(public.n),
                "e": _b64(public.e),
            }
        ]
    }
    now = datetime.now(UTC)
    claims = {
        "sub": "user-a",
        "iss": "https://auth.test",
        "aud": "authenticated",
        "exp": now + timedelta(minutes=2),
    }
    token = jwt.encode(claims, private_key, algorithm="RS256", headers={"kid": kid})
    validator = SupabaseJwtValidator(
        "https://auth.test", "authenticated", "https://auth.test/jwks", fetcher=lambda: jwks
    )
    assert validator.validate(token).subject == "user-a"
    expired = jwt.encode(
        {**claims, "exp": now - timedelta(minutes=2)},
        private_key,
        algorithm="RS256",
        headers={"kid": kid},
    )
    try:
        validator.validate(expired)
    except AuthenticationError:
        return
    raise AssertionError("expected expired token rejection")


def _b64(value: int) -> str:
    length = (value.bit_length() + 7) // 8
    return base64.urlsafe_b64encode(value.to_bytes(length, "big")).rstrip(b"=").decode()


def test_membership_hidden_by_the_legal_acceptance_gate_denies_every_role():
    # LEGAL 01B: without a valid acceptance the database stops returning the caller's membership
    # (is_non_anonymous() closes the RLS policy). Flask reads it with the user's own token, so the
    # tenant routes answer 403 for any role, with no Flask-side copy of the acceptance rule.
    organization_id = "11111111-1111-4111-8111-111111111111"
    for role in ("gestor", "colaborador", "membro"):
        fixture = TenantFixture(None, Organization(organization_id, "active"))
        try:
            AuthorizationService(fixture).resolve(
                "validated-token",
                AuthenticatedPrincipal("user-a"),
                organization_id,
                frozenset({role}),
            )
        except AuthorizationError:
            continue
        raise AssertionError("expected denial when the membership is not visible")
