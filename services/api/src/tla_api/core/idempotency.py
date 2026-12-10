"""Replay-safe writes: the first response for (scope, owner, key) is stored and returned again."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from sqlalchemy import select

from .events import UnitOfWork
from .models import IdempotencyRecord


async def run_idempotent(
    uow: UnitOfWork,
    scope: str,
    owner_id: uuid.UUID,
    key: str | None,
    fn: Callable[[], Awaitable[dict[str, Any]]],
) -> tuple[dict[str, Any], bool]:
    """Return (response, replayed)."""
    if key is None:
        return await fn(), False
    existing = await uow.session.scalar(
        select(IdempotencyRecord).where(
            IdempotencyRecord.scope == scope,
            IdempotencyRecord.owner_id == owner_id,
            IdempotencyRecord.key == key,
        )
    )
    if existing is not None:
        return existing.response, True
    response = await fn()
    uow.session.add(
        IdempotencyRecord(scope=scope, owner_id=owner_id, key=key, response=response, created_at=uow.now)
    )
    return response, False
