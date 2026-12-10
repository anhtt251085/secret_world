from __future__ import annotations

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal, Protocol, runtime_checkable


@dataclass(frozen=True)
class CheckoutRequest:
    order_id: uuid.UUID
    sku: str
    item_name: str
    amount_minor: int
    currency: str
    locale: str
    success_url: str
    cancel_url: str


@dataclass(frozen=True)
class CheckoutSession:
    provider_session_id: str
    url: str


@dataclass(frozen=True)
class PaymentEvent:
    """A verified, provider-neutral payment notification."""

    event_id: str  # provider event id (dedupe key)
    kind: Literal["paid", "refunded", "ignored"]
    order_id: uuid.UUID | None = None
    provider_txn_id: str | None = None
    amount_minor: int | None = None
    currency: str | None = None


class WebhookVerificationError(Exception):
    pass


@runtime_checkable
class PaymentProvider(Protocol):
    name: str

    async def create_checkout(self, request: CheckoutRequest) -> CheckoutSession: ...

    def parse_webhook(self, headers: Mapping[str, str], body: bytes) -> PaymentEvent:
        """Verify the signature and translate the payload. Raise WebhookVerificationError if invalid."""
        ...
