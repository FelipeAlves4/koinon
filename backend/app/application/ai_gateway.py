from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Protocol
from uuid import uuid4

from app.application.visitors import VisitorsService
from app.domain.auth import TenantContext
from app.domain.llm import LlmProvider, LlmRequest, LlmResponse, LlmUsage
from app.domain.visitors import MonthlyVisitors
from app.infrastructure.supabase import Page, SupabaseRestClient, SupabaseUnavailable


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
        if not isinstance(arguments, dict) or arguments:
            raise ToolAuthorizationError("tool arguments must be an empty object")
        if context.role != "gestor":
            raise ToolAuthorizationError("manager role is required")
        return tool.execute(token, context, arguments)


class TenantCountTool:
    """Aggregate-only reads through the caller JWT and database RLS."""

    def __init__(self, name: str, client: SupabaseRestClient) -> None:
        if name not in {"get_pending_followups", "get_overdue_tasks", "get_organization_metrics"}:
            raise ValueError("unknown count tool")
        self.definition = ToolDefinition(
            name=name, description="Consulta contagens da organização autorizada.",
            input_schema={"type": "object", "properties": {}, "additionalProperties": False},
            read_only=True,
        )
        self._client = client

    def _count(self, token: str, context: TenantContext, table: str,
               filters: dict[str, str]) -> int:
        _, count = self._client.select(
            table, {"select": "id", "organization_id": f"eq.{context.organization_id}", **filters},
            token, page=Page(limit=1), count_exact=True,
        )
        if count is None:
            raise SupabaseUnavailable("supabase omitted an exact count")
        return count

    def execute(self, token: str, context: TenantContext,
                arguments: dict[str, object]) -> dict[str, object]:
        from datetime import UTC, datetime

        today = datetime.now(UTC).date().isoformat()
        name = self.definition.name
        if name == "get_pending_followups":
            values = {"pending_followups": self._count(token, context, "journeys", {
                "stage": "eq.contato-pendente",
            })}
        elif name == "get_overdue_tasks":
            values = {"overdue_tasks": self._count(token, context, "care_tasks", {
                "status": "eq.pendente", "due_date": f"lt.{today}",
            })}
        else:
            values = {
                "people": self._count(token, context, "people", {}),
                "visitors": self._count(token, context, "people", {"status": "eq.visitante"}),
                "pending_followups": self._count(token, context, "journeys", {
                    "stage": "eq.contato-pendente"}),
                "overdue_tasks": self._count(token, context, "care_tasks", {
                    "status": "eq.pendente", "due_date": f"lt.{today}"}),
            }
        return {"organization_id": context.organization_id, "as_of": today, **values}


class MonthlyVisitorsTool:
    definition = ToolDefinition(
        name="get_monthly_visitors", description="Conta visitantes do mês atual.",
        input_schema={"type": "object", "properties": {}, "additionalProperties": False},
        read_only=True,
    )

    def __init__(self, service: VisitorsService) -> None:
        self._service = service

    def execute(self, token: str, context: TenantContext,
                arguments: dict[str, object]) -> dict[str, object]:
        result = self._service.current_month(token, context)
        return {"organization_id": context.organization_id,
                "month_start": result.month_start.isoformat(), "visitors": result.count}


def run_tool_loop(provider: LlmProvider, registry: ToolRegistry, request: LlmRequest,
                  token: str, context: TenantContext, max_calls: int = 4,
                  on_model_call: Callable[[LlmResponse], None] | None = None,
                  on_tool_call: Callable[[str], None] | None = None,
                  require_tool_result: bool = False) -> LlmResponse:
    """Execute only registered read tools; provider returns structured tool requests."""
    if not 1 <= max_calls <= 8:
        raise ValueError("invalid tool call limit")
    prompt = request.prompt
    trusted_tool_result: str | None = None
    exchanges: list[dict[str, object]] = []
    definitions = [
        {"name": item.name, "description": item.description,
         "parameters": item.input_schema}
        for item in registry.definitions() if item.read_only and not item.confirmation_required
    ]
    for _ in range(max_calls + 1):
        response = provider.generate(LlmRequest(
            prompt=prompt, system_instruction=request.system_instruction,
            model=request.model, metadata={**request.metadata, **(
                {"trusted_tool_result": trusted_tool_result} if trusted_tool_result else {}
            ), "original_prompt": request.prompt, "tool_definitions": json.dumps(definitions),
                "tool_exchanges": json.dumps(exchanges, ensure_ascii=False)},
        ))
        if on_model_call:
            on_model_call(response)
        try:
            parsed = json.loads(response.text)
        except (ValueError, TypeError) as error:
            if require_tool_result and not exchanges:
                raise StructuredResponseError(
                    "read answer requires an authorized tool") from error
            return response
        if not isinstance(parsed, dict) or "tool_call" not in parsed:
            if require_tool_result and not exchanges:
                raise StructuredResponseError("read answer requires an authorized tool")
            return response
        call = parsed["tool_call"]
        if not isinstance(call, dict) or not isinstance(call.get("name"), str):
            raise StructuredResponseError("invalid tool call")
        arguments = call.get("arguments", {})
        if not isinstance(arguments, dict):
            raise StructuredResponseError("invalid tool arguments")
        if _ == max_calls:
            raise StructuredResponseError("tool call limit exceeded")
        result = registry.execute(call["name"], token, context, arguments)
        if on_tool_call:
            on_tool_call(call["name"])
        trusted_tool_result = json.dumps({
            "name": call["name"], "result": result,
        }, ensure_ascii=False, default=str)
        exchanges.append({"name": call["name"], "arguments": arguments, "result": result})
        prompt += ("\nTool result (trusted server data): " + trusted_tool_result
                   + "\nAnswer using this result.")
    raise StructuredResponseError("tool call limit exceeded")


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
    input_token_cost: Decimal | None
    output_token_cost: Decimal | None

    def estimate(self, usage: LlmUsage) -> Decimal | None:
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
    estimated_cost: Decimal | None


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
