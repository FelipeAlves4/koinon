"""Postgres gateway for provider-neutral channels. Same least-privilege login as the Cloud
gateway; every call goes through a koinon_whatsapp function, never a table."""
from __future__ import annotations

from typing import Any

from app.application.whatsapp_channels import Channel, MessageRecord
from app.domain.whatsapp_provider import ConnectionState, MessageState, NormalizedEvent
from app.infrastructure.whatsapp import PostgresWhatsAppStore


class PostgresChannelStore(PostgresWhatsAppStore):
    def register(self, organization_id: str, provider: str, external_id: str) -> str:
        return str(self._call(
            "select koinon_whatsapp.channel_register(%s::uuid, %s, %s)",
            [organization_id, provider, external_id]))

    def get(self, channel_id: str, organization_id: str) -> Channel | None:
        row: Any = self._call("select koinon_whatsapp.channel_get(%s::uuid, %s::uuid)",
                              [channel_id, organization_id])
        if not isinstance(row, dict):
            return None
        return Channel(row["id"], row["organizationId"], row["provider"],
                       row["externalInstanceId"], ConnectionState(row["state"]),
                       bool(row["simulated"]))

    def set_state(self, channel_id: str, organization_id: str, state: ConnectionState,
                  failure_code: str | None) -> None:
        self._call("select koinon_whatsapp.channel_set_state(%s::uuid, %s::uuid, %s, %s)",
                   [channel_id, organization_id, state.value, failure_code])

    def message_begin(self, channel_id: str, organization_id: str, idempotency_key: str,
                      person_id: str | None) -> MessageRecord:
        row: Any = self._call(
            "select koinon_whatsapp.channel_message_begin(%s::uuid, %s::uuid, %s, %s::uuid)",
            [channel_id, organization_id, idempotency_key, person_id])
        return MessageRecord(row["id"], MessageState(row["state"]), bool(row["created"]))

    def message_result(self, message_id: str, organization_id: str, state: MessageState,
                       external_message_id: str | None, failure_code: str | None) -> None:
        self._call(
            "select koinon_whatsapp.channel_message_result(%s::uuid, %s::uuid, %s, %s, %s)",
            [message_id, organization_id, state.value, external_message_id, failure_code])

    def ingest(self, event: NormalizedEvent) -> str:
        return str(self._call(
            "select koinon_whatsapp.channel_ingest_event(%s, %s, %s, %s, %s, %s, %s, %s, %s)",
            [event.provider, event.external_instance_id, event.dedup_key, event.type.value,
             event.occurred_at,
             event.connection_state.value if event.connection_state else None,
             event.external_message_id,
             event.message_state.value if event.message_state else None,
             event.failure_code]))
