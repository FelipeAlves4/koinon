from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

BrokerResult = Mapping[str, object]


@dataclass(frozen=True, slots=True)
class FirebaseProof:
    """A Firebase account whose ID token was verified cryptographically."""

    issuer: str
    subject: str
    auth_time: datetime


@dataclass(frozen=True, slots=True)
class SupabaseProof:
    """A Supabase session verified from its JWT; only digests leave the backend."""

    identity_id: UUID
    session_sha256: bytes
    auth_time: datetime


@dataclass(frozen=True, slots=True)
class FirebaseAccountState:
    disabled: bool
    tokens_valid_after: datetime | None


class IdentityRegistry(Protocol):
    """Least-privilege broker functions on the private identity registry."""

    def provision_firebase(self, proof: FirebaseProof, request_id: UUID) -> BrokerResult: ...

    def start_firebase_link(
        self, supabase: SupabaseProof, firebase: FirebaseProof, nonce_sha256: bytes,
        request_id: UUID,
    ) -> BrokerResult: ...

    def confirm_firebase_link(
        self, challenge_id: UUID, nonce_sha256: bytes, supabase: SupabaseProof,
        firebase: FirebaseProof, request_id: UUID,
    ) -> BrokerResult: ...

    def unlink_firebase(self, supabase: SupabaseProof, request_id: UUID) -> BrokerResult: ...

    def revoke_firebase(
        self, issuer: str, subject: str, reason: str, request_id: UUID
    ) -> BrokerResult: ...

    def revoke_firebase_sessions(
        self, issuer: str, subject: str, reason: str, request_id: UUID
    ) -> BrokerResult: ...

    def deactivate_identity(
        self, identity_id: UUID, reason: str, request_id: UUID
    ) -> BrokerResult: ...


class FirebaseAccountAdmin(Protocol):
    """Firebase Admin operations. The backend alone controls custom claims."""

    def account_state(self, subject: str) -> FirebaseAccountState | None: ...

    def grant_database_role(self, subject: str) -> None: ...

    def revoke_database_role(self, subject: str) -> None: ...

    def revoke_sessions(self, subject: str) -> None: ...
