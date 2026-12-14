"""Official Cloud API adapter, mock provider, credential cipher and database gateway."""
from __future__ import annotations

import base64
import json
import os
import re
from collections.abc import Callable
from datetime import datetime
from http.client import HTTPException, HTTPSConnection
from typing import Any
from uuid import uuid4

import psycopg
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.application.whatsapp import NumberInfo, SendResult

# The only host this module can reach. Redirects are never followed.
GRAPH_HOST = "graph.facebook.com"
# Meta states the request was not processed, so repeating it cannot duplicate it.
_TRANSIENT = {4, 80007, 130429, 131016, 131056, 131057, 133004, 2494100}
# Token, permission, payment or account restriction: no message of the tenant will pass.
_BLOCKING = {10, 190, 200, 131005, 131031, 131042, 131045, 131048, 133010}
_NUMERIC = re.compile(r"[0-9]{5,32}")
_VERSION = re.compile(r"v[0-9]{1,3}[.][0-9]")


class CredentialCipher:
    """AES-256-GCM bound to the organization and number that own the token."""

    def __init__(self, key_base64: str) -> None:
        key = base64.b64decode(key_base64, validate=True)
        if len(key) != 32:
            raise ValueError("credential key must be 32 bytes in base64")
        self._aead = AESGCM(key)

    def encrypt(self, token: str, organization_id: str, phone_number_id: str) -> str:
        nonce = os.urandom(12)
        sealed = self._aead.encrypt(
            nonce, token.encode(), f"{organization_id}:{phone_number_id}".encode())
        return base64.b64encode(nonce + sealed).decode()

    def decrypt(self, value: str, organization_id: str, phone_number_id: str) -> str:
        try:
            raw = base64.b64decode(value, validate=True)
            return self._aead.decrypt(
                raw[:12], raw[12:], f"{organization_id}:{phone_number_id}".encode()).decode()
        except InvalidTag as error:
            raise ValueError("credential cannot be read") from error


class MockWhatsAppProvider:
    """Tests and demonstrations: never opens a connection."""

    mocked = True

    def send(self, token: str, message: dict[str, Any]) -> SendResult:
        return SendResult("accepted", message_id=f"mock.{uuid4().hex}")

    def check(self, token: str, phone_number_id: str, waba_id: str) -> NumberInfo:
        return NumberInfo(ok=True, display_phone="Número de demonstração",
                          verified_name="Demonstração Koinon", quality="GREEN")


def message_payload(message: dict[str, Any]) -> dict[str, Any]:
    body: dict[str, Any] = {"messaging_product": "whatsapp", "recipient_type": "individual",
                            "to": message["to"], "type": "template"}
    if message["kind"] == "livre":
        body["type"] = "text"
        body["text"] = {"preview_url": False, "body": message["text"]}
        return body
    template = message["template"]
    body["template"] = {"name": template["name"], "language": {"code": template["language"]}}
    if template["parameters"]:
        body["template"]["components"] = [{"type": "body", "parameters": [
            {"type": "text", "text": value} for value in template["parameters"]]}]
    return body


def classify_response(status: int, raw: bytes) -> SendResult:
    try:
        body = json.loads(raw)
    except ValueError:
        body = None
    if not isinstance(body, dict):
        body = {}
    if status == 200:
        messages = body.get("messages")
        first = messages[0] if isinstance(messages, list) and messages else None
        message_id = first.get("id") if isinstance(first, dict) else None
        if isinstance(message_id, str) and message_id:
            return SendResult("accepted", message_id=message_id)
        return SendResult("uncertain", error_code="invalid_response")
    error = body.get("error")
    code = error.get("code") if isinstance(error, dict) else None
    label = str(code) if isinstance(code, int) else f"http_{status}"
    if code in _TRANSIENT or status == 429:
        return SendResult("retry", error_code=label)
    if code in _BLOCKING or status == 401:
        return SendResult("retry", error_code=label, blocks_connection=True)
    if status >= 500 or code in {1, 2, 131000}:
        return SendResult("uncertain", error_code=label)
    return SendResult("failed", error_code=label)


