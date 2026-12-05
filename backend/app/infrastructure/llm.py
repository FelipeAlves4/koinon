from __future__ import annotations

import json
import threading
import time
from dataclasses import dataclass
from typing import Any

from google import genai
from google.genai import errors, types

from app.domain.llm import LlmRequest, LlmResponse, LlmUsage


class LlmProviderError(RuntimeError):
    pass


class LlmRateLimitError(LlmProviderError):
    pass


class GeminiFreeTierPolicy:
    """Conservative request guard; it never upgrades billing or changes providers."""

    def __init__(self, requests_per_minute: int = 5, max_concurrency: int = 1) -> None:
        self._rpm = requests_per_minute
        self._lock = threading.BoundedSemaphore(max_concurrency)
        self._timestamps: list[float] = []

    def acquire(self) -> bool:
        now = time.monotonic()
        self._timestamps = [stamp for stamp in self._timestamps if now - stamp < 60]
        if len(self._timestamps) >= self._rpm or not self._lock.acquire(blocking=False):
            return False
        self._timestamps.append(now)
        return True

    def release(self) -> None:
        self._lock.release()


@dataclass(slots=True)
class MockLlmProvider:
    response_text: str = "mock response"

    def generate(self, request: LlmRequest) -> LlmResponse:
        return LlmResponse(self.response_text, "mock", request.model or "mock", 0,
                           LlmUsage(None, None, None))


class ConnectMockProvider:
    """Deterministic read-only provider for synthetic integration runs."""

    def generate(self, request: LlmRequest) -> LlmResponse:
        prompt = request.prompt
        if request.metadata.get("trusted_tool_result"):
            data = json.loads(request.metadata["trusted_tool_result"])
            result = data["result"]
            name = data["name"]
            if name == "get_monthly_visitors":
                answer = (f"{result['visitors']} visitantes no mês iniciado "
                          f"em {result['month_start']}.")
            elif name == "get_pending_followups":
                answer = f"{result['pending_followups']} acompanhamentos pendentes."
            elif name == "get_overdue_tasks":
                answer = f"{result['overdue_tasks']} tarefas atrasadas em {result['as_of']}."
            else:
                answer = (f"Indicadores em {result['as_of']}: {result['people']} pessoas, "
                          f"{result['visitors']} visitantes, "
                          f"{result['pending_followups']} acompanhamentos pendentes e "
                          f"{result['overdue_tasks']} tarefas atrasadas.")
        else:
            lowered = prompt.split("Current request: ")[-1].casefold()
            if "visitantes" in lowered and "mês" in lowered:
                name = "get_monthly_visitors"
            elif "acompanhamentos" in lowered and "pendentes" in lowered:
                name = "get_pending_followups"
            elif "tarefas" in lowered and "atrasadas" in lowered:
                name = "get_overdue_tasks"
            elif "indicadores" in lowered:
                name = "get_organization_metrics"
            else:
                answer = "Não encontrei uma consulta de leitura para essa solicitação."
                return LlmResponse(answer, "mock", "connect-mock", 0,
                                   LlmUsage(None, None, None))
            answer = json.dumps({"tool_call": {"name": name, "arguments": {}}})
        return LlmResponse(answer, "mock", "connect-mock", 0, LlmUsage(None, None, None))


@dataclass(slots=True)
class GeminiProvider:
    api_key: str | None
    default_model: str
    timeout_seconds: float = 15.0
    max_retries: int = 2
    max_context_chars: int = 24000
    client: Any | None = None
    free_tier_policy: GeminiFreeTierPolicy | None = None

    def discover_free_tier_models(self) -> list[str]:
        if not self.api_key and self.client is None:
            raise LlmProviderError("Gemini is not configured")
        client = self.client or genai.Client(api_key=self.api_key)
        try:
            models = client.models.list()
            # The API does not expose account-specific billing eligibility reliably.
            # Keep candidates limited to free-tier model families and require operator review.
            return sorted({
                str(model.name).removeprefix("models/")
                for model in models
                if getattr(model, "name", None)
                and any(family in str(model.name).lower() for family in ("flash-lite", "flash"))
                and "pro" not in str(model.name).lower()
            })
        except errors.APIError as error:
            raise LlmProviderError("Gemini model discovery failed") from error

    def generate(self, request: LlmRequest) -> LlmResponse:
        if not self.api_key and self.client is None:
            raise LlmProviderError("Gemini is not configured")
        if len(request.prompt) > self.max_context_chars:
            raise LlmProviderError("LLM context limit exceeded")
        client = self.client or genai.Client(
            api_key=self.api_key,
            http_options=types.HttpOptions(timeout=int(self.timeout_seconds * 1000)),
        )
        config = types.GenerateContentConfig(
            system_instruction=request.system_instruction,
            response_mime_type=request.metadata.get("response_mime_type"),
            response_schema=request.metadata.get("response_schema"),
            tools=None,
        )
        model = request.model or self.default_model
        if self.free_tier_policy and not self.free_tier_policy.acquire():
            raise LlmRateLimitError("Local Gemini Free Tier request limit reached")
        started = time.monotonic()
        try:
          for attempt in range(self.max_retries + 1):
            try:
                response = client.models.generate_content(
                    model=model, contents=request.prompt, config=config
                )
                usage_metadata = response.usage_metadata
                usage = LlmUsage(
                    input_tokens=getattr(usage_metadata, "prompt_token_count", None),
                    output_tokens=getattr(usage_metadata, "candidates_token_count", None),
                    total_tokens=getattr(usage_metadata, "total_token_count", None),
                    thinking_tokens=getattr(usage_metadata, "thoughts_token_count", None),
                    cached_tokens=getattr(usage_metadata, "cached_content_token_count", None),
                )
                return LlmResponse(
                    text=response.text or "", provider="gemini", model=model,
                    latency_ms=round((time.monotonic() - started) * 1000), usage=usage,
                )
            except errors.APIError as error:
                if error.code == 429:
                    if attempt == self.max_retries:
                        raise LlmRateLimitError("Gemini rate limit reached") from error
                    time.sleep(min(0.25 * (2**attempt), 2.0))
                    continue
                if error.code is not None and error.code >= 500 and attempt < self.max_retries:
                    time.sleep(min(0.25 * (2**attempt), 2.0))
                    continue
                raise LlmProviderError("Gemini request failed") from error
            except TimeoutError as error:
                if attempt == self.max_retries:
                    raise LlmProviderError("Gemini request timed out") from error
                time.sleep(min(0.25 * (2**attempt), 2.0))
          raise LlmProviderError("Gemini request failed")
        finally:
            if self.free_tier_policy:
                self.free_tier_policy.release()
