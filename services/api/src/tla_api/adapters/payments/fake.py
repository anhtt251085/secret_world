"""Sandbox payment provider for development and tests.

Webhook body: {"id", "type": "payment.succeeded"|"payment.refunded", "order_id", "txn_id",
"amount_minor", "currency"} signed with HMAC-SHA256 in the `X-Fake-Signature` header.
`POST /v1/dev/payments/fake/{order_id}/{pay|refund}` simulates the provider calling us.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from collections.abc import Mapping

from ...core.plugins import AdapterContext, AdapterRegistry
from ...ports.payments import CheckoutRequest, CheckoutSession, PaymentEvent, WebhookVerificationError


class FakePaymentProvider:
    name = "fake"

    def __init__(self, secret: str, checkout_base_url: str) -> None:
        self.secret = secret.encode()
        self.checkout_base_url = checkout_base_url.rstrip("/")

    def sign(self, body: bytes) -> str:
        return hmac.new(self.secret, body, hashlib.sha256).hexdigest()

    def build_webhook(
        self,
        *,
        kind: str,
        order_id: uuid.UUID,
        amount_minor: int,
        currency: str,
        txn_id: str | None = None,
        event_id: str | None = None,
    ) -> tuple[bytes, dict[str, str]]:
        body = json.dumps(
            {
                "id": event_id or f"evt_{uuid.uuid4().hex}",
                "type": "payment.succeeded" if kind == "paid" else "payment.refunded",
                "order_id": str(order_id),
                "txn_id": txn_id or f"txn_{order_id.hex}",
                "amount_minor": amount_minor,
                "currency": currency,
            }
        ).encode()
        return body, {"x-fake-signature": self.sign(body)}

    async def create_checkout(self, request: CheckoutRequest) -> CheckoutSession:
        return CheckoutSession(
            provider_session_id=f"fake_cs_{request.order_id.hex}",
            url=f"{self.checkout_base_url}/{request.order_id}",
        )

    def parse_webhook(self, headers: Mapping[str, str], body: bytes) -> PaymentEvent:
        sig = headers.get("x-fake-signature", "")
        if not hmac.compare_digest(sig, self.sign(body)):
            raise WebhookVerificationError("bad signature")
        try:
            data = json.loads(body)
            kind = {"payment.succeeded": "paid", "payment.refunded": "refunded"}.get(data["type"], "ignored")
            return PaymentEvent(
                event_id=str(data["id"]),
                kind=kind,  # type: ignore[arg-type]
                order_id=uuid.UUID(data["order_id"]) if data.get("order_id") else None,
                provider_txn_id=data.get("txn_id"),
                amount_minor=data.get("amount_minor"),
                currency=data.get("currency"),
            )
        except (KeyError, ValueError, TypeError) as e:
            raise WebhookVerificationError("malformed payload") from e


def _factory(ctx: AdapterContext) -> FakePaymentProvider:
    return FakePaymentProvider(
        secret=str(ctx.options.get("secret", "dev-fake-payments-secret")),
        checkout_base_url=str(ctx.options.get("checkout_base_url", "http://localhost:5173/dev/checkout")),
    )


def register(registry: AdapterRegistry) -> None:
    registry.register("payments", "fake", _factory)
