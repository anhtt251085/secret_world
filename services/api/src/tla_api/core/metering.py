"""Per-owner daily usage counters (LLM turns, tokens, voice seconds...)."""

from __future__ import annotations

import uuid

from .events import UnitOfWork
from .models import UsageMeter


async def add_usage(uow: UnitOfWork, owner_id: uuid.UUID, metric: str, amount: int = 1) -> int:
    day = uow.now.date()
    row = await uow.session.get(UsageMeter, (owner_id, day, metric), with_for_update=True)
    if row is None:
        row = UsageMeter(owner_id=owner_id, day=day, metric=metric, amount=0)
        uow.session.add(row)
    row.amount += amount
    return row.amount


async def get_usage(uow: UnitOfWork, owner_id: uuid.UUID, metric: str) -> int:
    row = await uow.session.get(UsageMeter, (owner_id, uow.now.date(), metric))
    return 0 if row is None else row.amount
