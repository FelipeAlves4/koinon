"""Evolution campaign dispatch through the persisted channel and its idempotent ledger."""
from __future__ import annotations

import logging
from typing import Any, Protocol

from app.application.whatsapp_channels import ChannelService, SendRefused
from app.domain.auth import AuthenticatedPrincipal, TenantContext

logger = logging.getLogger("koinon.audit")


class EvolutionCampaignStore(Protocol):
    def claim_evolution_campaign(self) -> dict[str, Any] | None: ...

    def release_evolution_campaign(self, outbox_id: str, error: str) -> None: ...


class EvolutionCampaignDispatcher:
    """Claims one outbox row at a time. Provider resolution, consent, pause and
    idempotency stay in ChannelService. A worker retry reuses that attempt's key.
    """

    def __init__(self, store: EvolutionCampaignStore, channels: ChannelService) -> None:
        self._store = store
        self._channels = channels

    def run(self, batch: int = 5) -> dict[str, int]:
        counts = {"accepted": 0, "failed": 0, "uncertain": 0, "blocked": 0}
        for _ in range(max(0, min(batch, 5))):
            item = self._store.claim_evolution_campaign()
            if item is None:
                break
            organization_id = str(item["organizationId"])
            context = TenantContext(
                organization_id=organization_id,
                principal=AuthenticatedPrincipal(subject="whatsapp-outbox-worker"),
                role="gestor",
            )
            try:
                result = self._channels.send_text(
                    context,
                    str(item["channelId"]),
                    str(item["personId"]),
                    str(item["text"]),
                    str(item["idempotencyKey"]),
                    str(item["purpose"]),
                )
            except SendRefused as error:
                # The database rechecks consent immediately before this provider call. If it
                # changed after claim, release records the block; the message is never sent.
                code = str(error)
                self._store.release_evolution_campaign(str(item["id"]), code)
                counts["blocked" if code in {"recipient_not_authorized", "pilot_unavailable",
                                              "campaign_cancelled"} else "failed"] += 1
                continue
            state = result.state.value
            if state in {"accepted", "sent", "delivered", "read"}:
                counts["accepted"] += 1
            elif state == "delivery_unknown":
                counts["uncertain"] += 1
            elif state == "failed":
                counts["failed"] += 1
            # 'processing' means persistence failed after provider action. Leave the claim
            # untouched; bounded reconciliation changes it to uncertain, never resend.
            logger.info("whatsapp_evolution_campaign", extra={
                "outbox_id": str(item["id"]), "state": state,
            })
        return counts
