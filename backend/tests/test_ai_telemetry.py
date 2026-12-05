from __future__ import annotations

import json
from decimal import Decimal

from app.application.ai_telemetry import Price, PriceTable, build_event
from app.domain.llm import LlmResponse, LlmUsage
from app.infrastructure.ai_telemetry import SupabaseAiUsageSink


def response(input_tokens, output_tokens, total_tokens, provider="gemini",
             thinking=0, cached=0):
    return LlmResponse("synthetic", provider, "synthetic-model", 20,
                       LlmUsage(input_tokens, output_tokens, total_tokens,
                                thinking_tokens=thinking, cached_tokens=cached))


def test_multiple_model_calls_preserve_provider_and_calculated_totals():
    prices = PriceTable([Price("gemini", "synthetic-model", "reviewed-v1", "2026-12-05",
                               "BRL", Decimal("2.00"), Decimal("4.00"))])
    event = build_event("req", "org", [response(10, 5, 17), response(20, 6, 28)],
                        ["get_monthly_visitors", "get_overdue_tasks"], "success", None, prices)
    assert event.model_calls == 2
    assert event.input_tokens == 30 and event.output_tokens == 11
    assert event.provider_total_tokens == 45
    assert event.calculated_total_tokens == 41
    assert event.thinking_tokens == 0 and event.cached_tokens == 0
    assert event.estimated_cost == "0.00010400"
    assert event.currency == "BRL" and event.pricing_version == "reviewed-v1"
    assert len(event.tools) == 2
    assert "prompt" not in event.payload() and "text" not in event.payload()


def test_unknown_prices_and_partial_usage_remain_null():
    event = build_event("req", "org", [response(None, None, None, "mock")], [],
                        "timeout", "timeout", PriceTable([]))
    assert event.mode == "mock"
    assert event.estimated_cost is None and event.currency is None
    assert event.provider_total_tokens is None and event.calculated_total_tokens is None
    assert event.latency_ms is None
    assert PriceTable.from_json(None).estimate("gemini", "unknown", 1, 1) == (
        None, None, None, None)
    assert PriceTable.from_json(json.dumps([{
        "provider": "gemini", "model": "x", "version": "v1",
        "effective_date": "2026-12-05", "currency": "BRL",
        "input_per_million": "1.25", "output_per_million": "2.50",
    }])).estimate("gemini", "x", 2_000_000, 1_000_000)[0] == "5.00000000"


def test_cache_and_thinking_need_explicit_pricing_before_estimation():
    prices = PriceTable([Price("gemini", "synthetic-model", "v1", "2026-12-05",
                               "BRL", Decimal("2"), Decimal("4"))])
    event = build_event("req", "org", [response(10, 5, 17, thinking=2, cached=3)],
                        [], "success", None, prices)
    assert event.thinking_tokens == 2 and event.cached_tokens == 3
    assert event.estimated_cost is None and event.currency is None


class ClientFixture:
    def __init__(self) -> None:
        self.calls = []

    def rpc(self, name, payload, token):
        self.calls.append((name, payload, token))
        return True


def test_sink_sends_only_signed_aggregates_with_caller_jwt():
    client = ClientFixture()
    sink = SupabaseAiUsageSink(client, "synthetic-secret-at-least-thirty-two-characters")
    event = build_event("req", "org", [response(1, 2, 3)], [], "success", None,
                        PriceTable([]))
    sink.record("caller-jwt", "user-a", event)
    name, payload, token = client.calls[0]
    assert name == "record_ai_usage" and token == "caller-jwt"
    assert payload["p_organization_id"] == "org"
    assert len(payload["p_signature"]) == 64
    assert "caller-jwt" not in payload["p_payload"]
