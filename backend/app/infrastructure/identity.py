from __future__ import annotations

from collections.abc import Sequence
from uuid import UUID

import psycopg
from psycopg import sql

from app.application.identity import IdentityDependencyUnavailable
from app.domain.identity import (
    BrokerResult,
    FirebaseAccountState,
    FirebaseProof,
    SupabaseProof,
)

_BROKER_FUNCTIONS = frozenset({
    "provision_firebase_identity", "start_firebase_link", "confirm_firebase_link",
    "unlink_firebase_identity", "revoke_firebase_identity", "deactivate_identity",
    "revoke_firebase_sessions",
})

# The login role must be a plain member of koinon_identity_broker: never a
# superuser, never BYPASSRLS, never a member of service_role or postgres.
_PRIVILEGE_CHECK = """
select not r.rolsuper and not r.rolbypassrls
  and pg_catalog.pg_has_role(current_user, 'koinon_identity_broker', 'MEMBER')
  and not exists (
    select 1 from pg_catalog.pg_roles p
    where p.rolname in ('service_role', 'postgres', 'supabase_admin')
      and pg_catalog.pg_has_role(current_user, p.oid, 'MEMBER'))
from pg_catalog.pg_roles r where r.rolname = current_user
"""


class IdentityRegistryMisconfigured(IdentityDependencyUnavailable):
    pass


class PostgresIdentityRegistry:
    """Calls only the broker functions, as a least-privilege database login."""

    def __init__(self, dsn: str, connect_timeout_seconds: int = 5,
                 statement_timeout_ms: int = 5000) -> None:
        if not dsn:
            raise ValueError("identity broker DSN is required")
        self._dsn = dsn
        self._connect_timeout = connect_timeout_seconds
        self._statement_timeout = statement_timeout_ms

    def _call(self, function: str, arguments: Sequence[object]) -> BrokerResult:
        if function not in _BROKER_FUNCTIONS:
            raise ValueError("unsupported broker function")
        query = sql.SQL("select {}.{}({})").format(
            sql.Identifier("koinon_identity_broker"), sql.Identifier(function),
            sql.SQL(", ").join(sql.Placeholder() for _ in arguments))
        try:
            with psycopg.connect(
                self._dsn, connect_timeout=self._connect_timeout,
                options=f"-c statement_timeout={self._statement_timeout}",
                application_name="koinon-identity-broker",
            ) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(_PRIVILEGE_CHECK)
                    privilege = cursor.fetchone()
                    if privilege is None or privilege[0] is not True:
                        raise IdentityRegistryMisconfigured(
                            "identity broker login is not least-privilege")
                    cursor.execute(query, list(arguments))
                    row = cursor.fetchone()
                connection.commit()
        except psycopg.Error as error:
            raise IdentityDependencyUnavailable("identity registry is unavailable") from error
        if row is None or not isinstance(row[0], dict):
            raise IdentityDependencyUnavailable("identity registry returned no result")
        result: BrokerResult = row[0]
        return result

    def provision_firebase(self, proof: FirebaseProof, request_id: UUID) -> BrokerResult:
        return self._call("provision_firebase_identity",
                          (proof.issuer, proof.subject, proof.auth_time, request_id))

    def start_firebase_link(
        self, supabase: SupabaseProof, firebase: FirebaseProof, nonce_sha256: bytes,
        request_id: UUID,
    ) -> BrokerResult:
        return self._call("start_firebase_link", (
            supabase.identity_id, supabase.session_sha256, supabase.auth_time,
            firebase.issuer, firebase.subject, firebase.auth_time, nonce_sha256, request_id))

    def confirm_firebase_link(
        self, challenge_id: UUID, nonce_sha256: bytes, supabase: SupabaseProof,
        firebase: FirebaseProof, request_id: UUID,
    ) -> BrokerResult:
        return self._call("confirm_firebase_link", (
            challenge_id, nonce_sha256, supabase.identity_id, supabase.session_sha256,
            supabase.auth_time, firebase.issuer, firebase.subject, firebase.auth_time,
            request_id))

    def unlink_firebase(self, supabase: SupabaseProof, request_id: UUID) -> BrokerResult:
        return self._call("unlink_firebase_identity",
                          (supabase.identity_id, supabase.auth_time, request_id))

    def revoke_firebase(
        self, issuer: str, subject: str, reason: str, request_id: UUID
    ) -> BrokerResult:
        return self._call("revoke_firebase_identity", (issuer, subject, reason, request_id))

    def revoke_firebase_sessions(
        self, issuer: str, subject: str, reason: str, request_id: UUID
    ) -> BrokerResult:
        return self._call("revoke_firebase_sessions", (issuer, subject, reason, request_id))

    def deactivate_identity(
        self, identity_id: UUID, reason: str, request_id: UUID
    ) -> BrokerResult:
        return self._call("deactivate_identity", (identity_id, reason, request_id))


class UnavailableFirebaseAccountAdmin:
    """Fail-closed default when the Admin SDK is not explicitly configured.

    Without account state and revocation checks no Firebase token is accepted,
    and without the Admin API no custom claim can be issued.
    """

    def account_state(self, subject: str) -> FirebaseAccountState | None:
        raise IdentityDependencyUnavailable("Firebase Admin is not configured")

    def grant_database_role(self, subject: str) -> None:
        raise IdentityDependencyUnavailable("Firebase Admin is not configured")

    def revoke_database_role(self, subject: str) -> None:
        raise IdentityDependencyUnavailable("Firebase Admin is not configured")

    def revoke_sessions(self, subject: str) -> None:
        raise IdentityDependencyUnavailable("Firebase Admin is not configured")
