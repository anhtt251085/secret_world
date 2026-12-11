"""Personal rooms: layout of owned furniture/activity items, and the simulation's world view."""

from __future__ import annotations

import math
import uuid
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from tla_behavior import World, WorldObject
from tla_contracts import PLACEABLE_SLOTS, Slot

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, Conflict, NotFound
from ...core.events import DomainEvent, PublishedEvent, UnitOfWork
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from ..characters.service import get_owned
from ..inventory.models import Entitlement
from .models import PlacedItem, Room

router = APIRouter(tags=["rooms"])


class Placement(BaseModel):
    entitlement_id: uuid.UUID
    x: float
    z: float
    rotation_deg: float = Field(default=0.0, ge=-360, le=360)


DEFAULT_ENVIRONMENT = "env_cozy_room"


class EnvironmentIn(BaseModel):
    sku: str = Field(description="Catalog SKU of an owned item in the 'environment' slot")


class LayoutIn(BaseModel):
    layout_version: int
    items: list[Placement] = Field(max_length=64)


class RoomsService:
    def __init__(self, c: Container) -> None:
        self.c = c

    async def get_or_create(self, uow: UnitOfWork, character_id: uuid.UUID, owner_id: uuid.UUID) -> Room:
        room = await uow.session.scalar(select(Room).where(Room.character_id == character_id))
        if room is None:
            room = Room(character_id=character_id, owner_id=owner_id)
            uow.session.add(room)
            await uow.session.flush()
        return room

    async def placed(self, uow: UnitOfWork, room_id: uuid.UUID) -> list[PlacedItem]:
        rows = await uow.session.scalars(
            select(PlacedItem).where(PlacedItem.room_id == room_id).order_by(PlacedItem.sku)
        )
        return list(rows.all())

    async def world_objects(self, uow: UnitOfWork, character_id: uuid.UUID) -> tuple[WorldObject, ...]:
        room = await uow.session.scalar(select(Room).where(Room.character_id == character_id))
        if room is None:
            return ()
        catalog = self.c.service("catalog")
        objs = []
        for p in await self.placed(uow, room.id):
            item = catalog.get(p.sku)
            if item and item.affordances:
                objs.append(
                    WorldObject(id=str(p.id), affordances=frozenset(item.affordances), position=(p.x, p.z))
                )
        return tuple(objs)

    async def world_for(self, uow: UnitOfWork, character_id: uuid.UUID, utc_offset_minutes: int) -> World:
        return World(
            objects=await self.world_objects(uow, character_id), utc_offset_minutes=utc_offset_minutes
        )

    async def present(self, uow: UnitOfWork, room: Room) -> dict[str, Any]:
        return {
            "id": str(room.id),
            "character_id": str(room.character_id),
            "layout_version": room.layout_version,
            "size_m": [room.width_m, room.depth_m],
            "environment": room.environment_sku or DEFAULT_ENVIRONMENT,
            "items": [
                {
                    "id": str(p.id),
                    "entitlement_id": str(p.entitlement_id),
                    "sku": p.sku,
                    "x": p.x,
                    "z": p.z,
                    "rotation_deg": p.rotation_deg,
                }
                for p in await self.placed(uow, room.id)
            ],
        }


def validate_layout(room: Room, placements: list[tuple[Placement, float]]) -> None:
    """Bounds and non-overlap checks (circle footprints, room centred at the origin)."""
    half_w, half_d = room.width_m / 2, room.depth_m / 2
    for p, r in placements:
        if abs(p.x) + r > half_w or abs(p.z) + r > half_d:
            raise AppError("layout_out_of_bounds", 422)
    for i, (a, ra) in enumerate(placements):
        for b, rb in placements[i + 1 :]:
            if math.hypot(a.x - b.x, a.z - b.z) < ra + rb - 1e-6:
                raise AppError("layout_overlap", 422)


async def _owned_room(uow: UnitOfWork, owner_id: uuid.UUID, room_id: uuid.UUID, lock: bool = False) -> Room:
    room = await uow.session.get(Room, room_id, with_for_update=lock)
    if room is None or room.owner_id != owner_id:
        raise NotFound("room")
    return room


@router.get("/v1/characters/{character_id}/room")
async def get_character_room(
    character_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
):
    svc: RoomsService = c.service("rooms")
    async with c.uow() as uow:
        ch = await get_owned(uow, acc.id, character_id)
        return await svc.present(uow, await svc.get_or_create(uow, ch.id, acc.id))


@router.get("/v1/rooms/{room_id}")
async def get_room(
    room_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
):
    async with c.uow() as uow:
        return await c.service("rooms").present(uow, await _owned_room(uow, acc.id, room_id))


