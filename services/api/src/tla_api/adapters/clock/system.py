from __future__ import annotations

from datetime import UTC, datetime, timedelta

from ...core.plugins import AdapterRegistry


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(UTC)


class FixedClock:
    """Controllable clock for tests and simulations."""

    def __init__(self, start: datetime | None = None) -> None:
        self._now = start or datetime(2026, 1, 1, tzinfo=UTC)

    def now(self) -> datetime:
        return self._now

    def set(self, when: datetime) -> None:
        self._now = when

    def advance(self, **delta: float) -> datetime:
        self._now = self._now + timedelta(**delta)
        return self._now


def register(registry: AdapterRegistry) -> None:
    registry.register("clock", "system", lambda ctx: SystemClock())
    registry.register("clock", "fixed", lambda ctx: FixedClock())
