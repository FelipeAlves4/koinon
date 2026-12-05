from __future__ import annotations

import hashlib
import hmac
import json

from app.application.ai_telemetry import AiUsageEvent
from app.infrastructure.supabase import SupabaseRestClient


class SupabaseAiUsageSink:
    def __init__(self, client: SupabaseRestClient, signing_secret: str) -> None:
        if len(signing_secret.encode("utf-8")) < 32:
            raise ValueError("telemetry signing secret is too short")
        self._client = client
        self._secret = signing_secret.encode("utf-8")

    def record(self, token: str, user_id: str, event: AiUsageEvent) -> None:
        payload = json.dumps(event.payload(), ensure_ascii=False,
                             sort_keys=True, separators=(",", ":"))
        fields = (event.organization_id, user_id, event.request_id, payload)
        message = "".join(f"{len(field.encode('utf-8'))}:{field}" for field in fields)
        signature = hmac.new(self._secret, message.encode("utf-8"), hashlib.sha256).hexdigest()
        self._client.rpc("record_ai_usage", {
            "p_organization_id": event.organization_id,
            "p_request_id": event.request_id,
            "p_payload": payload,
            "p_signature": signature,
        }, token)
