from __future__ import annotations

from app.domain.llm import LlmRequest
from app.infrastructure.llm import GeminiProvider, LlmProviderError, MockLlmProvider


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
