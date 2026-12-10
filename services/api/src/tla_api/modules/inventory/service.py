from __future__ import annotations

import uuid

from sqlalchemy import delete, select

from ...core.events import DomainEvent, UnitOfWork
from .models import Entitlement, Equipment


async def grant(
    uow: UnitOfWork,
    *,
    owner_id: uuid.UUID,
    sku: str,
    origin_type: str,
    grant_key: str,
    order_id: uuid.UUID | None = None,
    character_id: uuid.UUID | None = None,
) -> Entitlement:
    """Idempotent: the same grant_key always yields the same entitlement and one event."""
    existing = await uow.session.scalar(select(Entitlement).where(Entitlement.grant_key == grant_key))
    if existing is not None:
        return existing
    ent = Entitlement(
        owner_id=owner_id,
        sku=sku,
        origin_type=origin_type,
        origin_order_id=order_id,
        grant_key=grant_key,
        granted_at=uow.now,
    )
    uow.session.add(ent)
    await uow.session.flush()
    await uow.publish(
        DomainEvent(
            "item.granted",
            owner_id,
            owner_id=owner_id,
            payload={
                "entitlement_id": str(ent.id),
                "sku": sku,
                "origin_type": origin_type,
                "character_id": str(character_id) if character_id else None,
            },
        )
    )
    return ent


async def revoke(uow: UnitOfWork, ent: Entitlement, reason: str) -> None:
    if ent.revoked_at is not None:
        return
    ent.revoked_at = uow.now
    equipped = (await uow.session.scalars(select(Equipment).where(Equipment.entitlement_id == ent.id))).all()
    await uow.session.execute(delete(Equipment).where(Equipment.entitlement_id == ent.id))
    for eq in equipped:
        await uow.publish(
            DomainEvent(
                "equipment.changed",
                eq.character_id,
                owner_id=ent.owner_id,
                payload={"slot": eq.slot, "entitlement_id": None, "sku": None, "reason": reason},
            )
        )
    await uow.publish(
        DomainEvent(
            "item.revoked",
            ent.owner_id,
            owner_id=ent.owner_id,
            payload={"entitlement_id": str(ent.id), "sku": ent.sku, "reason": reason},
        )
    )


async def active_entitlements(uow: UnitOfWork, owner_id: uuid.UUID) -> list[Entitlement]:
    rows = await uow.session.scalars(
        select(Entitlement).where(Entitlement.owner_id == owner_id, Entitlement.revoked_at.is_(None))
    )
    return list(rows.all())
