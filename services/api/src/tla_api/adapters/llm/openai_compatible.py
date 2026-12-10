"""Any OpenAI-compatible Chat Completions endpoint (OpenAI, Azure-compatible gateways, vLLM, Ollama...).

Options (TLA_ADAPTER_OPTIONS__LLM_OPENAI_COMPATIBLE__<KEY>):
  base_url          default https://api.openai.com/v1
  model             required, e.g. a small hosted model
  api_key_env       env var holding the key (default OPENAI_API_KEY); keys never live in settings files
  timeout_s         default 20
  strict_schema     default false (strict mode needs every property required)
  send_temperature  default true (some reasoning models reject it)
  max_tokens_param  default max_completion_tokens
"""

from __future__ import annotations

import json
import os
from typing import Any

import httpx

from ...core.plugins import AdapterContext, AdapterError, AdapterRegistry
from ...ports.llm import LLMRequest, LLMResult, LLMUsage


class LLMProviderError(RuntimeError):
    pass


def _bool(v: Any, default: bool) -> bool:
    if v is None:
        return default
    return v if isinstance(v, bool) else str(v).lower() in {"1", "true", "yes"}


class OpenAICompatibleLLM:
    def __init__(
        self,
        *,
        base_url: str,
        model: str,
        api_key: str | None,
        timeout_s: float = 20.0,
        strict_schema: bool = False,
        send_temperature: bool = True,
        max_tokens_param: str = "max_completion_tokens",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.model = model
        self.strict_schema = strict_schema
        self.send_temperature = send_temperature
        self.max_tokens_param = max_tokens_param
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"), headers=headers, timeout=timeout_s, transport=transport
        )

    async def generate(self, request: LLMRequest) -> LLMResult:
        body: dict[str, Any] = {
            "model": self.model,
            "messages": [{"role": m.role, "content": m.content} for m in request.messages],
            self.max_tokens_param: request.max_output_tokens,
        }
        if self.send_temperature:
            body["temperature"] = request.temperature
        if request.response_schema is not None:
            body["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": request.schema_name,
                    "schema": request.response_schema,
                    "strict": self.strict_schema,
                },
            }
        try:
            resp = await self._client.post("/chat/completions", json=body)
        except httpx.HTTPError as e:
            raise LLMProviderError(f"transport error: {e}") from e
        if resp.status_code >= 400:
            raise LLMProviderError(f"provider returned {resp.status_code}")
        data = resp.json()
        try:
            text = data["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError, TypeError) as e:
            raise LLMProviderError("malformed provider response") from e
        parsed = None
        if request.response_schema is not None:
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                parsed = None  # the caller treats unparseable output as invalid
        usage = data.get("usage") or {}
        return LLMResult(
            text=text,
            parsed=parsed,
            model=str(data.get("model", self.model)),
            usage=LLMUsage(int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))),
        )


def _factory(ctx: AdapterContext) -> OpenAICompatibleLLM:
    o = ctx.options
    if not o.get("model"):
        raise AdapterError("llm_openai_compatible requires option 'model'")
    return OpenAICompatibleLLM(
        base_url=str(o.get("base_url", "https://api.openai.com/v1")),
        model=str(o["model"]),
        api_key=os.environ.get(str(o.get("api_key_env", "OPENAI_API_KEY"))),
        timeout_s=float(o.get("timeout_s", 20)),
        strict_schema=_bool(o.get("strict_schema"), False),
        send_temperature=_bool(o.get("send_temperature"), True),
        max_tokens_param=str(o.get("max_tokens_param", "max_completion_tokens")),
    )


def register(registry: AdapterRegistry) -> None:
    registry.register("llm", "openai_compatible", _factory)
