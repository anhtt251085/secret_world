"""Item catalogue: definitions (validated ItemManifest) and per-currency prices."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from tla_contracts import ItemManifest

from ...core.container import Container
from ...core.deps import get_container, get_locale
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from .models import ItemDefinition, Price

router = APIRouter(prefix="/v1/catalog", tags=["catalog"])


class CatalogService:
    """In-memory view of active item definitions (small; reloaded after seeding)."""

    def __init__(self, container: Container) -> None:
        self.container = container
        self.items: dict[str, ItemManifest] = {}
        self.prices: dict[str, dict[str, int]] = {}

    def get(self, sku: str) -> ItemManifest | None:
        return self.items.get(sku)

    def starters(self) -> list[ItemManifest]:
        return [m for m in self.items.values() if m.starter]

    async def reload(self) -> None:
        async with self.container.uow() as uow:
            defs = (
                await uow.session.scalars(select(ItemDefinition).where(ItemDefinition.status == "active"))
            ).all()
            prices = (await uow.session.scalars(select(Price))).all()
        self.items = {d.sku: ItemManifest.model_validate(d.manifest) for d in defs}
        self.prices = {}
        for p in prices:
            self.prices.setdefault(p.sku, {})[p.currency] = p.amount_minor

    async def seed(self, path: Path) -> int:
        data = json.loads(await asyncio.to_thread(path.read_text, encoding="utf-8"))
        version = data["catalog_version"]
        manifests = [ItemManifest.model_validate(i) for i in data["items"]]
        async with self.container.uow() as uow:
            for m in manifests:
                row = await uow.session.get(ItemDefinition, m.sku)
                dump = m.model_dump(mode="json")
                if row is None:
                    uow.session.add(
                        ItemDefinition(
                            sku=m.sku,
                            catalog_version=version,
                            slot=m.slot.value,
                            starter=m.starter,
                            manifest=dump,
                        )
                    )
                else:
                    row.catalog_version, row.slot, row.starter, row.manifest = (
                        version,
                        m.slot.value,
                        m.starter,
                        dump,
                    )
                await uow.session.flush()
                for currency, amount in m.prices.items():
                    price = await uow.session.get(Price, (m.sku, currency))
                    if price is None:
                        uow.session.add(Price(sku=m.sku, currency=currency, amount_minor=amount))
                    else:
                        price.amount_minor = amount
        await self.reload()
        return len(manifests)

    def present(self, m: ItemManifest, locale: str, currency: str) -> dict[str, Any]:
        name = getattr(m.name, locale, m.name.en)
        desc = getattr(m.description, locale, None) if m.description else None
        amount = self.prices.get(m.sku, {}).get(currency)
        return {
            "sku": m.sku,
            "slot": m.slot.value,
            "layer": m.layer.value,
            "name": name,
            "description": desc,
            "collection": m.collection,
            "starter": m.starter,
            "affordances": m.affordances,
            "compatible_family_ids": [f.value for f in m.compatible_family_ids],
            "price": None if m.starter or amount is None else {"currency": currency, "amount_minor": amount},
        }


@router.get("")
async def get_catalog(
    acc: Account = Depends(current_account),
    locale: str = Depends(get_locale),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    svc: CatalogService = c.service("catalog")
    market = c.settings.market_for_country(acc.country)
    currency = c.settings.markets[market].currency
    items = [svc.present(m, locale, currency) for m in sorted(svc.items.values(), key=lambda m: m.sku)]
    return {"market": market, "currency": currency, "items": items}


def _wire(c: Container) -> None:
    c.services["catalog"] = CatalogService(c)


async def _startup(c: Container) -> None:
    svc: CatalogService = c.service("catalog")
    if c.settings.auto_seed_catalog and c.settings.catalog_path.exists():
        await svc.seed(c.settings.catalog_path)
    else:
        await svc.reload()


module = Module(
    name="catalog",
    router=router,
    requires=("account",),
    wire=_wire,
    on_startup=_startup,
    models=("tla_api.modules.catalog.models",),
)
