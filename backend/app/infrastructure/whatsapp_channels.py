"""Postgres gateway for provider-neutral channels. Same least-privilege login as the Cloud
gateway; every call goes through a koinon_whatsapp function, never a table."""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from app.application.whatsapp_channels import (
    Channel,
    ChannelAccessDenied,
    ChannelConflict,
    MessageRecord,
    SendRefused,
)
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
)
from app.infrastructure.whatsapp import PostgresWhatsAppStore, WhatsAppUnavailable


def _channel(row: dict[str, Any]) -> Channel:
    return Channel(row["id"], row["organizationId"], row["provider"], row["externalInstanceId"],
                   ConnectionState(row["state"]), bool(row["simulated"]),
                   row.get("lastChangeAt"), row.get("lastFailureCode"),
                   row.get("phoneNumber"), bool(row.get("sendingPaused", False)))


class PostgresChannelStore(PostgresWhatsAppStore):
    def _call(self, query: str, arguments: list[object]) -> Any:
        try:
            return super()._call(query, arguments)
        except WhatsAppUnavailable as error:
            # Domain meaning only; the driver text is never propagated.
            if error.sqlstate == "23505":
                raise ChannelConflict() from None
            if error.sqlstate == "42501":
                raise ChannelAccessDenied() from None
            raise

    def register(self, organization_id: str, provider: str, external_id: str) -> str:
        return str(self._call(
            "select koinon_whatsapp.channel_register(%s::uuid, %s, %s)",
            [organization_id, provider, external_id]))

    def evolution_pilot_authorized(self, organization_id: str) -> bool:
        """Read only the audited pilot decision; DB errors and missing grants fail closed."""
        try:
            return super()._call(
                "select koinon_private.evolution_campaign_pilot_enabled(%s::uuid)",
                [organization_id]) is True
        except WhatsAppUnavailable:
            return False

    def get(self, channel_id: str, organization_id: str) -> Channel | None:
        row: Any = self._call("select koinon_whatsapp.channel_get(%s::uuid, %s::uuid)",
                              [channel_id, organization_id])
        return _channel(row) if isinstance(row, dict) else None

    def list_channels(self, organization_id: str) -> list[Channel]:
        rows: Any = self._call("select koinon_whatsapp.channel_list(%s::uuid)", [organization_id])
        return [_channel(row) for row in rows] if isinstance(rows, list) else []

    def set_state(self, channel_id: str, organization_id: str, state: ConnectionState,
                  failure_code: str | None) -> None:
        self._call("select koinon_whatsapp.channel_set_state(%s::uuid, %s::uuid, %s, %s)",
                   [channel_id, organization_id, state.value, failure_code])

    def set_phone(self, channel_id: str, organization_id: str, phone_number: str | None) -> None:
        changed = self._call("select koinon_whatsapp.channel_set_phone(%s::uuid, %s::uuid, %s)",
                             [channel_id, organization_id, phone_number])
        if changed is not True:
            raise ChannelAccessDenied()

    def set_sending_paused(self, channel_id: str, organization_id: str, paused: bool) -> None:
        changed = self._call(
            "select koinon_whatsapp.channel_set_sending_paused(%s::uuid, %s::uuid, %s)",
            [channel_id, organization_id, paused])
        if changed is not True:
            raise ChannelAccessDenied()

    def message_begin(self, channel_id: str, organization_id: str, idempotency_key: str,
                      person_id: str | None, purpose: str | None = None,
                      body_length: int | None = None, fingerprint: str | None = None,
                      alternates: list[str] | None = None) -> MessageRecord:
        row: Any = self._call(
            "select koinon_whatsapp.channel_message_begin(%s::uuid, %s::uuid, %s, %s::uuid,"
            " %s, %s, %s, 1::smallint, %s::text[])",
            [channel_id, organization_id, idempotency_key, person_id, purpose, body_length,
             fingerprint, alternates or []])
        if isinstance(row, dict) and row.get("error") in {
                "sending_paused", "channel_not_connected", "campaign_paused",
                "campaign_cancelled", "pilot_unavailable", "recipient_not_authorized"}:
            raise SendRefused(row["error"])
        return MessageRecord(row["id"], MessageState(row["state"]), bool(row["created"]),
                             bool(row["conflict"]))

    def message_result(self, message_id: str, organization_id: str, state: MessageState,
                       external_message_id: str | None, failure_code: str | None) -> None:
        self._call(
            "select koinon_whatsapp.channel_message_result(%s::uuid, %s::uuid, %s, %s, %s)",
            [message_id, organization_id, state.value, external_message_id, failure_code])

    def message_ref(self, message_id: str, channel_id: str,
                    organization_id: str) -> dict[str, Any] | None:
        row: Any = self._call(
            "select koinon_whatsapp.channel_message_ref(%s::uuid, %s::uuid, %s::uuid)",
            [message_id, channel_id, organization_id])
        return row if isinstance(row, dict) else None

    def messages(self, channel_id: str, organization_id: str, limit: int,
                 before: tuple[str, str] | None) -> dict[str, Any] | None:
        stamp, row_id = before if before else (None, None)
        row: Any = self._call(
            "select koinon_whatsapp.channel_messages_list(%s::uuid, %s::uuid, %s,"
            " %s::timestamptz, %s::uuid)", [channel_id, organization_id, limit, stamp, row_id])
        return row if isinstance(row, dict) else None

    def activity(self, channel_id: str, organization_id: str, limit: int,
                 before: tuple[str, str] | None, kind: str | None) -> dict[str, Any] | None:
        stamp, row_id = before if before else (None, None)
        row: Any = self._call(
            "select koinon_whatsapp.channel_activity_list(%s::uuid, %s::uuid, %s,"
            " %s::timestamptz, %s::uuid, %s)",
            [channel_id, organization_id, limit, stamp, row_id, kind])
        return row if isinstance(row, dict) else None

    def summary(self, channel_id: str, organization_id: str) -> dict[str, Any] | None:
        row: Any = self._call("select koinon_whatsapp.channel_summary(%s::uuid, %s::uuid)",
                              [channel_id, organization_id])
        return row if isinstance(row, dict) else None

    def record_pairing_requested(self, channel_id: str, organization_id: str) -> None:
        self._call(
            "select koinon_whatsapp.channel_activity_record(%s::uuid, %s::uuid,"
            " 'pairing_requested', null)", [channel_id, organization_id])

    def ingest(self, event: NormalizedEvent) -> str:
        if event.provider == "cloud" and event.type is EventType.MESSAGE_INBOUND:
            # History plus the 24 h window and opt-out keywords, in one database call.
            return str(self._call(
                "select koinon_whatsapp.channel_cloud_inbound(%s, %s, %s, %s, %s)",
                [event.external_instance_id, event.external_message_id, event.sender_ref,
                 event.keyword, event.occurred_at]))
        return str(self._call(
            "select koinon_whatsapp.channel_ingest_event(%s, %s, %s, %s, %s, %s, %s, %s, %s)",
            [event.provider, event.external_instance_id, event.dedup_key, event.type.value,
             event.occurred_at,
             event.connection_state.value if event.connection_state else None,
             event.external_message_id,
             event.message_state.value if event.message_state else None,
             event.failure_code]))

    def reconcile(self, older_than_seconds: int) -> int:
        return int(self._call("select koinon_whatsapp.channel_message_reconcile(%s)",
                              [older_than_seconds]) or 0)


