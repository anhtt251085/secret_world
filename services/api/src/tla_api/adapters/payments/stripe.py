"""Stripe Checkout (web purchases). No SDK dependency: plain HTTPS + documented signature scheme.

Options (TLA_ADAPTER_OPTIONS__PAYMENTS_STRIPE__<KEY>):
  secret_key_env      env var with the API secret key (default STRIPE_SECRET_KEY)
  webhook_secret_env  env var with the endpoint signing secret (default STRIPE_WEBHOOK_SECRET)
  tolerance_s         signature timestamp tolerance (default 300)
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import uuid
from collections.abc import Callable, Mapping
from typing import Any

import httpx

from ...core.plugins import AdapterContext, AdapterRegistry
from ...ports.payments import CheckoutRequest, CheckoutSession, PaymentEvent, WebhookVerificationError

STRIPE_LOCALES = {"en": "en", "ja": "ja", "vi": "vi"}


class StripeProvider:
    name = "stripe"

    def __init__(
        self,
        *,
        secret_key: str | None,
        webhook_secret: str | None,
        tolerance_s: int = 300,
        transport: httpx.AsyncBaseTransport | None = None,
        now: Callable[[], float] = time.time,
    ) -> None:
        self.webhook_secret = webhook_secret
        self.tolerance_s = tolerance_s
        self._now = now
        self._client = httpx.AsyncClient(
            base_url="https://api.stripe.com/v1",
            headers={"Authorization": f"Bearer {secret_key}"} if secret_key else {},
            timeout=15.0,
            transport=transport,
        )

    async def create_checkout(self, request: CheckoutRequest) -> CheckoutSession:
        oid = str(request.order_id)
        form = {
            "mode": "payment",
            "success_url": request.success_url,
            "cancel_url": request.cancel_url,
            "client_reference_id": oid,
            "locale": STRIPE_LOCALES.get(request.locale, "auto"),
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": request.currency.lower(),
            "line_items[0][price_data][unit_amount]": str(request.amount_minor),
            "line_items[0][price_data][product_data][name]": request.item_name,
            "metadata[order_id]": oid,
            "metadata[sku]": request.sku,
            "payment_intent_data[metadata][order_id]": oid,
        }
        resp = await self._client.post(
            "/checkout/sessions", data=form, headers={"Idempotency-Key": f"checkout-{oid}"}
        )
        resp.raise_for_status()
        data = resp.json()
        return CheckoutSession(provider_session_id=data["id"], url=data["url"])

    def verify(self, header: str, body: bytes) -> None:
        if not self.webhook_secret:
            raise WebhookVerificationError("webhook secret not configured")
        parts: dict[str, list[str]] = {}
        for item in header.split(","):
            k, _, v = item.strip().partition("=")
            parts.setdefault(k, []).append(v)
        try:
            ts = int(parts["t"][0])
        except (KeyError, ValueError, IndexError) as e:
            raise WebhookVerificationError("missing timestamp") from e
        if abs(self._now() - ts) > self.tolerance_s:
            raise WebhookVerificationError("timestamp outside tolerance")
        expected = hmac.new(
            self.webhook_secret.encode(), f"{ts}.".encode() + body, hashlib.sha256
        ).hexdigest()
        if not any(hmac.compare_digest(expected, sig) for sig in parts.get("v1", [])):
            raise WebhookVerificationError("bad signature")

    def parse_webhook(self, headers: Mapping[str, str], body: bytes) -> PaymentEvent:
        self.verify(headers.get("stripe-signature", ""), body)
        try:
            event = json.loads(body)
            obj: dict[str, Any] = event["data"]["object"]
            etype = event["type"]
            meta = obj.get("metadata") or {}
            order_id = uuid.UUID(meta["order_id"]) if meta.get("order_id") else None
            currency = (obj.get("currency") or "").upper() or None
            if etype == "checkout.session.completed" and obj.get("payment_status") == "paid":
                return PaymentEvent(
                    event["id"],
                    "paid",
                    order_id,
                    obj.get("payment_intent"),
                    obj.get("amount_total"),
                    currency,
                )
            if etype == "charge.refunded":
                return PaymentEvent(
                    event["id"],
                    "refunded",
                    order_id,
                    obj.get("payment_intent"),
                    obj.get("amount_refunded"),
                    currency,
                )
            return PaymentEvent(event["id"], "ignored")
        except (KeyError, ValueError, TypeError) as e:
            raise WebhookVerificationError("malformed payload") from e


def _factory(ctx: AdapterContext) -> StripeProvider:
    o = ctx.options
    return StripeProvider(
        secret_key=os.environ.get(str(o.get("secret_key_env", "STRIPE_SECRET_KEY"))),
        webhook_secret=os.environ.get(str(o.get("webhook_secret_env", "STRIPE_WEBHOOK_SECRET"))),
        tolerance_s=int(o.get("tolerance_s", 300)),
    )


def register(registry: AdapterRegistry) -> None:
    registry.register("payments", "stripe", _factory)
