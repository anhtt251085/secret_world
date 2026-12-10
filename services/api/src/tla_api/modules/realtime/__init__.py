"""Realtime: WSS /v1/events (backlog after a sequence, then live) and REST resume."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError
from ...core.models import WorldEvent
from ...core.module import Module
from ..account.deps import account_for_subject, current_account
from ..account.models import Account
from ..characters.service import get_owned

log = logging.getLogger(__name__)
router = APIRouter(tags=["realtime"])


def _wire_event(ev: WorldEvent) -> dict[str, Any]:
    return {
        "v": "1.0.0",
        "event_id": str(ev.event_id),
        "type": ev.type,
        "entity_id": str(ev.entity_id),
        "sequence": ev.sequence,
        "occurred_at": ev.occurred_at.isoformat(),
        "payload": ev.payload,
    }


async def backlog(
    c: Container, owner_id: uuid.UUID, entity_id: uuid.UUID, after: int, limit: int = 500
) -> list[dict]:
    async with c.uow() as uow:
        rows = (
            await uow.session.scalars(
                select(WorldEvent)
                .where(
                    WorldEvent.entity_id == entity_id,
                    WorldEvent.owner_id == owner_id,
                    WorldEvent.sequence > after,
                )
                .order_by(WorldEvent.sequence)
                .limit(limit)
            )
        ).all()
    return [_wire_event(r) for r in rows]


@router.get("/v1/events")
async def list_events(
    entity_id: uuid.UUID,
    after: int = Query(default=0, ge=0),
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    """Durable events for one of the caller's entities (character or the account itself) after `after`."""
    items = await backlog(c, acc.id, entity_id, after)
    return {"items": items, "next_after": items[-1]["sequence"] if items else after}


@router.websocket("/v1/events/ws")
async def events_ws(websocket: WebSocket, character_id: uuid.UUID | None = None, after: int = 0) -> None:
    c: Container = websocket.app.state.container
    principal = await c.identity.authenticate(websocket.headers, websocket.query_params)
    if principal is None:
        await websocket.close(code=4401)
        return
    try:
        acc = await account_for_subject(c, principal.subject)
        if character_id is not None:
            async with c.uow() as uow:
                await get_owned(uow, acc.id, character_id)
    except AppError:
        await websocket.close(code=4403)
        return
    await websocket.accept()
    sub = c.notifier.subscribe(f"account:{acc.id}")  # subscribe first: no gap between backlog and live
    sent: set[str] = set()
    try:
        if character_id is not None:
            for msg in await backlog(c, acc.id, character_id, after):
                sent.add(msg["event_id"])
                await websocket.send_json(msg)
        await websocket.send_json({"type": "ready"})

        async def forward() -> None:
            async for msg in sub:
                if msg["event_id"] in sent:
                    continue
                await websocket.send_json(msg)

        forwarder = asyncio.create_task(forward())
        try:
            while True:
                raw = await websocket.receive_text()
                try:
                    data = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                if data.get("type") == "heartbeat" and character_id is not None:
                    # Heartbeats drive live action transitions (no server tick loop).
                    async with c.uow() as uow:
                        await c.service("life").advance(uow, character_id)
                    await websocket.send_json({"type": "heartbeat_ack"})
        finally:
            forwarder.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await forwarder
    except WebSocketDisconnect:
        pass
    finally:
        await sub.aclose()


module = Module(name="realtime", router=router, requires=("account", "life"))
