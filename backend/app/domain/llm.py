from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


@dataclass(frozen=True, slots=True)
class LlmRequest:
    prompt: str
    system_instruction: str | None = None
    model: str | None = None
    metadata: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class LlmUsage:
    input_tokens: int | None
    output_tokens: int | None
    total_tokens: int | None
    thinking_tokens: int | None = None
    cached_tokens: int | None = None


@dataclass(frozen=True, slots=True)
class LlmResponse:
    text: str
    provider: str
    model: str
    latency_ms: int
    usage: LlmUsage
    request_id: str | None = None
    status: str = "success"


class LlmProvider(Protocol):
    def generate(self, request: LlmRequest) -> LlmResponse: ...
