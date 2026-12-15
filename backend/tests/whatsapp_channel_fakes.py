"""In-memory ChannelStore mirroring the SQL semantics (tenant scoping, dedup, ordering)."""
from __future__ import annotations

from itertools import count

from app.application.whatsapp_channels import Channel, ChannelConflict, MessageRecord
from app.domain.whatsapp_provider import (
    ConnectionState,
    EventType,
    MessageState,
    NormalizedEvent,
    ProviderDisabled,
    advance_message_state,
)


class ProviderRegistry:
    """Synthetic provider resolver for unit tests; channels select from this fixed registry."""

    def __init__(self, providers: dict[str, object]) -> None:
        self.providers = providers

    def resolve(self, provider_name: str):
        provider = self.providers.get(provider_name)
        if provider is None:
            raise ProviderDisabled("provider_not_enabled")
        return provider

    def enabled(self, provider_name: str) -> bool:
        return provider_name in self.providers

    def available_for(self, organization_id: str) -> list[str]:
        return list(self.providers)


class DisabledProviderRegistry:
    def resolve(self, provider_name: str):
        raise ProviderDisabled()

    def enabled(self, provider_name: str) -> bool:
        return False

    def available_for(self, organization_id: str) -> list[str]:
        return []


class MemoryChannelStore:
    def __init__(self, suspended: frozenset[str] = frozenset()) -> None:
        self.channels: dict[str, dict] = {}
        self.msgs: dict[str, dict] = {}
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
        channel_id = f"00000000-0000-4000-8000-{next(self._ids):012d}"
        self.channels[channel_id] = {"org": organization_id, "provider": provider,
                                     "external": external_id,
                                     "state": ConnectionState.CONNECTING, "at": None,
                                     "phone": None, "paused": False}
        return channel_id

    def get(self, channel_id: str, organization_id: str) -> Channel | None:
        c = self.channels.get(channel_id)
        if c is None or c["org"] != organization_id or organization_id in self.suspended:
            return None
        return Channel(channel_id, c["org"], c["provider"], c["external"], c["state"],
                       c["provider"] == "mock", phone_number=c.get("phone"),
                       sending_paused=c.get("paused", False))

    def set_state(self, channel_id: str, organization_id: str, state: ConnectionState,
                  failure_code: str | None) -> None:
        c = self.channels[channel_id]
        assert c["org"] == organization_id
        c["state"] = state

    def set_phone(self, channel_id: str, organization_id: str, phone_number: str | None) -> None:
        c = self.channels[channel_id]
        assert c["org"] == organization_id
        c["phone"] = phone_number

    def set_sending_paused(self, channel_id: str, organization_id: str, paused: bool) -> None:
        c = self.channels[channel_id]
        assert c["org"] == organization_id
        c["paused"] = paused

    def message_begin(self, channel_id: str, organization_id: str, idempotency_key: str,
                      person_id: str | None, purpose: str = "comunicados", body_length: int = 1,
                      fingerprint: str = "f" * 64, alternates: list[str] | None = None,
                      ) -> MessageRecord:
        assert self.channels[channel_id]["org"] == organization_id
        for mid, m in self.msgs.items():
            if m["channel"] == channel_id and m["key"] == idempotency_key:
                same = m.get("fingerprint") in (None, fingerprint, *(alternates or []))
                return MessageRecord(mid, m["state"], False, conflict=not same)
        mid = f"00000000-0000-4000-9000-{next(self._ids):012d}"
        self.msgs[mid] = {"channel": channel_id, "key": idempotency_key, "external": None,
                              "state": MessageState.PROCESSING, "org": organization_id,
                              "fingerprint": fingerprint, "person": person_id, "purpose": purpose}
        return MessageRecord(mid, MessageState.PROCESSING, True)

    def list_channels(self, organization_id: str) -> list[Channel]:
        return [c for c in (self.get(i, organization_id) for i in self.channels) if c]

    def message_ref(self, message_id: str, channel_id: str, organization_id: str):
        m = self.msgs.get(message_id)
        if m is None or m["channel"] != channel_id or m["org"] != organization_id:
            return None
        return {"externalMessageId": m["external"], "state": m["state"].value}

    def messages(self, channel_id: str, organization_id: str, limit: int, before):
        if self.get(channel_id, organization_id) is None:
            return None
        rows = [{"id": i, "direction": "outbound", "state": m["state"].value,
                 "purpose": m.get("purpose"), "personName": "Pessoa Sintética",
                 "bodyLength": 2, "failureCode": None,
                 "createdAt": f"2026-12-09T12:00:{n:02d}+00:00",
                 "updatedAt": f"2026-12-09T12:00:{n:02d}+00:00"}
                for n, (i, m) in enumerate(self.msgs.items())
                if m["channel"] == channel_id and m["org"] == organization_id]
        return {"items": list(reversed(rows))[:limit + 1], "limit": limit}

    def activity(self, channel_id: str, organization_id: str, limit: int, before, kind):
        if self.get(channel_id, organization_id) is None:
            return None
        return {"items": [{"id": "a-1", "kind": "channel_created", "detail": "mock",
                           "messageId": None, "createdAt": "2026-12-09T12:00:00+00:00"}],
                "limit": limit}

    def summary(self, channel_id: str, organization_id: str):
        if self.get(channel_id, organization_id) is None:
            return None
        mine = [m for m in self.msgs.values() if m["channel"] == channel_id]
        return {"simulated": True, "processed": len(mine), "delivered": 0, "pending": len(mine),
                "failed": 0, "uncertain": 0, "received": 0}

    def record_pairing_requested(self, channel_id: str, organization_id: str) -> None:
        self.pairing_requests = getattr(self, "pairing_requests", 0) + 1

    def message_result(self, message_id: str, organization_id: str, state: MessageState,
                       external_message_id: str | None, failure_code: str | None) -> None:
        m = self.msgs[message_id]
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
            m = next((m for m in self.msgs.values() if m["channel"] == channel_id
                      and m["external"] == event.external_message_id), None)
            if m is None:
                return "stale"
            new = advance_message_state(m["state"], event.message_state)
            if new == m["state"]:
                return "stale"
            m["state"] = new
        return "processed"

    def reconcile(self, older_than_seconds: int) -> int:
        stuck = [m for m in self.msgs.values() if m["state"] is MessageState.PROCESSING]
        for m in stuck:
            m["state"] = MessageState.DELIVERY_UNKNOWN
        return len(stuck)