@router.put("/v1/rooms/{room_id}/layout")
async def put_layout(
    room_id: uuid.UUID,
    body: LayoutIn,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    svc: RoomsService = c.service("rooms")
    catalog = c.service("catalog")
    async with c.uow() as uow:
        room = await _owned_room(uow, acc.id, room_id, lock=True)
        if room.layout_version != body.layout_version:
            raise Conflict("version_conflict", current=room.layout_version)
        if len({p.entitlement_id for p in body.items}) != len(body.items):
            raise AppError("layout_duplicate_item", 422)
        checked: list[tuple[Placement, float]] = []
        skus: dict[uuid.UUID, str] = {}
        for p in body.items:
            ent = await uow.session.get(Entitlement, p.entitlement_id)
            if ent is None or ent.owner_id != acc.id or ent.revoked_at is not None:
                raise NotFound("entitlement")
            item = catalog.get(ent.sku)
            if item is None or item.slot not in PLACEABLE_SLOTS:
                raise AppError("item_not_placeable", 422, sku=ent.sku)
            checked.append((p, item.footprint_radius_m))
            skus[p.entitlement_id] = ent.sku
        validate_layout(room, checked)
        await uow.session.execute(delete(PlacedItem).where(PlacedItem.room_id == room.id))
        await uow.session.flush()
        for p, _ in checked:
            uow.session.add(
                PlacedItem(
                    room_id=room.id,
                    entitlement_id=p.entitlement_id,
                    sku=skus[p.entitlement_id],
                    x=p.x,
                    z=p.z,
                    rotation_deg=p.rotation_deg,
                )
            )
        room.layout_version += 1
        await uow.session.flush()
        await uow.publish(
            DomainEvent(
                "room.layout_changed",
                room.character_id,
                owner_id=acc.id,
                payload={"room_id": str(room.id), "layout_version": room.layout_version},
            )
        )
        return await svc.present(uow, room)


@router.put("/v1/rooms/{room_id}/environment")
async def put_environment(
    room_id: uuid.UUID,
    body: EnvironmentIn,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    """Switch the room's environment to one the owner has (starter or purchased)."""
    item = c.service("catalog").get(body.sku)
    if item is None or item.slot != Slot.environment:
        raise AppError("not_an_environment", 422, sku=body.sku)
    async with c.uow() as uow:
        room = await _owned_room(uow, acc.id, room_id, lock=True)
        owned = await uow.session.scalar(
            select(Entitlement.id).where(
                Entitlement.owner_id == acc.id,
                Entitlement.sku == body.sku,
                Entitlement.revoked_at.is_(None),
            )
        )
        if owned is None and body.sku != DEFAULT_ENVIRONMENT:
            raise AppError("environment_not_owned", 403, sku=body.sku)
        room.environment_sku = body.sku
        await uow.session.flush()
        await uow.publish(
            DomainEvent(
                "room.environment_changed",
                room.character_id,
                owner_id=acc.id,
                payload={"room_id": str(room.id), "environment": body.sku},
            )
        )
        return await c.service("rooms").present(uow, room)


def _wire(c: Container) -> None:
    svc = RoomsService(c)
    c.services["rooms"] = svc

    async def on_character_created(uow: UnitOfWork, ev: PublishedEvent) -> None:
        assert ev.owner_id is not None
        await svc.get_or_create(uow, ev.entity_id, ev.owner_id)

    async def on_item_granted(uow: UnitOfWork, ev: PublishedEvent) -> None:
        """Auto-place starter furniture at its default position."""
        p = ev.payload
        if p.get("origin_type") != "starter" or not p.get("character_id"):
            return
        item = c.service("catalog").get(p["sku"])
        if item is None or item.slot not in PLACEABLE_SLOTS or item.default_position is None:
            return
        assert ev.owner_id is not None
        room = await svc.get_or_create(uow, uuid.UUID(p["character_id"]), ev.owner_id)
        x, z = item.default_position
        uow.session.add(
            PlacedItem(room_id=room.id, entitlement_id=uuid.UUID(p["entitlement_id"]), sku=item.sku, x=x, z=z)
        )
        await uow.session.flush()

    async def on_item_revoked(uow: UnitOfWork, ev: PublishedEvent) -> None:
        ent_id = uuid.UUID(ev.payload["entitlement_id"])
        placed = await uow.session.scalar(select(PlacedItem).where(PlacedItem.entitlement_id == ent_id))
        if placed is None:
            return
        room = await uow.session.get(Room, placed.room_id)
        await uow.session.delete(placed)
        assert room is not None
        room.layout_version += 1
        await uow.session.flush()
        await uow.publish(
            DomainEvent(
                "room.layout_changed",
                room.character_id,
                owner_id=room.owner_id,
                payload={
                    "room_id": str(room.id),
                    "layout_version": room.layout_version,
                    "reason": "item_revoked",
                },
            )
        )

    c.bus.subscribe("character.created", on_character_created)
    c.bus.subscribe("item.granted", on_item_granted)
    c.bus.subscribe("item.revoked", on_item_revoked)


module = Module(
    name="rooms",
    router=router,
    requires=("characters", "catalog", "inventory"),
    wire=_wire,
    models=("tla_api.modules.rooms.models",),
)
