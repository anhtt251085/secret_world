from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, runtime_checkable


@dataclass(frozen=True)
class ChatMessage:
    role: Literal["system", "user", "assistant"]
    content: str


@dataclass(frozen=True)
class LLMRequest:
    messages: list[ChatMessage]
    response_schema: dict[str, Any] | None = None  # JSON Schema for structured output
    schema_name: str = "response"
    max_output_tokens: int = 400
    temperature: float = 0.7
    purpose: str = "dialogue"  # for metering / routing
    locale: str = "en"
    metadata: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class LLMUsage:
    input_tokens: int = 0
    output_tokens: int = 0


@dataclass(frozen=True)
class LLMResult:
    text: str
    parsed: dict[str, Any] | None
    usage: LLMUsage
    model: str


@runtime_checkable
class LLMClient(Protocol):
    """Text generation with optional JSON-schema-constrained output."""

    async def generate(self, request: LLMRequest) -> LLMResult: ...
