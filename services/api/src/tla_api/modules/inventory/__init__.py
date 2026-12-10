"""Entitlements (ownership) and equipment (what a character wears)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import delete, select
from tla_contracts import WEARABLE_SLOTS, Slot

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, NotFound
from ...core.events import DomainEvent, PublishedEvent, UnitOfWork
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from ..characters.service import get_owned
from .models import Entitlement, Equipment
from .service import active_entitlements, grant, revoke

router = APIRouter(tags=["inventory"])


class EquipIn(BaseModel):
    entitlement_id: uuid.UUID | None


def _ent_out(e: Entitlement) -> dict[str, Any]:
    return {
        "id": str(e.id),
        "sku": e.sku,
        "origin_type": e.origin_type,
        "granted_at": e.granted_at.isoformat(),
    }


@router.get("/v1/inventory")
async def get_inventory(acc: Account = Depends(current_account), c: Container = Depends(get_container)):
    async with c.uow() as uow:
        return {"items": [_ent_out(e) for e in await active_entitlements(uow, acc.id)]}


async def equipment_of(uow: UnitOfWork, character_id: uuid.UUID) -> dict[str, dict[str, str]]:
    rows = (
        await uow.session.execute(
            select(Equipment.slot, Entitlement.id, Entitlement.sku)
            .join(Entitlement, Entitlement.id == Equipment.entitlement_id)
            .where(Equipment.character_id == character_id)
        )
    ).all()
    return {slot: {"entitlement_id": str(eid), "sku": sku} for slot, eid, sku in rows}


@router.get("/v1/characters/{character_id}/equipment")
async def get_equipment(
    character_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
):
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        return {"slots": await equipment_of(uow, character_id)}


@router.put("/v1/characters/{character_id}/equipment/{slot}")
async def put_equipment(
    character_id: uuid.UUID,
    slot: Slot,
    body: EquipIn,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    if slot not in WEARABLE_SLOTS:
        raise AppError("slot_not_wearable", 422, slot=slot.value)
    catalog = c.service("catalog")
    async with c.uow() as uow:
        ch = await get_owned(uow, acc.id, character_id, lock=True)
        if body.entitlement_id is None:
            await uow.session.execute(
                delete(Equipment).where(Equipment.character_id == ch.id, Equipment.slot == slot.value)
            )
            sku = None
        else:
            ent = await uow.session.get(Entitlement, body.entitlement_id)
            if ent is None or ent.owner_id != acc.id or ent.revoked_at is not None:
                raise NotFound("entitlement")
            item = catalog.get(ent.sku)
            if item is None or item.slot != slot:
                raise AppError("item_slot_mismatch", 422, slot=slot.value)
            if ch.family_id not in {f.value for f in item.compatible_family_ids}:
                raise AppError("item_incompatible", 422)
            row = await uow.session.get(Equipment, (ch.id, slot.value))
            if row is None:
                uow.session.add(
                    Equipment(character_id=ch.id, slot=slot.value, entitlement_id=ent.id, updated_at=uow.now)
                )
            else:
                row.entitlement_id, row.updated_at = ent.id, uow.now
            sku = ent.sku
        await uow.publish(
            DomainEvent(
                "equipment.changed",
                ch.id,
                owner_id=acc.id,
                payload={
                    "slot": slot.value,
                    "sku": sku,
                    "entitlement_id": str(body.entitlement_id) if body.entitlement_id else None,
                },
            )
        )
        return {"slots": await equipment_of(uow, ch.id)}


# -- event handlers -------------------------------------------------------------------------


def _wire(c: Container) -> None:
    async def on_character_created(uow: UnitOfWork, ev: PublishedEvent) -> None:
        owner = ev.owner_id
        assert owner is not None
        family = ev.payload.get("family_id")
        for item in c.service("catalog").starters():
            ent = await grant(
                uow,
                owner_id=owner,
                sku=item.sku,
                origin_type="starter",
                grant_key=f"starter:{owner}:{item.sku}",
                character_id=ev.entity_id,
            )
            if (
                item.slot in WEARABLE_SLOTS
                and family in {f.value for f in item.compatible_family_ids}  # a cat doesn't wear the tee
                and await uow.session.get(Equipment, (ev.entity_id, item.slot.value)) is None
            ):
                uow.session.add(
                    Equipment(
                        character_id=ev.entity_id,
                        slot=item.slot.value,
                        entitlement_id=ent.id,
                        updated_at=uow.now,
                    )
                )

    async def on_order_paid(uow: UnitOfWork, ev: PublishedEvent) -> None:
        p = ev.payload
        await grant(
            uow,
            owner_id=uuid.UUID(p["account_id"]),
            sku=p["sku"],
            origin_type="purchase",
            grant_key=f"order:{p['order_id']}",
            order_id=uuid.UUID(p["order_id"]),
        )

    async def on_order_refunded(uow: UnitOfWork, ev: PublishedEvent) -> None:
        ents = (
            await uow.session.scalars(
                select(Entitlement).where(Entitlement.origin_order_id == uuid.UUID(ev.payload["order_id"]))
            )
        ).all()
        for ent in ents:
            await revoke(uow, ent, reason="refund")

    async def on_account_deleted(uow: UnitOfWork, ev: PublishedEvent) -> None:
        await uow.session.execute(
            delete(Entitlement).where(Entitlement.owner_id == uuid.UUID(ev.payload["account_id"]))
        )

    c.bus.subscribe("character.created", on_character_created)
    c.bus.subscribe("order.paid", on_order_paid)
    c.bus.subscribe("order.refunded", on_order_refunded)
    c.bus.subscribe("account.deletion_requested", on_account_deleted)


async def _export(uow: UnitOfWork, acc: Any) -> list[dict[str, Any]]:
    return [_ent_out(e) for e in await active_entitlements(uow, acc.id)]


module = Module(
    name="inventory",
    router=router,
    requires=("account", "characters", "catalog"),
    wire=_wire,
    export=_export,
    models=("tla_api.modules.inventory.models",),
)
