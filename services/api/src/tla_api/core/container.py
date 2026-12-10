"""The composition root: builds adapters from settings and holds shared services."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from .config import Settings
from .db import make_engine, make_sessionmaker
from .events import EventBus, UnitOfWork
from .module import Module
from .plugins import AdapterError, AdapterRegistry


@dataclass
class Container:
    settings: Settings
    registry: AdapterRegistry
    engine: AsyncEngine
    sessionmaker: async_sessionmaker
    bus: EventBus
    adapters: dict[str, Any]
    payments: dict[str, Any]
    modules: list[Module] = field(default_factory=list)
    services: dict[str, Any] = field(default_factory=dict)  # module-provided services by name

    def uow(self) -> UnitOfWork:
        return UnitOfWork(self)

    def adapter(self, port: str) -> Any:
        try:
            return self.adapters[port]
        except KeyError:
            raise AdapterError(f"port {port!r} has no active adapter") from None

    def service(self, name: str) -> Any:
        try:
            return self.services[name]
        except KeyError:
            raise RuntimeError(f"service {name!r} not provided; is its module enabled?") from None

    def payment_provider(self, name: str) -> Any:
        try:
            return self.payments[name]
        except KeyError:
            raise AdapterError(f"payment provider {name!r} not enabled") from None

    # Typed shortcuts for core ports.
    @property
    def llm(self) -> Any:
        return self.adapters["llm"]

    @property
    def moderation(self) -> Any:
        return self.adapters["moderation"]

    @property
    def identity(self) -> Any:
        return self.adapters["identity"]

    @property
    def notifier(self) -> Any:
        return self.adapters["notifier"]

    @property
    def storage(self) -> Any:
        return self.adapters["storage"]

    @property
    def image(self) -> Any:
        return self.adapters["image"]

    @property
    def clock(self) -> Any:
        return self.adapters["clock"]


def build_container(
    settings: Settings, registry: AdapterRegistry, overrides: dict[str, Any] | None = None
) -> Container:
    """Instantiate one adapter per single port (or the override) and all enabled payment providers."""
    overrides = dict(overrides or {})
    selection = settings.adapters.model_dump()
    adapters: dict[str, Any] = {}
    for port, spec in registry.ports.items():
        if spec.multi:
            continue
        if port in overrides:
            registry.check(port, overrides[port])
            adapters[port] = overrides.pop(port)
        elif port in selection:
            adapters[port] = registry.create(port, selection[port], settings)
    payments: dict[str, Any] = {}
    payment_overrides = overrides.pop("payments", {}) or {}
    for name in settings.payment_providers:
        if name in payment_overrides:
            registry.check("payments", payment_overrides[name])
            payments[name] = payment_overrides[name]
        else:
            payments[name] = registry.create("payments", name, settings)
    for market, cfg in settings.markets.items():
        if cfg.payment_provider not in payments:
            raise AdapterError(
                f"market {market} uses payment provider {cfg.payment_provider!r}, which is not enabled"
            )
    if overrides:
        raise AdapterError(f"overrides for unknown ports: {sorted(overrides)}")
    engine = make_engine(settings.database_url)
    return Container(
        settings=settings,
        registry=registry,
        engine=engine,
        sessionmaker=make_sessionmaker(engine),
        bus=EventBus(),
        adapters=adapters,
        payments=payments,
    )
