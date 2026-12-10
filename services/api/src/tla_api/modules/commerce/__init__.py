"""Checkout, verified provider webhooks, append-only ledger. Entitlements are granted via events."""

from __future__ import annotations

import logging
import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from ...core.container import Container
from ...core.deps import get_container, get_locale
from ...core.errors import AppError, Conflict, NotFound
from ...core.events import DomainEvent, UnitOfWork
from ...core.idempotency import run_idempotent
from ...core.module import Module
from ...ports.payments import CheckoutRequest, PaymentEvent, WebhookVerificationError
from ..account.deps import current_account
from ..account.models import Account
from ..inventory.models import Entitlement
from .models import LedgerEntry, Order, ProcessedWebhook

log = logging.getLogger(__name__)
router = APIRouter(tags=["commerce"])


class CheckoutIn(BaseModel):
    sku: str
    idempotency_key: str = Field(min_length=8, max_length=128)
    success_url: str = "http://localhost:5173/shop/success"
    cancel_url: str = "http://localhost:5173/shop/cancel"


def _order_out(o: Order) -> dict[str, Any]:
    return {
        "id": str(o.id),
        "sku": o.sku,
        "market": o.market,
        "currency": o.currency,
        "amount_minor": o.amount_minor,
        "status": o.status,
        "provider": o.provider,
        "created_at": o.created_at.isoformat(),
    }


