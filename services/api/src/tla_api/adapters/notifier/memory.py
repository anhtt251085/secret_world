"""Single-process realtime fan-out. Replace with a Redis/NATS adapter for multiple API instances."""

from __future__ import annotations

import asyncio
from collections import defaultdict
from collections.abc import AsyncIterator
from typing import Any

from ...core.plugins import AdapterRegistry


class MemoryNotifier:
    def __init__(self, queue_size: int = 256) -> None:
        self._subs: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)
        self._size = queue_size

    async def publish(self, channel: str, message: dict[str, Any]) -> None:
        for q in list(self._subs.get(channel, ())):
            if q.full():  # slow consumer: drop oldest; client resyncs by sequence
                q.get_nowait()
            q.put_nowait(message)

    def subscribe(self, channel: str) -> _Subscription:
        """Registers immediately (before the first `__anext__`) so no message published after
        this call is missed; call `aclose()` when done."""
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(self._size)
        self._subs[channel].add(q)
        return _Subscription(self, channel, q)

    def subscriber_count(self, channel: str) -> int:
        return len(self._subs.get(channel, ()))


class _Subscription(AsyncIterator[dict[str, Any]]):
    def __init__(self, owner: MemoryNotifier, channel: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        self._owner, self._channel, self._q = owner, channel, q

    def __aiter__(self) -> _Subscription:
        return self

    async def __anext__(self) -> dict[str, Any]:
        return await self._q.get()

    async def aclose(self) -> None:
        self._owner._subs[self._channel].discard(self._q)


def register(registry: AdapterRegistry) -> None:
    registry.register(
        "notifier", "memory", lambda ctx: MemoryNotifier(int(ctx.options.get("queue_size", 256)))
    )