class PostgresRecipientPolicy(PostgresWhatsAppStore):
    """Eligibility is the existing single rule (consent per purpose, opt-out, valid phone,
    organization membership, archived people) evaluated in the database. The number only
    travels from the database to the provider call; the browser never supplies or sees it."""

    def authorized_number(self, organization_id: str, person_id: str,
                          purpose: str) -> str | None:
        try:
            row: Any = self._call(
                "select koinon_whatsapp.channel_recipient(%s::uuid, %s::uuid, %s)",
                [organization_id, person_id, purpose])
        except WhatsAppUnavailable as error:
            if error.sqlstate in {"22P02", "42501"}:      # malformed id: not a person
                return None
            raise
        if not isinstance(row, dict) or row.get("reason") is not None:
            return None
        phone = row.get("phone")
        return phone if isinstance(phone, str) and phone.isdigit() else None

    def cloud_authorization(self, organization_id: str, person_id: str, purpose: str,
                            kind: str) -> tuple[str | None, str | None]:
        """(number, None) when allowed, else (None, reason). kind: 'livre' (24 h window) or
        'modelo' (approved template)."""
        try:
            row: Any = self._call(
                "select koinon_whatsapp.channel_recipient(%s::uuid, %s::uuid, %s, %s)",
                [organization_id, person_id, purpose, kind])
        except WhatsAppUnavailable as error:
            if error.sqlstate in {"22P02", "42501"}:
                return None, "nao_encontrado"
            raise
        if not isinstance(row, dict):
            return None, "nao_permitido"
        phone = row.get("phone")
        if row.get("reason") is None and isinstance(phone, str) and phone.isdigit():
            return phone, None
        return None, str(row.get("reason") or "nao_permitido")

    def options(self, organization_id: str, purpose: str, search: str | None,
                limit: int) -> list[dict[str, str]]:
        rows: Any = self._call(
            "select koinon_whatsapp.channel_recipient_options(%s::uuid, %s, %s, %s)",
            [organization_id, purpose, search, limit])
        return [{"id": str(r["id"]), "name": str(r["name"])} for r in rows] \
            if isinstance(rows, list) else []


