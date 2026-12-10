"""Domain events, the in-process bus, and the unit of work.

Durable events are written to ``world_events`` (with a per-entity sequence) inside the same
transaction as the state change that produced them, so the log and state can never disagree.
Handlers run synchronously inside that transaction: a failing handler rolls everything back.
After commit, events are fanned out to connected clients through the ``notifier`` port.
"""

from __future__ import annotations

import logging
import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import EntityStream, WorldEvent

if TYPE_CHECKING:
    from .container import Container

log = logging.getLogger(__name__)
MAX_DISPATCH_DEPTH = 8


@dataclass(frozen=True)
class DomainEvent:
    type: str
    entity_id: uuid.UUID
    payload: dict[str, Any] = field(default_factory=dict)
    owner_id: uuid.UUID | None = None
    occurred_at: datetime | None = None
    idempotency_key: str | None = None
    durable: bool = True


@dataclass(frozen=True)
class PublishedEvent:
    event_id: uuid.UUID
    type: str
    entity_id: uuid.UUID
    owner_id: uuid.UUID | None
    sequence: int | None
    occurred_at: datetime
    payload: dict[str, Any]

    def to_wire(self) -> dict[str, Any]:
        return {
            "v": "1.0.0",
            "event_id": str(self.event_id),
            "type": self.type,
            "entity_id": str(self.entity_id),
            "sequence": self.sequence,
            "occurred_at": self.occurred_at.isoformat(),
            "payload": self.payload,
        }


Handler = Callable[["UnitOfWork", PublishedEvent], Awaitable[None]]


class EventBus:
    def __init__(self) -> None:
        self._handlers: dict[str, list[Handler]] = defaultdict(list)

    def subscribe(self, event_type: str, handler: Handler) -> None:
        """Subscribe to an event type, or "*" for every event."""
        self._handlers[event_type].append(handler)

    def handlers_for(self, event_type: str) -> list[Handler]:
        return [*self._handlers.get(event_type, []), *self._handlers.get("*", [])]


class UnitOfWork:
    """One transaction. Use as ``async with container.uow() as uow:``."""

    def __init__(self, container: Container) -> None:
        self.container = container
        self.session: AsyncSession = container.sessionmaker()
        self.published: list[PublishedEvent] = []
        self._depth = 0

    async def __aenter__(self) -> UnitOfWork:
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        try:
            if exc_type is None:
                await self.session.commit()
            else:
                await self.session.rollback()
        finally:
            await self.session.close()
        if exc_type is None:
            await self._notify()

    @property
    def now(self) -> datetime:
        return self.container.clock.now()

    async def publish(self, event: DomainEvent) -> PublishedEvent | None:
        """Record (if durable) and dispatch an event. Returns None for a duplicate idempotency key."""
        occurred_at = event.occurred_at or self.now
        sequence: int | None = None
        event_id = uuid.uuid4()
        if event.durable:
            if event.idempotency_key is not None:
                dup = await self.session.scalar(
                    select(WorldEvent.event_id).where(WorldEvent.idempotency_key == event.idempotency_key)
                )
                if dup is not None:
                    return None
            sequence = await self._next_sequence(event.entity_id)
            self.session.add(
                WorldEvent(
                    event_id=event_id,
                    entity_id=event.entity_id,
                    owner_id=event.owner_id,
                    sequence=sequence,
                    type=event.type,
                    occurred_at=occurred_at,
                    recorded_at=self.now,
                    payload=event.payload,
                    idempotency_key=event.idempotency_key,
                )
            )
        published = PublishedEvent(
            event_id, event.type, event.entity_id, event.owner_id, sequence, occurred_at, event.payload
        )
        self.published.append(published)
        await self._dispatch(published)
        return published

    async def _dispatch(self, event: PublishedEvent) -> None:
        self._depth += 1
        try:
            if self._depth > MAX_DISPATCH_DEPTH:
                raise RuntimeError(f"event dispatch too deep at {event.type}; check for handler cycles")
            for handler in self.container.bus.handlers_for(event.type):
                await handler(self, event)
        finally:
            self._depth -= 1

    async def _next_sequence(self, entity_id: uuid.UUID) -> int:
        stream = await self.session.get(EntityStream, entity_id, with_for_update=True)
        if stream is None:
            stream = EntityStream(entity_id=entity_id, last_seq=0)
            self.session.add(stream)
        stream.last_seq += 1
        await self.session.flush()
        return stream.last_seq

    async def _notify(self) -> None:
        for ev in self.published:
            if ev.owner_id is None:
                continue
            try:
                await self.container.notifier.publish(f"account:{ev.owner_id}", ev.to_wire())
            except Exception:  # realtime fan-out is best effort; clients resync by sequence
                log.exception("notifier publish failed for %s", ev.type)
