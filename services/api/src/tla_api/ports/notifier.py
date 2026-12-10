from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any, Protocol, runtime_checkable


@runtime_checkable
class Notifier(Protocol):
    """Realtime fan-out to connected clients (in-memory now; Redis pub/sub for multi-instance)."""

    async def publish(self, channel: str, message: dict[str, Any]) -> None: ...

    def subscribe(self, channel: str) -> AsyncIterator[dict[str, Any]]:
        """Return an iterator that is subscribed immediately and supports `aclose()`."""
        ...
