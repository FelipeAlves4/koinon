"""Public signup gateway: two database functions, as a least-privilege login."""
from __future__ import annotations

from typing import Any
from uuid import UUID

import psycopg
from psycopg.types.json import Jsonb

_PRIVILEGE_CHECK = """
select not r.rolsuper and not r.rolbypassrls
  and pg_catalog.pg_has_role(current_user, 'koinon_forms_gateway', 'MEMBER')
  and not exists (
    select 1 from pg_catalog.pg_roles p
    where p.rolname in ('service_role', 'postgres', 'supabase_admin', 'authenticated')
      and pg_catalog.pg_has_role(current_user, p.oid, 'MEMBER'))
from pg_catalog.pg_roles r where r.rolname = current_user
"""


class SignupUnavailable(RuntimeError):
    """The gateway database is unreachable or misconfigured."""


class PostgresSignupGateway:
    def __init__(self, dsn: str, connect_timeout_seconds: int = 5,
                 statement_timeout_ms: int = 5000) -> None:
        if not dsn:
            raise ValueError("forms gateway DSN is required")
        self._dsn = dsn
        self._connect_timeout = connect_timeout_seconds
        self._statement_timeout = statement_timeout_ms

    def _call(self, query: str, arguments: list[object]) -> Any:
        try:
            with psycopg.connect(
                self._dsn, connect_timeout=self._connect_timeout,
                options=f"-c statement_timeout={self._statement_timeout}",
                application_name="koinon-forms-gateway",
            ) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(_PRIVILEGE_CHECK)
                    privilege = cursor.fetchone()
                    if privilege is None or privilege[0] is not True:
                        raise SignupUnavailable("forms login is not least-privilege")
                    cursor.execute(query, arguments)
                    row = cursor.fetchone()
                connection.commit()
        except psycopg.Error as error:
            # No driver detail: it can quote the submitted values.
            raise SignupUnavailable("forms gateway is unavailable") from error
        return row[0] if row else None

    def public_link(self, slug: str) -> dict[str, Any] | None:
        result = self._call("select koinon_forms.get_public_link(%s)", [slug])
        return result if isinstance(result, dict) else None

    def submit(self, slug: str, version: int, key: UUID, mode: str,
               data: dict[str, Any], client_hash: str | None) -> str:
        return str(self._call("select koinon_forms.submit(%s, %s, %s, %s, %s, %s)",
                              [slug, version, key, mode, Jsonb(data), client_hash]))
