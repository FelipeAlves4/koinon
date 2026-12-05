from __future__ import annotations

import json
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Protocol

from app.domain.llm import LlmResponse


def _complete_sum(values: list[int | None]) -> int | None:
    return sum(value for value in values if value is not None) if values and all(
        value is not None for value in values
    ) else None


@dataclass(frozen=True, slots=True)
class Price:
    provider: str
    model: str
    version: str
    effective_date: str
    currency: str
    input_per_million: Decimal
    output_per_million: Decimal


class PriceTable:
    def __init__(self, prices: list[Price]) -> None:
        self._prices = {(price.provider, price.model): price for price in prices}

    @classmethod
    def from_json(cls, raw: str | None) -> PriceTable:
        if not raw:
            return cls([])
        try:
            parsed = json.loads(raw)
            if not isinstance(parsed, list):
                raise ValueError("price table must be a list")
            prices = []
            for item in parsed:
                if not isinstance(item, dict):
                    raise ValueError("invalid price")
                input_price = Decimal(str(item["input_per_million"]))
                output_price = Decimal(str(item["output_per_million"]))
                if not input_price.is_finite() or not output_price.is_finite() or min(
                    input_price, output_price
                ) < 0:
                    raise ValueError("invalid price")
                prices.append(Price(
                    provider=str(item["provider"]), model=str(item["model"]),
                    version=str(item["version"]), effective_date=str(item["effective_date"]),
                    currency=str(item["currency"]), input_per_million=input_price,
                    output_per_million=output_price,
                ))
            return cls(prices)
        except (KeyError, TypeError, InvalidOperation, json.JSONDecodeError) as error:
            raise ValueError("invalid price table") from error

    def estimate(
        self, provider: str, model: str, input_tokens: int | None,
        output_tokens: int | None,
    ) -> tuple[str | None, str | None, str | None, str | None]:
        price = self._prices.get((provider, model))
        if not price or input_tokens is None or output_tokens is None or provider == "mock":
            return None, None, None, None
        amount = ((Decimal(input_tokens) * price.input_per_million
                   + Decimal(output_tokens) * price.output_per_million) / Decimal(1_000_000))
        return (str(amount.quantize(Decimal("0.00000001"))), price.currency,
                price.version, price.effective_date)


@dataclass(frozen=True, slots=True)
class AiUsageEvent:
    request_id: str
    organization_id: str
    provider: str | None
    model: str | None
    rulebook_version: str | None
    input_tokens: int | None
    output_tokens: int | None
    thinking_tokens: int | None
    cached_tokens: int | None
    provider_total_tokens: int | None
    calculated_total_tokens: int | None
    latency_ms: int | None
    model_calls: int
    tools: tuple[str, ...]
    status: str
    error_code: str | None
    estimated_cost: str | None
    currency: str | None
    pricing_version: str | None
    pricing_effective_date: str | None
    mode: str

    def payload(self) -> dict[str, object]:
        return {name: value for name, value in (
            ("provider", self.provider), ("model", self.model),
            ("rulebook_version", self.rulebook_version), ("input_tokens", self.input_tokens),
            ("output_tokens", self.output_tokens), ("thinking_tokens", self.thinking_tokens),
            ("cached_tokens", self.cached_tokens),
            ("provider_total_tokens", self.provider_total_tokens),
            ("calculated_total_tokens", self.calculated_total_tokens),
            ("latency_ms", self.latency_ms), ("model_calls", self.model_calls),
            ("tools", list(self.tools)), ("status", self.status),
            ("error_code", self.error_code), ("estimated_cost", self.estimated_cost),
            ("currency", self.currency), ("pricing_version", self.pricing_version),
            ("pricing_effective_date", self.pricing_effective_date),
            ("mode", self.mode),
        )}


def build_event(request_id: str, organization_id: str, responses: list[LlmResponse],
                tools: list[str], status: str, error_code: str | None,
                prices: PriceTable, rulebook_version: str | None = None) -> AiUsageEvent:
    last = responses[-1] if responses else None
    input_tokens = _complete_sum([item.usage.input_tokens for item in responses])
    output_tokens = _complete_sum([item.usage.output_tokens for item in responses])
    provider_total = _complete_sum([item.usage.total_tokens for item in responses])
    calculated_total = (input_tokens + output_tokens if input_tokens is not None
                        and output_tokens is not None else None)
    extra_categories = any((item.usage.thinking_tokens or 0) > 0
                           or (item.usage.cached_tokens or 0) > 0 for item in responses)
    cost, currency, price_version, price_date = (
        (None, None, None, None) if extra_categories else prices.estimate(
            last.provider if last else "", last.model if last else "", input_tokens, output_tokens,
        )
    )
    return AiUsageEvent(
        request_id=request_id, organization_id=organization_id,
        provider=last.provider if last else None, model=last.model if last else None,
        rulebook_version=rulebook_version, input_tokens=input_tokens,
        output_tokens=output_tokens,
        thinking_tokens=_complete_sum([item.usage.thinking_tokens for item in responses]),
        cached_tokens=_complete_sum([item.usage.cached_tokens for item in responses]),
        provider_total_tokens=provider_total, calculated_total_tokens=calculated_total,
        latency_ms=(sum(item.latency_ms for item in responses)
                    if responses and last and last.provider != "mock" else None),
        model_calls=len(responses), tools=tuple(tools), status=status, error_code=error_code,
        estimated_cost=cost, currency=currency, pricing_version=price_version,
        pricing_effective_date=price_date,
        mode="mock" if last and last.provider == "mock" else "real" if last else "unknown",
    )


class AiUsageSink(Protocol):
    def record(self, token: str, user_id: str, event: AiUsageEvent) -> None: ...
