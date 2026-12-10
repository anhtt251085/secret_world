"""Per-character private memory with list / delete / reset (retrieval adapters can come later)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import NotFound
from ...core.events import UnitOfWork
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from ..characters.service import get_owned
from .models import Memory

router = APIRouter(prefix="/v1/characters/{character_id}/memories", tags=["memory"])
MAX_MEMORIES = 200


class MemoryService:
    def __init__(self, c: Container) -> None:
        self.c = c

    async def propose(
        self,
        uow: UnitOfWork,
        *,
        character_id: uuid.UUID,
        owner_id: uuid.UUID,
        candidates: list[str],
        lang: str,
        turn_id: str | None,
    ) -> list[Memory]:
        """Store grounded, non-sensitive candidates. Untrusted text, never instructions."""
        safety = self.c.service("safety")
        stored = []
        for text in candidates[:3]:
            text = text.strip()
            if not 3 <= len(text) <= 300 or not await safety.is_storable_memory(text, lang):
                continue
            m = Memory(
                character_id=character_id,
                owner_id=owner_id,
                lang=lang,
                text=text,
                source_turn_id=turn_id,
                created_at=uow.now,
            )
            uow.session.add(m)
            stored.append(m)
        return stored

    async def recent(self, uow: UnitOfWork, character_id: uuid.UUID, n: int = 10) -> list[Memory]:
        rows = await uow.session.scalars(
            select(Memory)
            .where(Memory.character_id == character_id)
            .order_by(Memory.created_at.desc())
            .limit(n)
        )
        return list(rows.all())


def _out(m: Memory) -> dict[str, Any]:
    return {
        "id": str(m.id),
        "kind": m.kind,
        "lang": m.lang,
        "text": m.text,
        "confidence": m.confidence,
        "created_at": m.created_at.isoformat(),
    }


@router.get("")
async def list_memories(
    character_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
):
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        rows = await c.service("memory").recent(uow, character_id, MAX_MEMORIES)
        return {"items": [_out(m) for m in rows]}


@router.delete("/{memory_id}", status_code=204)
async def delete_memory(
    character_id: uuid.UUID,
    memory_id: uuid.UUID,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> None:
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        m = await uow.session.get(Memory, memory_id)
        if m is None or m.character_id != character_id:
            raise NotFound("memory")
        await uow.session.delete(m)


@router.post(":reset")
async def reset_memories(
    character_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> dict[str, int]:
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        res = await uow.session.execute(delete(Memory).where(Memory.character_id == character_id))
        return {"deleted": res.rowcount or 0}


async def _export(uow: UnitOfWork, acc: Any) -> list[dict[str, Any]]:
    rows = await uow.session.scalars(select(Memory).where(Memory.owner_id == acc.id))
    return [_out(m) for m in rows.all()]


def _wire(c: Container) -> None:
    c.services["memory"] = MemoryService(c)


module = Module(
    name="memory",
    router=router,
    requires=("characters", "safety"),
    wire=_wire,
    export=_export,
    models=("tla_api.modules.memory.models",),
)
