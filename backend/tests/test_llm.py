from __future__ import annotations

from dataclasses import replace
from datetime import date
from types import SimpleNamespace

import pytest

from app import create_app
from app.application.ai_gateway import MonthlyVisitorsTool, ToolRegistry, run_tool_loop
from app.application.visitors import VisitorsService
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.llm import LlmRequest
from app.domain.visitors import MonthlyVisitors
from app.infrastructure.cache import RedisCache
from app.infrastructure.llm import (
    ConnectMockProvider,
    GeminiProvider,
    LlmProviderError,
    MockLlmProvider,
)
from tests.test_health import settings


def test_mock_provider_reports_provider_metadata():
    response = MockLlmProvider(response_text="teste").generate(LlmRequest(prompt="oi"))
    assert response.text == "teste"
    assert response.provider == "mock"
    assert response.usage.total_tokens is None


def test_gemini_requires_credentials_before_network_access():
    try:
        provider = GeminiProvider(api_key=None, default_model="gemini-2.5-flash")
        provider.generate(LlmRequest(prompt="oi"))
    except LlmProviderError as error:
        assert str(error) == "Gemini is not configured"
    else:
        raise AssertionError("expected provider configuration error")


def test_real_provider_is_opt_in_and_requires_free_tier_review():
    assert isinstance(create_app(replace(settings(), gemini_api_key="synthetic"))
                      .extensions["koinon_ai_provider"], ConnectMockProvider)
    with pytest.raises(RuntimeError, match="confirmed free tier"):
        create_app(replace(settings(), gemini_real_enabled=True,
                           gemini_api_key="synthetic"))
    with pytest.raises(RuntimeError, match="approved models"):
        create_app(replace(settings(), gemini_real_enabled=True,
                           gemini_free_tier_confirmed=True,
                           gemini_api_key="synthetic",
                           gemini_approved_models=("gemini-2.5-pro",)))
    app = create_app(replace(settings(), gemini_real_enabled=True,
                             gemini_free_tier_confirmed=True,
                             gemini_api_key="synthetic",
                             gemini_approved_models=("gemini-2.5-flash",)))
    provider = app.extensions["koinon_ai_provider"]
    assert isinstance(provider, GeminiProvider)
    assert provider.max_retries == 0
    with pytest.raises(LlmProviderError, match="not approved"):
        provider.generate(LlmRequest(prompt="synthetic", model="gemini-2.5-pro"))


def test_gemini_native_function_call_is_executed_only_through_registry():
    class FakeModels:
        calls = []

        def generate_content(self, *, model, contents, config):
            self.calls.append((model, contents, config))
            usage = SimpleNamespace(prompt_token_count=10, candidates_token_count=8,
                                    total_token_count=18, thoughts_token_count=None,
                                    cached_content_token_count=None)
            if len(self.calls) == 1:
                return SimpleNamespace(function_calls=[SimpleNamespace(
                    name="get_monthly_visitors", args={})], usage_metadata=usage)
            return SimpleNamespace(function_calls=[], text="3 visitantes neste mês.",
                                   usage_metadata=usage)

    class Visitors:
        def count_new_visitors(self, token, organization_id, month_start, month_end):
            assert token == "synthetic-jwt" and organization_id == "synthetic-org"
            return MonthlyVisitors(organization_id, date(2026, 12, 1), 3)

    models = FakeModels()
    provider = GeminiProvider(api_key=None, default_model="gemini-2.5-flash",
                              client=SimpleNamespace(models=models),
                              approved_models=frozenset({"gemini-2.5-flash"}))
    registry = ToolRegistry([MonthlyVisitorsTool(VisitorsService(
        Visitors(), RedisCache(None, "test")))])
    response = run_tool_loop(provider, registry, LlmRequest("Quantos visitantes?"),
                             "synthetic-jwt", TenantContext(
                                 "synthetic-org", AuthenticatedPrincipal("synthetic-user"),
                                 "gestor"))
    assert response.text == "3 visitantes neste mês."
    assert response.usage.total_tokens == 18
    assert len(models.calls) == 2
    assert models.calls[0][2].tools[0].function_declarations[0].name == "get_monthly_visitors"
    assert [item.role for item in models.calls[1][1]] == ["user", "model", "tool"]
    assert models.calls[1][1][2].parts[0].function_response.response["result"]["visitors"] == 3
