"""In-memory ChannelStore mirroring the SQL semantics (tenant scoping, dedup, ordering)."""
from __future__ import annotations

from itertools import count

from app.application.whatsapp_channels import Channel, ChannelConflict, MessageRecord
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
    advance_message_state,
)


class MemoryChannelStore:
    def __init__(self, suspended: frozenset[str] = frozenset()) -> None:
        self.channels: dict[str, dict] = {}
        self.messages: dict[str, dict] = {}
        self.events: set[tuple[str, str]] = set()
        self._ids = count(1)
        self.suspended = suspended

    def register(self, organization_id: str, provider: str, external_id: str) -> str:
        if organization_id in self.suspended:
            raise PermissionError("organization is not active")
        if any(c["provider"] == provider and c["external"] == external_id
               for c in self.channels.values()):
            raise ChannelConflict()
        if any(c["org"] == organization_id and c["provider"] == provider
               and c["state"] not in {ConnectionState.DISCONNECTED, ConnectionState.FAILED}
               for c in self.channels.values()):
            raise ChannelConflict()
        channel_id = f"ch-{next(self._ids)}"
        self.channels[channel_id] = {"org": organization_id, "provider": provider,
                                     "external": external_id,
                                     "state": ConnectionState.CONNECTING, "at": None}
        return channel_id

    def get(self, channel_id: str, organization_id: str) -> Channel | None:
        c = self.channels.get(channel_id)
        if c is None or c["org"] != organization_id or organization_id in self.suspended:
            return None
        return Channel(channel_id, c["org"], c["provider"], c["external"], c["state"],
                       c["provider"] == "mock")

    def set_state(self, channel_id: str, organization_id: str, state: ConnectionState,
                  failure_code: str | None) -> None:
        c = self.channels[channel_id]
        assert c["org"] == organization_id
        c["state"] = state

    def message_begin(self, channel_id: str, organization_id: str, idempotency_key: str,
                      person_id: str | None, purpose: str = "comunicados", body_length: int = 1,
                      fingerprint: str = "f" * 64, alternates: list[str] | None = None,
                      ) -> MessageRecord:
        assert self.channels[channel_id]["org"] == organization_id
        for mid, m in self.messages.items():
            if m["channel"] == channel_id and m["key"] == idempotency_key:
                same = m.get("fingerprint") in (None, fingerprint, *(alternates or []))
                return MessageRecord(mid, m["state"], False, conflict=not same)
        mid = f"m-{next(self._ids)}"
        self.messages[mid] = {"channel": channel_id, "key": idempotency_key, "external": None,
                              "state": MessageState.PROCESSING, "org": organization_id,
                              "fingerprint": fingerprint, "person": person_id, "purpose": purpose}
        return MessageRecord(mid, MessageState.PROCESSING, True)

    def list_channels(self, organization_id: str) -> list[Channel]:
        return [c for c in (self.get(i, organization_id) for i in self.channels) if c]

    def message_ref(self, message_id: str, channel_id: str, organization_id: str):
        m = self.messages.get(message_id)
        if m is None or m["channel"] != channel_id or m["org"] != organization_id:
            return None
        return {"externalMessageId": m["external"], "state": m["state"].value}

    def messages_page(self, channel_id: str, organization_id: str):
        return [m for m in self.messages.values()
                if m["channel"] == channel_id and m["org"] == organization_id]

    def record_pairing_requested(self, channel_id: str, organization_id: str) -> None:
        self.pairing_requests = getattr(self, "pairing_requests", 0) + 1

    def message_result(self, message_id: str, organization_id: str, state: MessageState,
                       external_message_id: str | None, failure_code: str | None) -> None:
        m = self.messages[message_id]
        assert m["org"] == organization_id
        m["state"], m["external"] = state, external_message_id

    def ingest(self, event: NormalizedEvent) -> str:
        channel_id = next((i for i, c in self.channels.items()
                           if c["provider"] == event.provider
                           and c["external"] == event.external_instance_id), None)
        if channel_id is None:
            return "unknown_instance"
        if (event.provider, event.dedup_key) in self.events:
            return "duplicate"
        self.events.add((event.provider, event.dedup_key))
        c = self.channels[channel_id]
        if event.type in {EventType.CONNECTION_UPDATE, EventType.PAIRING_UPDATE}:
            if c["at"] is not None and event.occurred_at < c["at"]:
                return "stale"
            c["state"], c["at"] = event.connection_state, event.occurred_at
            return "processed"
        if event.type is EventType.MESSAGE_STATUS:
            m = next((m for m in self.messages.values() if m["channel"] == channel_id
                      and m["external"] == event.external_message_id), None)
            if m is None:
                return "stale"
            new = advance_message_state(m["state"], event.message_state)
            if new == m["state"]:
                return "stale"
            m["state"] = new
        return "processed"

    def reconcile(self, older_than_seconds: int) -> int:
        stuck = [m for m in self.messages.values() if m["state"] is MessageState.PROCESSING]
        for m in stuck:
            m["state"] = MessageState.DELIVERY_UNKNOWN
        return len(stuck)
