from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol
from uuid import uuid4

from app.application.visitors import VisitorsService
from app.domain.auth import TenantContext
from app.domain.llm import LlmProvider, LlmRequest, LlmResponse, LlmUsage
from app.domain.visitors import MonthlyVisitors


class StructuredResponseError(ValueError):
    pass


class ToolAuthorizationError(PermissionError):
    pass


@dataclass(frozen=True, slots=True)
class Rulebook:
    version: str
    content: str


def load_rulebook(path: Path) -> Rulebook:
    content = path.read_text(encoding="utf-8")
    if not content.startswith("# Koinon Connect Rulebook") or "v1" not in path.name:
        raise ValueError("invalid rulebook")
    return Rulebook(version="v1", content=content)


@dataclass(frozen=True, slots=True)
class ToolDefinition:
    name: str
    description: str
    input_schema: dict[str, object]
    read_only: bool
    output_schema: dict[str, object] | None = None
    required_permissions: tuple[str, ...] = ("connect:read",)
    risk: str = "low"
    timeout_seconds: float = 5.0
    confirmation_required: bool = False


class AuthorizedTool(Protocol):
    definition: ToolDefinition

    def execute(
        self, token: str, context: TenantContext, arguments: dict[str, object]
    ) -> object: ...


class VisitorsThisMonthTool:
    definition = ToolDefinition(
        name="consultar_visitantes_do_mes",
        description="Conta novos visitantes da organização já autorizada no mês atual.",
        input_schema={"type": "object", "properties": {}, "additionalProperties": False},
        read_only=True,
    )

    def __init__(self, service: VisitorsService) -> None:
        self._service = service

    def execute(
        self, token: str, context: TenantContext, arguments: dict[str, object]
    ) -> MonthlyVisitors:
        if arguments:
            raise ToolAuthorizationError("visitor tool does not accept identifiers or filters")
        return self._service.current_month(token, context)


class ToolRegistry:
    def __init__(self, tools: list[AuthorizedTool]) -> None:
        self._tools = {tool.definition.name: tool for tool in tools}

    def definitions(self) -> list[ToolDefinition]:
        return [tool.definition for tool in self._tools.values()]

    def execute(
        self, name: str, token: str, context: TenantContext, arguments: dict[str, object]
    ) -> object:
        tool = self._tools.get(name)
        if tool is None or not tool.definition.read_only or tool.definition.confirmation_required:
            raise ToolAuthorizationError("tool is not authorized")
        if not context.organization_id or not context.principal.subject:
            raise ToolAuthorizationError("authenticated tenant context is required")
        return tool.execute(token, context, arguments)


def validate_structured_response(text: str, required_fields: frozenset[str]) -> dict[str, object]:
    try:
        value = json.loads(text)
    except json.JSONDecodeError as error:
        raise StructuredResponseError("model did not return JSON") from error
    if not isinstance(value, dict) or not required_fields.issubset(value):
        raise StructuredResponseError("model response does not match the required structure")
    return value


@dataclass(frozen=True, slots=True)
class UsageLimits:
    max_input_tokens: int | None = None
    max_output_tokens: int | None = None
    max_total_tokens: int | None = None

    def validate(self, usage: LlmUsage) -> None:
        checks = (
            (usage.input_tokens, self.max_input_tokens, "input"),
            (usage.output_tokens, self.max_output_tokens, "output"),
            (usage.total_tokens, self.max_total_tokens, "total"),
        )
        if any(
            actual is not None and limit is not None and actual > limit
            for actual, limit, _ in checks
        ):
            raise StructuredResponseError("model usage limit exceeded")


@dataclass(frozen=True, slots=True)
class UsageCostEstimator:
    input_token_cost: float | None
    output_token_cost: float | None

    def estimate(self, usage: LlmUsage) -> float | None:
        if self.input_token_cost is None or self.output_token_cost is None:
            return None
        if usage.input_tokens is None or usage.output_tokens is None:
            return None
        return (
            usage.input_tokens * self.input_token_cost
            + usage.output_tokens * self.output_token_cost
        )


def enforce_usage_limits(response: LlmResponse, limits: UsageLimits) -> LlmResponse:
    limits.validate(response.usage)
    return response


@dataclass(frozen=True, slots=True)
class UsageRecord:
    provider: str
    model: str
    organization_id: str | None
    request_id: str
    input_tokens: int | None
    output_tokens: int | None
    thinking_tokens: int | None
    cached_tokens: int | None
    total_tokens: int | None
    latency_ms: int
    status: str
    estimated_cost: float | None


class UsageSink(Protocol):
    def record(self, entry: UsageRecord) -> None: ...


class InMemoryUsageSink:
    """Process-local sink for tests and development; production persistence is opt-in."""

    def __init__(self) -> None:
        self.records: list[UsageRecord] = []

    def record(self, entry: UsageRecord) -> None:
        self.records.append(entry)


class LlmGateway:
    def __init__(
        self,
        provider: LlmProvider,
        sink: UsageSink,
        cost_estimator: UsageCostEstimator,
        limits: UsageLimits,
    ) -> None:
        self._provider = provider
        self._sink = sink
        self._cost_estimator = cost_estimator
        self._limits = limits

    def generate(self, request: LlmRequest, organization_id: str | None = None) -> LlmResponse:
        request_id = uuid4().hex
        response = self._provider.generate(request)
        enforce_usage_limits(response, self._limits)
        usage = response.usage
        self._sink.record(UsageRecord(
            provider=response.provider, model=response.model, organization_id=organization_id,
            request_id=request_id, input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens, thinking_tokens=usage.thinking_tokens,
            cached_tokens=usage.cached_tokens, total_tokens=usage.total_tokens,
            latency_ms=response.latency_ms, status=response.status,
            estimated_cost=self._cost_estimator.estimate(usage),
        ))
        return response
