"""AUTH-01B.2 identity provisioning and verified Firebase linking.

Identity comes only from cryptographically verified tokens. Client-supplied UUIDs,
e-mail addresses and claims are never used to choose or merge identities.
"""

from __future__ import annotations

import hashlib
import re
import secrets
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol
from uuid import UUID

from app.application.authorization import AuthenticationError
from app.domain.auth import AuthenticatedPrincipal, TokenValidator
from app.domain.identity import (
    BrokerResult,
    FirebaseAccountAdmin,
    FirebaseProof,
    IdentityRegistry,
    SupabaseProof,
)

MAX_AUTHENTICATION_AGE = timedelta(minutes=10)
CLOCK_SKEW = timedelta(minutes=1)
_CHALLENGE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{43}$")
_REASON_PATTERN = re.compile(r"^[a-z_]{1,48}$")
DEFAULT_SESSION_MAX_AGE = timedelta(hours=12)


class IdentityDependencyUnavailable(RuntimeError):
    """The registry or Firebase Admin is unreachable or misconfigured (fail closed)."""


class IdentityFlowError(RuntimeError):
    def __init__(self, code: str, http_status: int) -> None:
        super().__init__(code)
        self.code = code
        self.http_status = http_status


class FirebaseProvisioningValidator(Protocol):
    def validate_for_provisioning(self, token: str) -> AuthenticatedPrincipal: ...


@dataclass(frozen=True, slots=True)
class LinkChallenge:
    challenge_id: UUID
    challenge: str
    expires_at: str


_STATUS_ERRORS: Mapping[str, tuple[str, int]] = {
    "invalid_request": ("invalid_request", 400),
    "stale_authentication": ("reauthentication_required", 401),
    "inactive": ("identity_inactive", 403),
    "conflict": ("identity_conflict", 409),
    "invalid_challenge": ("invalid_challenge", 409),
    "rate_limited": ("rate_limited", 429),
    "not_linked": ("not_linked", 404),
    "not_found": ("not_found", 404),
}


def _raise_for(result: BrokerResult, accepted: frozenset[str]) -> str:
    status = result.get("status")
    if isinstance(status, str) and status in accepted:
        return status
    code, http_status = _STATUS_ERRORS.get(str(status), ("internal_error", 500))
    raise IdentityFlowError(code, http_status)


def _epoch(value: object) -> datetime:
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise AuthenticationError("invalid authentication time")
    return datetime.fromtimestamp(value, UTC)


def challenge_digest(challenge: str) -> bytes:
    return hashlib.sha256(challenge.encode("ascii")).digest()


