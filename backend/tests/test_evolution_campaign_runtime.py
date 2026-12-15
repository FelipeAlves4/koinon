from __future__ import annotations

from dataclasses import replace

from app.celery_app import build_evolution_campaign_dispatcher
from app.config import Settings


def _runtime_settings() -> Settings:
    configured = Settings.from_environment()
    return replace(
        configured,
        evolution_campaigns_enabled=True,
        whatsapp_outbound_enabled=True,
        wa_connections_enabled=True,
        evolution_enabled=True,
        evolution_commercial_enabled=True,
        whatsapp_database_url="postgresql://campaign-test",
        wa_idempotency_secret="x" * 64,
    )


def test_campaign_dispatcher_requires_all_outbound_gates() -> None:
    configured = _runtime_settings()
    assert build_evolution_campaign_dispatcher(configured) is not None

    for gate in (
        "evolution_campaigns_enabled",
        "whatsapp_outbound_enabled",
        "wa_connections_enabled",
        "evolution_enabled",
        "evolution_commercial_enabled",
    ):
        assert build_evolution_campaign_dispatcher(replace(configured, **{gate: False})) is None


def test_campaign_dispatcher_requires_gateway_database_and_idempotency_secret() -> None:
    configured = _runtime_settings()
    assert build_evolution_campaign_dispatcher(
        replace(configured, whatsapp_database_url=None)) is None
    assert build_evolution_campaign_dispatcher(
        replace(configured, wa_idempotency_secret=None)) is None
