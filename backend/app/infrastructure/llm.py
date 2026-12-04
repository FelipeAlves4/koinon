from __future__ import annotations

import json
import time
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.domain.llm import LlmRequest, LlmResponse, LlmUsage


class LlmProviderError(RuntimeError):
    pass


class LlmRateLimitError(LlmProviderError):
    pass


@dataclass(slots=True)
class MockLlmProvider:
    response_text: str = "mock response"

    def generate(self, request: LlmRequest) -> LlmResponse:
        return LlmResponse(
            text=self.response_text,
            provider="mock",
            model=request.model or "mock",
            latency_ms=0,
            usage=LlmUsage(input_tokens=None, output_tokens=None, total_tokens=None),
        )


@dataclass(slots=True)
class GeminiProvider:
    api_key: str | None
    default_model: str
    timeout_seconds: float = 15.0

    def generate(self, request: LlmRequest) -> LlmResponse:
        if not self.api_key:
            raise LlmProviderError("Gemini is not configured")
        model = request.model or self.default_model
        contents: list[dict[str, object]] = [{"role": "user", "parts": [{"text": request.prompt}]}]
        payload: dict[str, object] = {"contents": contents}
        if request.system_instruction:
            payload["systemInstruction"] = {"parts": [{"text": request.system_instruction}]}
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={self.api_key}"
        started = time.monotonic()
        try:
            http_request = Request(
                endpoint,
                data=json.dumps(payload).encode(),
                method="POST",
                headers={"Content-Type": "application/json"},
            )
            with urlopen(http_request, timeout=self.timeout_seconds) as response:  # noqa: S310
                body = json.loads(response.read())
        except HTTPError as error:
            if error.code == 429:
                raise LlmRateLimitError("Gemini rate limit reached") from error
            raise LlmProviderError("Gemini request failed") from error
        except (URLError, TimeoutError, ValueError) as error:
            raise LlmProviderError("Gemini request failed") from error
        text = self._text(body)
        usage = body.get("usageMetadata", {}) if isinstance(body, dict) else {}
        return LlmResponse(
            text=text,
            provider="gemini",
            model=model,
            latency_ms=round((time.monotonic() - started) * 1000),
            usage=LlmUsage(
                input_tokens=self._integer(usage, "promptTokenCount"),
                output_tokens=self._integer(usage, "candidatesTokenCount"),
                total_tokens=self._integer(usage, "totalTokenCount"),
            ),
        )

    @staticmethod
    def _text(body: object) -> str:
        if not isinstance(body, dict):
            raise LlmProviderError("Gemini response was invalid")
        candidates = body.get("candidates")
        if not isinstance(candidates, list) or not candidates:
            raise LlmProviderError("Gemini response had no candidate")
        candidate = candidates[0]
        if not isinstance(candidate, dict):
            raise LlmProviderError("Gemini response was invalid")
        content = candidate.get("content")
        if not isinstance(content, dict) or not isinstance(content.get("parts"), list):
            raise LlmProviderError("Gemini response was invalid")
        return "".join(
            part["text"]
            for part in content["parts"]
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        )

    @staticmethod
    def _integer(data: object, key: str) -> int | None:
        if isinstance(data, dict):
            value = data.get(key)
            if isinstance(value, int):
                return value
        return None
