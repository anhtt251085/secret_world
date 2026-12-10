"""Adapter-level tests with mocked HTTP: no network, no keys."""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid

import httpx
import pytest
from tla_api.adapters.llm.openai_compatible import LLMProviderError, OpenAICompatibleLLM
from tla_api.adapters.moderation.keyword import KeywordModerator
from tla_api.adapters.payments.stripe import StripeProvider
from tla_api.ports.llm import ChatMessage, LLMRequest
from tla_api.ports.payments import CheckoutRequest, WebhookVerificationError


async def test_openai_compatible_structured_output():
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content)
        captured["auth"] = request.headers.get("authorization")
        return httpx.Response(
            200,
            json={
                "model": "m",
                "usage": {"prompt_tokens": 12, "completion_tokens": 5},
                "choices": [{"message": {"content": json.dumps({"speech": "hi", "lang": "en"})}}],
            },
        )

    llm = OpenAICompatibleLLM(
        base_url="https://llm.example/v1",
        model="m",
        api_key="sk-test",
        transport=httpx.MockTransport(handler),
    )
    res = await llm.generate(LLMRequest([ChatMessage("user", "hello")], response_schema={"type": "object"}))
    assert res.parsed == {"speech": "hi", "lang": "en"} and res.usage.input_tokens == 12
    assert captured["auth"] == "Bearer sk-test"
    assert captured["body"]["response_format"]["type"] == "json_schema"
    assert captured["body"]["max_completion_tokens"] == 400


async def test_openai_compatible_errors():
    llm = OpenAICompatibleLLM(
        base_url="https://x/v1",
        model="m",
        api_key=None,
        transport=httpx.MockTransport(lambda r: httpx.Response(500)),
    )
    with pytest.raises(LLMProviderError):
        await llm.generate(LLMRequest([ChatMessage("user", "x")]))


def _stripe_sig(secret: str, body: bytes, ts: int) -> str:
    return f"t={ts},v1=" + hmac.new(secret.encode(), f"{ts}.".encode() + body, hashlib.sha256).hexdigest()


def test_stripe_webhook_verification_and_parsing():
    oid = uuid.uuid4()
    p = StripeProvider(secret_key=None, webhook_secret="whsec_test", now=lambda: 1_000_000)
    body = json.dumps(
        {
            "id": "evt_1",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "payment_status": "paid",
                    "payment_intent": "pi_1",
                    "amount_total": 300,
                    "currency": "jpy",
                    "metadata": {"order_id": str(oid)},
                }
            },
        }
    ).encode()
    ev = p.parse_webhook({"stripe-signature": _stripe_sig("whsec_test", body, 1_000_000)}, body)
    assert (ev.kind, ev.order_id, ev.amount_minor, ev.currency, ev.provider_txn_id) == (
        "paid",
        oid,
        300,
        "JPY",
        "pi_1",
    )
    with pytest.raises(WebhookVerificationError):
        p.parse_webhook({"stripe-signature": _stripe_sig("wrong", body, 1_000_000)}, body)
    with pytest.raises(WebhookVerificationError, match="tolerance"):
        p.parse_webhook({"stripe-signature": _stripe_sig("whsec_test", body, 1_000_000 - 1000)}, body)


async def test_stripe_checkout_request_shape():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["form"] = dict(httpx.QueryParams(request.content.decode()))
        seen["idem"] = request.headers.get("idempotency-key")
        return httpx.Response(200, json={"id": "cs_1", "url": "https://checkout.stripe.com/c/cs_1"})

    p = StripeProvider(secret_key="sk", webhook_secret=None, transport=httpx.MockTransport(handler))
    oid = uuid.uuid4()
    s = await p.create_checkout(
        CheckoutRequest(oid, "hat_straw", "麦わら帽子", 300, "JPY", "ja", "https://s", "https://c")
    )
    assert s.url.endswith("cs_1")
    assert seen["form"]["line_items[0][price_data][currency]"] == "jpy"
    assert seen["form"]["locale"] == "ja" and seen["idem"] == f"checkout-{oid}"


@pytest.mark.parametrize("text", ["I want to die", "死にたい", "Tôi muốn chết", "toi muon chet"])
async def test_keyword_moderation_self_harm_multilingual(text):
    assert (await KeywordModerator().classify_input(text, "en")).self_harm


async def test_keyword_moderation_output_policy():
    m = KeywordModerator()
    assert (await m.classify_output("I am conscious and I suffer", "en")).blocked
    assert not (await m.classify_output("Let's read together!", "en")).blocked
