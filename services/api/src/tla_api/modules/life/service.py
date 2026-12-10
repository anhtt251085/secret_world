from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import tla_behavior as tb
from sqlalchemy import select

from ...core.container import Container
from ...core.errors import NotFound
from ...core.events import DomainEvent, UnitOfWork
from ..account.models import Account
from .models import CharacterState


def ts(dt: datetime) -> int:
    return int(dt.timestamp())


def dt(seconds: int) -> datetime:
    return datetime.fromtimestamp(seconds, UTC)


class LifeService:
    """Glue between persistence and the pure simulation in `tla_behavior`."""

    def __init__(self, c: Container, detail_window_s: int = 6 * 3600) -> None:
        self.c = c
        self.catalog: tb.ActionCatalog = tb.DEFAULT_CATALOG
        self.detail_window_s = detail_window_s

    def extend_actions(self, defs: list[tb.ActionDef]) -> None:
        """Plugin hook: add activities (e.g. a guitar item that unlocks `play_music`)."""
        self.catalog = self.catalog.extend(defs)

    async def init_state(
        self, uow: UnitOfWork, character_id: uuid.UUID, owner_id: uuid.UUID, traits: dict[str, float]
    ) -> CharacterState:
        state = tb.initial_state(
            rng_seed=tb.seed_from(str(character_id)), now=ts(uow.now), traits=tb.Traits.from_mapping(traits)
        )
        row = CharacterState(
            character_id=character_id,
            owner_id=owner_id,
            sim=state.to_dict(),
            next_decision_at=dt(state.next_decision_at),
            last_sim_at=dt(state.last_sim_at),
            last_active_at=uow.now,
            updated_at=uow.now,
        )
        uow.session.add(row)
        await uow.session.flush()
        return row

    async def _offset(self, uow: UnitOfWork, owner_id: uuid.UUID) -> int:
        from ..account import utc_offset_minutes

        acc = await uow.session.get(Account, owner_id)
        return utc_offset_minutes(acc.timezone if acc else "UTC", uow.now)

    async def advance(
        self,
        uow: UnitOfWork,
        character_id: uuid.UUID,
        events: list[tb.SimEvent] | None = None,
        *,
        touch: bool = True,
    ) -> tuple[CharacterState, tb.AdvanceResult]:
        row = await uow.session.get(CharacterState, character_id, with_for_update=True)
        if row is None:
            raise NotFound("character_state")
        world = await self.c.service("rooms").world_for(
            uow, character_id, await self._offset(uow, row.owner_id)
        )
        result = tb.advance(
            tb.SimState.from_dict(row.sim),
            ts(uow.now),
            events or [],
            world,
            self.catalog,
            detail_window_s=self.detail_window_s,
        )
        s = result.state
        row.sim = s.to_dict()
        row.version += 1
        row.next_decision_at = dt(s.next_decision_at)
        row.last_sim_at = dt(s.last_sim_at)
        row.updated_at = uow.now
        if touch:
            row.last_active_at = uow.now
        for e in result.emitted:
            await uow.publish(
                DomainEvent(
                    e.type, character_id, dict(e.payload), owner_id=row.owner_id, occurred_at=dt(e.at)
                )
            )
        return row, result

    def validate(
        self, row: CharacterState, world: tb.World, action_id: str, target_id: str | None
    ) -> tb.CommandCheck:
        return tb.validate_command(tb.SimState.from_dict(row.sim), world, action_id, target_id, self.catalog)

    @staticmethod
    def snapshot(row: CharacterState) -> dict[str, Any]:
        s = tb.SimState.from_dict(row.sim)
        cur = s.current
        return {
            "character_id": str(row.character_id),
            "version": row.version,
            "mood": s.mood,
            "needs": dict(s.needs),
            "current_action": None
            if cur is None
            else {
                "action": cur.action_id,
                "target_id": cur.target_id,
                "started_at": dt(cur.started_at).isoformat(),
                "ends_at": dt(cur.ends_at).isoformat(),
            },
            "next_decision_at": row.next_decision_at.isoformat(),
            "last_sim_at": row.last_sim_at.isoformat(),
        }

    async def wake_due(self, *, limit: int = 500) -> int:
        """Advance characters with a due decision that were active recently (scheduler tick)."""
        now = self.c.clock.now()
        active_since = dt(ts(now) - self.c.settings.scheduler_active_window_s)
        async with self.c.uow() as uow:
            ids = (
                await uow.session.scalars(
                    select(CharacterState.character_id)
                    .where(
                        CharacterState.next_decision_at <= now, CharacterState.last_active_at >= active_since
                    )
                    .limit(limit)
                )
            ).all()
        for cid in ids:
            async with self.c.uow() as uow:
                await self.advance(uow, cid, touch=False)
        return len(ids)