@router.post("/v1/checkout")
async def checkout(
    body: CheckoutIn,
    acc: Account = Depends(current_account),
    locale: str = Depends(get_locale),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    catalog = c.service("catalog")
    market = c.settings.market_for_country(acc.country)
    mcfg = c.settings.markets[market]
    item = catalog.get(body.sku)
    amount = catalog.prices.get(body.sku, {}).get(mcfg.currency) if item else None
    if item is None or item.starter or amount is None:
        raise AppError("not_for_sale", 422, sku=body.sku)
    provider = c.payment_provider(mcfg.payment_provider)
    async with c.uow() as uow:
        owned = await uow.session.scalar(
            select(Entitlement.id).where(
                Entitlement.owner_id == acc.id, Entitlement.sku == body.sku, Entitlement.revoked_at.is_(None)
            )
        )
        if owned is not None:
            raise Conflict("already_owned")

        async def run() -> dict[str, Any]:
            order = Order(
                account_id=acc.id,
                sku=body.sku,
                market=market,
                currency=mcfg.currency,
                amount_minor=amount,
                provider=provider.name,
                created_at=uow.now,
                updated_at=uow.now,
            )
            uow.session.add(order)
            await uow.session.flush()
            session = await provider.create_checkout(
                CheckoutRequest(
                    order_id=order.id,
                    sku=body.sku,
                    item_name=getattr(item.name, locale, item.name.en),
                    amount_minor=amount,
                    currency=mcfg.currency,
                    locale=locale,
                    success_url=body.success_url,
                    cancel_url=body.cancel_url,
                )
            )
            order.provider_session_id = session.provider_session_id
            return {"order": _order_out(order), "checkout_url": session.url}

        resp, replayed = await run_idempotent(uow, "checkout", acc.id, body.idempotency_key, run)
    return {**resp, "replayed": replayed}


@router.get("/v1/orders")
async def list_orders(acc: Account = Depends(current_account), c: Container = Depends(get_container)):
    async with c.uow() as uow:
        rows = (
            await uow.session.scalars(
                select(Order).where(Order.account_id == acc.id).order_by(Order.created_at.desc())
            )
        ).all()
    return {"items": [_order_out(o) for o in rows]}


async def process_payment_event(uow: UnitOfWork, provider: str, ev: PaymentEvent) -> str:
    """Idempotent and order-safe: duplicates, replays and out-of-order refunds are harmless."""
    seen = await uow.session.scalar(
        select(ProcessedWebhook).where(
            ProcessedWebhook.provider == provider, ProcessedWebhook.event_id == ev.event_id
        )
    )
    if seen is not None:
        return "duplicate"
    record = ProcessedWebhook(provider=provider, event_id=ev.event_id, outcome="pending", received_at=uow.now)
    uow.session.add(record)
    await uow.session.flush()
    outcome = await _apply(uow, provider, ev)
    record.outcome = outcome
    return outcome


async def _apply(uow: UnitOfWork, provider: str, ev: PaymentEvent) -> str:
    if ev.kind == "ignored":
        return "ignored"
    order = await uow.session.get(Order, ev.order_id, with_for_update=True) if ev.order_id else None
    if order is None and ev.provider_txn_id:
        order = await uow.session.scalar(select(Order).where(Order.provider_txn_id == ev.provider_txn_id))
    if order is None or order.provider != provider:
        log.warning("payment event %s for unknown order", ev.event_id)
        return "unknown_order"
    if ev.kind == "paid":
        if order.status != "pending":
            return "already_" + order.status
        if ev.amount_minor != order.amount_minor or (ev.currency or "").upper() != order.currency:
            log.error("amount mismatch on order %s", order.id)
            return "amount_mismatch"
        order.status, order.provider_txn_id, order.updated_at = "paid", ev.provider_txn_id, uow.now
        uow.session.add(
            LedgerEntry(
                order_id=order.id,
                kind="charge",
                amount_minor=order.amount_minor,
                currency=order.currency,
                provider=provider,
                provider_event_id=ev.event_id,
                created_at=uow.now,
            )
        )
        await uow.session.flush()
        await uow.publish(
            DomainEvent(
                "order.paid",
                order.account_id,
                owner_id=order.account_id,
                payload={"order_id": str(order.id), "account_id": str(order.account_id), "sku": order.sku},
            )
        )
        return "paid"
    if ev.kind == "refunded":
        if order.status != "paid":
            return "refund_ignored_" + order.status
        order.status, order.updated_at = "refunded", uow.now
        uow.session.add(
            LedgerEntry(
                order_id=order.id,
                kind="refund",
                amount_minor=-order.amount_minor,
                currency=order.currency,
                provider=provider,
                provider_event_id=ev.event_id,
                created_at=uow.now,
            )
        )
        await uow.session.flush()
        await uow.publish(
            DomainEvent(
                "order.refunded",
                order.account_id,
                owner_id=order.account_id,
                payload={"order_id": str(order.id), "account_id": str(order.account_id), "sku": order.sku},
            )
        )
        return "refunded"
    return "ignored"


@router.post("/v1/webhooks/{provider}")
async def webhook(provider: str, request: Request, c: Container = Depends(get_container)) -> dict[str, str]:
    if provider not in c.payments:
        raise NotFound("provider")
    body = await request.body()
    try:
        ev = c.payments[provider].parse_webhook(request.headers, body)
    except WebhookVerificationError as e:
        raise AppError("webhook_invalid", 400) from e
    async with c.uow() as uow:
        outcome = await process_payment_event(uow, provider, ev)
    return {"status": outcome}


dev_router = APIRouter(prefix="/v1/dev/payments", tags=["dev"])


@dev_router.post("/fake/{order_id}/{action}")
async def dev_fake_payment(
    order_id: uuid.UUID,
    action: Literal["pay", "refund"],
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> dict[str, str]:
    """Simulate the fake provider calling our webhook (dev/test only)."""
    if c.settings.env == "prod" or "fake" not in c.payments:
        raise NotFound("route")
    async with c.uow() as uow:
        order = await uow.session.get(Order, order_id)
        if order is None or order.account_id != acc.id or order.provider != "fake":
            raise NotFound("order")
        body, headers = c.payments["fake"].build_webhook(
            kind="paid" if action == "pay" else "refunded",
            order_id=order.id,
            amount_minor=order.amount_minor,
            currency=order.currency,
        )
    ev = c.payments["fake"].parse_webhook(headers, body)
    async with c.uow() as uow:
        return {"status": await process_payment_event(uow, "fake", ev)}


router.include_router(dev_router)


async def _export(uow: UnitOfWork, acc: Any) -> list[dict[str, Any]]:
    rows = await uow.session.scalars(select(Order).where(Order.account_id == acc.id))
    return [_order_out(o) for o in rows.all()]


module = Module(
    name="commerce",
    router=router,
    requires=("account", "catalog", "inventory"),
    export=_export,
    models=("tla_api.modules.commerce.models",),
)