class CloudWhatsAppProvider:
    mocked = False

    def __init__(self, api_version: str, timeout_seconds: float = 10.0,
                 connection: Callable[..., HTTPSConnection] = HTTPSConnection) -> None:
        if not _VERSION.fullmatch(api_version):
            raise ValueError("invalid Graph API version")
        self._version = api_version
        self._timeout = timeout_seconds
        self._connection = connection

    def send(self, token: str, message: dict[str, Any]) -> SendResult:
        number = message["phoneNumberId"]
        if not _NUMERIC.fullmatch(number):
            return SendResult("failed", error_code="invalid_number_id")
        connection = self._connection(GRAPH_HOST, timeout=self._timeout)
        try:
            try:
                connection.connect()
            except (OSError, HTTPException):
                # Nothing left this process, so a retry is safe.
                return SendResult("retry", error_code="connect_failed")
            try:
                connection.request(
                    "POST", f"/{self._version}/{number}/messages",
                    body=json.dumps(message_payload(message)).encode(),
                    headers={"Authorization": f"Bearer {token}",
                             "Content-Type": "application/json"})
                response = connection.getresponse()
                raw = response.read(65536)
            except (OSError, HTTPException):
                return SendResult("uncertain", error_code="no_response")
            return classify_response(response.status, raw)
        finally:
            connection.close()

    def check(self, token: str, phone_number_id: str, waba_id: str) -> NumberInfo:
        """The number must belong to the declared business account."""
        if not _NUMERIC.fullmatch(phone_number_id) or not _NUMERIC.fullmatch(waba_id):
            return NumberInfo(ok=False, error_code="invalid_number_id")
        connection = self._connection(GRAPH_HOST, timeout=self._timeout)
        try:
            connection.request(
                "GET", f"/{self._version}/{waba_id}/phone_numbers"
                "?fields=id,display_phone_number,verified_name,quality_rating&limit=100",
                headers={"Authorization": f"Bearer {token}"})
            response = connection.getresponse()
            body = json.loads(response.read(262144))
            if response.status != 200:
                code = body.get("error", {}).get("code")
                return NumberInfo(ok=False, error_code=str(code or f"http_{response.status}"))
            for item in body.get("data", []):
                if item.get("id") == phone_number_id:
                    return NumberInfo(
                        ok=True, display_phone=item.get("display_phone_number"),
                        verified_name=item.get("verified_name"),
                        quality=item.get("quality_rating"))
            return NumberInfo(ok=False, error_code="number_not_in_account")
        except (OSError, HTTPException, ValueError, AttributeError):
            return NumberInfo(ok=False, error_code="provider_unavailable")
        finally:
            connection.close()


_PRIVILEGE_CHECK = """
select not r.rolsuper and not r.rolbypassrls
  and pg_catalog.pg_has_role(current_user, 'koinon_whatsapp_gateway', 'MEMBER')
  and not exists (
    select 1 from pg_catalog.pg_roles p
    where p.rolname in ('service_role', 'postgres', 'supabase_admin', 'authenticated',
                        'koinon_whatsapp_operator')
      and pg_catalog.pg_has_role(current_user, p.oid, 'MEMBER'))
from pg_catalog.pg_roles r where r.rolname = current_user
"""


class WhatsAppUnavailable(RuntimeError):
    """The gateway database is unreachable or misconfigured."""

    # SQLSTATE only: the driver message can quote phone numbers or ciphertexts.
    sqlstate: str | None = None


class PostgresWhatsAppStore:
    def __init__(self, dsn: str, connect_timeout_seconds: int = 5,
                 statement_timeout_ms: int = 5000) -> None:
        if not dsn:
            raise ValueError("whatsapp gateway DSN is required")
        self._dsn = dsn
        self._connect_timeout = connect_timeout_seconds
        self._statement_timeout = statement_timeout_ms

    def _call(self, query: str, arguments: list[object]) -> Any:
        try:
            with psycopg.connect(
                self._dsn, connect_timeout=self._connect_timeout,
                options=f"-c statement_timeout={self._statement_timeout}",
                application_name="koinon-whatsapp-gateway",
            ) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(_PRIVILEGE_CHECK)
                    privilege = cursor.fetchone()
                    if privilege is None or privilege[0] is not True:
                        raise WhatsAppUnavailable("whatsapp login is not least-privilege")
                    cursor.execute(query, arguments)
                    row = cursor.fetchone()
                connection.commit()
        except psycopg.Error as error:
            # No driver detail: it can quote phone numbers or ciphertexts.
            unavailable = WhatsAppUnavailable("whatsapp gateway is unavailable")
            unavailable.sqlstate = error.sqlstate
            raise unavailable from error
        return row[0] if row else None

    def claim_check(self, mock: bool) -> dict[str, Any] | None:
        result = self._call("select koinon_whatsapp.claim_check(%s)", [mock])
        return result if isinstance(result, dict) else None

    def record_check(self, organization_id: str, mock: bool, info: NumberInfo) -> None:
        self._call("select koinon_whatsapp.record_check(%s::uuid, %s, %s, %s, %s, %s, %s)",
                   [organization_id, info.ok, mock, info.display_phone, info.verified_name,
                    info.quality, info.error_code])

    def claim_send(self, mock: bool) -> dict[str, Any] | None:
        result = self._call("select koinon_whatsapp.claim_send(%s)", [mock])
        return result if isinstance(result, dict) else None

    def claim_evolution_campaign(self) -> dict[str, Any] | None:
        result = self._call("select koinon_whatsapp.evolution_campaign_claim_serialized()", [])
        return result if isinstance(result, dict) else None

    def release_evolution_campaign(self, outbox_id: str, error: str) -> None:
        self._call("select koinon_whatsapp.evolution_campaign_release(%s::uuid, %s)",
                   [outbox_id, error])

    def record_send(self, message_id: str, result: SendResult) -> None:
        self._call("select koinon_whatsapp.record_send(%s::uuid, %s, %s, %s)",
                   [message_id, result.outcome, result.message_id, result.error_code])

    def ingest_status(self, phone_number_id: str, message_id: str, status: str,
                      error_code: str | None, occurred_at: datetime) -> bool:
        return bool(self._call("select koinon_whatsapp.ingest_status(%s, %s, %s, %s, %s)",
                               [phone_number_id, message_id, status, error_code, occurred_at]))

    def ingest_inbound(self, phone_number_id: str, message_id: str, sender: str,
                       text: str | None, occurred_at: datetime) -> bool:
        return bool(self._call("select koinon_whatsapp.ingest_inbound(%s, %s, %s, %s, %s)",
                               [phone_number_id, message_id, sender, text, occurred_at]))
