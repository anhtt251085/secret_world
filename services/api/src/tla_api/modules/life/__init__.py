"""Autonomous life: authoritative state, taps/commands, and the recap/journal."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

import tla_behavior as tb
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from ...core.container import Container
from ...core.deps import get_container, get_locale
from ...core.events import PublishedEvent, UnitOfWork
from ...core.i18n import t
from ...core.models import WorldEvent
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from ..characters.service import get_owned
from .service import LifeService

router = APIRouter(prefix="/v1/characters/{character_id}", tags=["life"])
JOURNAL_TYPES = ("action.completed", "day.summarized")


@router.get("/state")
async def get_state(
    character_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> dict[str, Any]:
    svc: LifeService = c.service("life")
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        row, _ = await svc.advance(uow, character_id)
        return svc.snapshot(row)


@router.post("/touch")
async def touch(
    character_id: uuid.UUID,
    kind: Literal["tap"] = "tap",
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    svc: LifeService = c.service("life")
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        await svc.advance(uow, character_id)
        row, _ = await svc.advance(uow, character_id, [tb.SimEvent("tap", int(uow.now.timestamp()))])
        return svc.snapshot(row)


def journal_line(ev: WorldEvent, name: str, locale: str) -> str | None:
    if ev.type == "action.completed":
        action = ev.payload.get("action")
        if action in {"idle", "walk", "talk"}:
            return None
        return t(f"journal.action.{action}", locale, name=name)
    if ev.type == "day.summarized":
        acts = [t(f"journal.activity.{a}", locale) for a in ev.payload.get("highlights", [])]
        if not acts:
            return t("journal.quiet_day", locale, name=name)
        return t("journal.day", locale, name=name, activities=t("journal.list_sep", locale).join(acts))
    return None


@router.get("/recap")
async def recap(
    character_id: uuid.UUID,
    since: datetime | None = Query(default=None),
    acc: Account = Depends(current_account),
    locale: str = Depends(get_locale),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    """Journal built only from recorded simulation events (never a claim the character was 'awake')."""
    svc: LifeService = c.service("life")
    async with c.uow() as uow:
        ch = await get_owned(uow, acc.id, character_id)
        await svc.advance(uow, character_id, touch=False)
        await uow.session.flush()
        q = select(WorldEvent).where(WorldEvent.entity_id == character_id, WorldEvent.type.in_(JOURNAL_TYPES))
        if since is not None:
            q = q.where(WorldEvent.occurred_at > since)
        rows = (await uow.session.scalars(q.order_by(WorldEvent.sequence.desc()).limit(50))).all()
        entries = []
        for ev in reversed(rows):
            line = journal_line(ev, ch.name, locale)
            if line:
                entries.append({"at": ev.occurred_at.isoformat(), "type": ev.type, "text": line})
        return {
            "character_id": str(character_id),
            "locale": locale,
            "entries": entries,
            "disclaimer": t("journal.disclaimer", locale),
        }


def _wire(c: Container) -> None:
    svc = LifeService(c)
    c.services["life"] = svc

    async def on_character_created(uow: UnitOfWork, ev: PublishedEvent) -> None:
        assert ev.owner_id is not None
        await svc.init_state(uow, ev.entity_id, ev.owner_id, ev.payload.get("traits") or {})

    async def on_layout_changed(uow: UnitOfWork, ev: PublishedEvent) -> None:
        await uow.session.flush()
        await svc.advance(
            uow, ev.entity_id, [tb.SimEvent("world_changed", int(uow.now.timestamp()))], touch=False
        )

    c.bus.subscribe("character.created", on_character_created)
    c.bus.subscribe("room.layout_changed", on_layout_changed)


module = Module(
    name="life",
    router=router,
    requires=("characters", "rooms"),
    wire=_wire,
    models=("tla_api.modules.life.models",),
)