class IdentityService:
    def __init__(
        self,
        registry: IdentityRegistry,
        account_admin: FirebaseAccountAdmin,
        firebase_validator: FirebaseProvisioningValidator,
        supabase_validator: TokenValidator,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
        session_max_age: timedelta = DEFAULT_SESSION_MAX_AGE,
    ) -> None:
        self._registry = registry
        self._account_admin = account_admin
        self._firebase = firebase_validator
        self._supabase = supabase_validator
        self._clock = clock
        self._session_max_age = session_max_age

    # -- proofs -----------------------------------------------------------------

    def _require_recent(self, auth_time: datetime) -> None:
        now = self._clock()
        if auth_time > now + CLOCK_SKEW or now - auth_time > MAX_AUTHENTICATION_AGE:
            raise IdentityFlowError("reauthentication_required", 401)

    def _verified_account(
        self, token: str, max_age: timedelta
    ) -> tuple[FirebaseProof, Mapping[str, object]]:
        try:
            principal = self._firebase.validate_for_provisioning(token)
            auth_time = _epoch(principal.claims.get("auth_time"))
        except AuthenticationError as error:
            raise IdentityFlowError("unauthenticated", 401) from error
        issuer = principal.claims.get("iss")
        if not isinstance(issuer, str):
            raise IdentityFlowError("unauthenticated", 401)
        now = self._clock()
        if auth_time > now + CLOCK_SKEW or now - auth_time > max_age:
            raise IdentityFlowError("reauthentication_required", 401)
        state = self._account_admin.account_state(principal.subject)
        if state is None or state.disabled:
            raise IdentityFlowError("identity_inactive", 403)
        # Equivalent of Admin SDK checkRevoked: sessions started before the last
        # revocation are rejected even if the ID token has not expired.
        if state.tokens_valid_after is not None and auth_time < state.tokens_valid_after:
            raise IdentityFlowError("session_revoked", 401)
        # Password accounts must prove e-mail ownership before getting any access.
        # E-mail is still never used to find or link an identity.
        firebase_claims = principal.claims.get("firebase")
        if (isinstance(firebase_claims, dict)
                and firebase_claims.get("sign_in_provider") == "password"
                and principal.claims.get("email_verified") is not True):
            raise IdentityFlowError("email_not_verified", 403)
        proof = FirebaseProof(issuer=issuer, subject=principal.subject, auth_time=auth_time)
        return proof, principal.claims

    def firebase_proof(self, token: str) -> FirebaseProof:
        return self._verified_account(token, MAX_AUTHENTICATION_AGE)[0]

    def verify_session(self, token: str) -> str:
        """Server-side session check: signature, account state, revocation and age."""
        _, claims = self._verified_account(token, self._session_max_age)
        return "active" if claims.get("role") == "authenticated" else "provision_required"

    def revoke_sessions(self, token: str, request_id: UUID) -> str:
        """Global logout of the presenting account."""
        proof, _ = self._verified_account(token, self._session_max_age)
        self.revoke_account_sessions(
            proof.issuer, proof.subject, "user_global_logout", request_id)
        return "revoked"

    def revoke_account_sessions(
        self, issuer: str, subject: str, reason: str, request_id: UUID
    ) -> str:
        if not _REASON_PATTERN.fullmatch(reason):
            raise IdentityFlowError("invalid_request", 400)
        # Registry first: it cuts direct Data API access even if Firebase fails.
        _raise_for(self._registry.revoke_firebase_sessions(issuer, subject, reason, request_id),
                   frozenset({"sessions_revoked"}))
        self._account_admin.revoke_sessions(subject)
        return "revoked"

    def supabase_proof(self, token: str) -> SupabaseProof:
        try:
            principal = self._supabase.validate(token)
        except AuthenticationError as error:
            raise IdentityFlowError("unauthenticated", 401) from error
        claims = principal.claims
        if claims.get("role") != "authenticated" or claims.get("is_anonymous") is True:
            raise IdentityFlowError("unauthenticated", 401)
        try:
            identity_id = UUID(principal.subject)
            session_id = UUID(str(claims.get("session_id")))
        except ValueError as error:
            raise IdentityFlowError("unauthenticated", 401) from error
        # amr carries the time of the actual sign-in, which survives token refresh.
        amr = claims.get("amr")
        timestamps = [
            entry.get("timestamp") for entry in amr if isinstance(entry, dict)
        ] if isinstance(amr, list) else []
        valid = [value for value in timestamps
                 if isinstance(value, int) and not isinstance(value, bool) and value > 0]
        if not valid:
            raise IdentityFlowError("reauthentication_required", 401)
        auth_time = _epoch(max(valid))
        self._require_recent(auth_time)
        digest = hashlib.sha256(b"koinon.supabase.session:" + session_id.bytes).digest()
        return SupabaseProof(identity_id=identity_id, session_sha256=digest, auth_time=auth_time)

    # -- flows ------------------------------------------------------------------

    def provision_firebase(self, proof: FirebaseProof, request_id: UUID) -> str:
        """``proof`` comes from ``firebase_proof``, so the account is checked once."""
        status = _raise_for(self._registry.provision_firebase(proof, request_id),
                            frozenset({"provisioned", "existing"}))
        # The claim is set only after the registry committed an active link.
        # Retrying is safe: provisioning is idempotent and the claim is fixed.
        self._account_admin.grant_database_role(proof.subject)
        return status

    def start_link(
        self, supabase_token: str, firebase_token: str, request_id: UUID
    ) -> LinkChallenge:
        supabase = self.supabase_proof(supabase_token)
        firebase = self.firebase_proof(firebase_token)
        challenge = secrets.token_urlsafe(32)
        result = self._registry.start_firebase_link(
            supabase, firebase, challenge_digest(challenge), request_id)
        _raise_for(result, frozenset({"pending"}))
        try:
            challenge_id = UUID(str(result.get("challenge_id")))
        except ValueError as error:
            raise IdentityDependencyUnavailable("invalid challenge id") from error
        return LinkChallenge(challenge_id=challenge_id, challenge=challenge,
                             expires_at=str(result.get("expires_at")))

    def confirm_link(
        self, supabase_token: str, firebase_token: str, challenge_id: UUID,
        challenge: str, request_id: UUID,
    ) -> str:
        if not _CHALLENGE_PATTERN.fullmatch(challenge):
            raise IdentityFlowError("invalid_challenge", 409)
        supabase = self.supabase_proof(supabase_token)
        firebase = self.firebase_proof(firebase_token)
        status = _raise_for(
            self._registry.confirm_firebase_link(
                challenge_id, challenge_digest(challenge), supabase, firebase, request_id),
            frozenset({"linked"}))
        self._account_admin.grant_database_role(firebase.subject)
        return status

    def unlink_firebase(self, supabase_token: str, request_id: UUID) -> str:
        supabase = self.supabase_proof(supabase_token)
        result = self._registry.unlink_firebase(supabase, request_id)
        status = _raise_for(result, frozenset({"unlinked"}))
        subject = result.get("subject")
        if not isinstance(subject, str):
            raise IdentityDependencyUnavailable("invalid unlink result")
        # The registry is authoritative: the link no longer resolves even if this
        # Firebase call fails; the caller may retry through operator revocation.
        self._account_admin.revoke_database_role(subject)
        return status

    def revoke_firebase(self, issuer: str, subject: str, reason: str, request_id: UUID) -> str:
        if not _REASON_PATTERN.fullmatch(reason):
            raise IdentityFlowError("invalid_request", 400)
        result = self._registry.revoke_firebase(issuer, subject, reason, request_id)
        status = _raise_for(result, frozenset({"revoked", "already_revoked"}))
        self._account_admin.revoke_database_role(subject)
        return status

    def deactivate_identity(self, identity_id: UUID, reason: str, request_id: UUID) -> str:
        if not _REASON_PATTERN.fullmatch(reason):
            raise IdentityFlowError("invalid_request", 400)
        result = self._registry.deactivate_identity(identity_id, reason, request_id)
        status = _raise_for(result, frozenset({"deactivated", "already_deactivated"}))
        accounts = result.get("firebase_accounts")
        if not isinstance(accounts, list):
            raise IdentityDependencyUnavailable("invalid deactivation result")
        for account in accounts:
            subject = account.get("subject") if isinstance(account, dict) else None
            if not isinstance(subject, str):
                raise IdentityDependencyUnavailable("invalid deactivation result")
            self._account_admin.revoke_database_role(subject)
        return status