class PostgresMockState(PostgresWhatsAppStore):
    """Persistent state of the simulated provider (survives requests, workers, restarts)."""

    def _row(self, query: str, arguments: list[object]) -> Any:
        try:
            return self._call(query, arguments)
        except WhatsAppUnavailable as error:
            if error.sqlstate == "42501":                  # not a simulated channel
                return None
            raise

    def create(self, external_id: str) -> ConnectionState | None:
        state = self._row("select koinon_whatsapp.mock_create(%s)", [external_id])
        return ConnectionState(state) if isinstance(state, str) else None

    def state(self, external_id: str) -> ConnectionState | None:
        state = self._row("select koinon_whatsapp.mock_state(%s)", [external_id])
        return ConnectionState(state) if isinstance(state, str) else None

    def set_state(self, external_id: str, state: ConnectionState) -> bool:
        return self._row("select koinon_whatsapp.mock_set_state(%s, %s)",
                         [external_id, state.value]) is not None

    def pairing(self, external_id: str) -> tuple[str, datetime] | None:
        row = self._row("select koinon_whatsapp.mock_pairing(%s)", [external_id])
        if not isinstance(row, dict):
            return None
        return str(row["code"]), datetime.fromisoformat(str(row["expiresAt"]))

    def next_message(self, external_id: str) -> str | None:
        value = self._row("select koinon_whatsapp.mock_next_message(%s)", [external_id])
        return value if isinstance(value, str) else None


class PostgresCloudBinding(PostgresWhatsAppStore):
    """Cloud number, encrypted credential and approved templates, all through gateway functions
    that resolve everything from the organization or from the stored channel."""

    def connection(self, organization_id: str) -> dict[str, Any] | None:
        row: Any = self._call("select koinon_whatsapp.channel_cloud_connection(%s::uuid)",
                              [organization_id])
        return row if isinstance(row, dict) else None

    def credential(self, external_id: str) -> dict[str, Any] | None:
        row: Any = self._call("select koinon_whatsapp.channel_cloud_credential(%s)",
                              [external_id])
        return row if isinstance(row, dict) else None

    def templates(self, organization_id: str) -> list[dict[str, Any]]:
        rows: Any = self._call("select koinon_whatsapp.channel_templates_list(%s::uuid)",
                               [organization_id])
        return [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []

    def render(self, organization_id: str, person_id: str, template_id: str,
               texts: dict[str, str] | None) -> dict[str, Any] | None:
        try:
            row: Any = self._call(
                "select koinon_whatsapp.channel_template_render("
                "%s::uuid, %s::uuid, %s::uuid, %s::jsonb)",
                [organization_id, person_id, template_id, json.dumps(texts) if texts else None])
        except WhatsAppUnavailable as error:
            if error.sqlstate in {"22P02", "42501"}:
                return None
            raise
        return row if isinstance(row, dict) else None
