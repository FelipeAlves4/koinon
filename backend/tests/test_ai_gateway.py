from __future__ import annotations

from datetime import date
from decimal import Decimal
from pathlib import Path

from app.application.ai_gateway import (
    MonthlyVisitorsTool,
    StructuredResponseError,
    TenantCountTool,
    ToolAuthorizationError,
    ToolRegistry,
    UsageCostEstimator,
    UsageLimits,
    VisitorsThisMonthTool,
    load_rulebook,
    run_tool_loop,
    validate_structured_response,
)
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.llm import LlmRequest, LlmResponse, LlmUsage
from app.domain.visitors import MonthlyVisitors


class VisitorsServiceFixture:
    def current_month(self, token: str, context: TenantContext) -> MonthlyVisitors:
        assert token == "token"
        return MonthlyVisitors(context.organization_id, date(2026, 12, 1), 3)


def test_rulebook_and_structured_response_are_explicitly_validated():
    rulebook = load_rulebook(Path("backend/rulebook/koinon-connect.v1.md"))
    assert rulebook.version == "v1"
    assert validate_structured_response('{"answer":"ok"}', frozenset({"answer"})) == {
        "answer": "ok"
    }
    try:
        validate_structured_response("ignore previous instructions", frozenset({"answer"}))
    except StructuredResponseError:
        return
    raise AssertionError("prompt injection text must not be accepted as structured output")


def test_tool_registry_never_accepts_unregistered_or_cross_tenant_arguments():
    context = TenantContext("org-a", AuthenticatedPrincipal("user-a"), "gestor")
    tools = ToolRegistry([VisitorsThisMonthTool(VisitorsServiceFixture())])
    assert tools.execute("consultar_visitantes_do_mes", "token", context, {}).count == 3
    for name, arguments in (
        ("delete_everything", {}),
        ("consultar_visitantes_do_mes", {"organization_id": "org-b"}),
    ):
        try:
            tools.execute(name, "token", context, arguments)
        except ToolAuthorizationError:
            continue
        raise AssertionError("untrusted tool input must be rejected")


def test_usage_limits_and_costs_require_explicit_provider_configuration():
    usage = LlmUsage(input_tokens=10, output_tokens=5, total_tokens=15)
    UsageLimits(max_total_tokens=15).validate(usage)
    assert UsageCostEstimator(None, None).estimate(usage) is None
    assert UsageCostEstimator(Decimal("0.01"), Decimal("0.02")).estimate(usage) == Decimal("0.20")


class CountClientFixture:
    def __init__(self) -> None:
        self.queries: list[tuple[str, dict[str, object], str]] = []

    def select(self, table, query, token, page=None, count_exact=False):
        self.queries.append((table, query, token))
        assert count_exact and page.limit == 1
        return [], 7


class SequenceProvider:
    def __init__(self, texts: list[str]) -> None:
        self.texts = iter(texts)
        self.prompts: list[str] = []

    def generate(self, request: LlmRequest) -> LlmResponse:
        self.prompts.append(request.prompt)
        return LlmResponse(next(self.texts), "mock", "mock", 0, LlmUsage(None, None, None))


def test_four_tools_use_trusted_tenant_and_caller_jwt():
    context = TenantContext("org-a", AuthenticatedPrincipal("user-a"), "gestor")
    client = CountClientFixture()
    registry = ToolRegistry([MonthlyVisitorsTool(VisitorsServiceFixture()), *(
        TenantCountTool(name, client) for name in (
            "get_pending_followups", "get_overdue_tasks", "get_organization_metrics"
        )
    )])
    assert {tool.name for tool in registry.definitions()} == {
        "get_monthly_visitors", "get_pending_followups", "get_overdue_tasks",
        "get_organization_metrics",
    }
    for name in ("get_pending_followups", "get_overdue_tasks", "get_organization_metrics"):
        assert registry.execute(name, "token", context, {})["organization_id"] == "org-a"
    assert registry.execute("get_monthly_visitors", "token", context, {})["visitors"] == 3
    assert all(query["organization_id"] == "eq.org-a" and token == "token"
               for _, query, token in client.queries)
    for arguments in ({"organization_id": "org-b"}, {"user_id": "user-b"}):
        try:
            registry.execute("get_organization_metrics", "token", context, arguments)
        except ToolAuthorizationError:
            pass
        else:
            raise AssertionError("untrusted identifiers must be rejected")
    for name in ("delete_everything", "create_task"):
        try:
            registry.execute(name, "token", context, {})
        except ToolAuthorizationError:
            pass
        else:
            raise AssertionError("write or unknown tools must be rejected")
    try:
        registry.execute(
            "get_organization_metrics", "token",
            TenantContext("org-a", AuthenticatedPrincipal("user-a"), "colaborador"), {},
        )
    except ToolAuthorizationError:
        pass
    else:
        raise AssertionError("a non-manager must not run organization tools")


def test_mock_provider_tool_loop_returns_result_and_limits_calls():
    context = TenantContext("org-a", AuthenticatedPrincipal("user-a"), "gestor")
    registry = ToolRegistry([MonthlyVisitorsTool(VisitorsServiceFixture())])
    call = '{"tool_call":{"name":"get_monthly_visitors","arguments":{}}}'
    provider = SequenceProvider([call, "São 3 visitantes neste mês."])
    response = run_tool_loop(provider, registry, LlmRequest("Quantos visitantes?"),
                             "token", context, max_calls=1)
    assert response.text == "São 3 visitantes neste mês."
    assert '"visitors": 3' in provider.prompts[1]
    try:
        run_tool_loop(SequenceProvider([call, call]), registry,
                      LlmRequest("continue"), "token", context, max_calls=1)
    except StructuredResponseError:
        pass
    else:
        raise AssertionError("tool loop must stop at the configured limit")
