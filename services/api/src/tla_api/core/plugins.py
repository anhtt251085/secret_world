"""Adapter registry: the single extension point for infrastructure.

A *port* is a Protocol describing a capability (LLM, payments, storage...). An *adapter* is a
named factory producing an object that satisfies the port. Adapters come from:

1. built-ins (`tla_api.adapters.register_builtin_adapters`),
2. installed plugins exposing the entry-point group ``tla.adapters`` (a callable taking the
   registry), and
3. test/dev overrides passed to ``create_app(overrides=...)``.

Selection is configuration-only (``TLA_ADAPTERS__<PORT>=<name>``); core code never imports a
concrete adapter.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from importlib.metadata import entry_points
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from .config import Settings

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class AdapterContext:
    port: str
    name: str
    settings: Settings
    options: dict[str, Any]


Factory = Callable[[AdapterContext], Any]


@dataclass(frozen=True)
class PortSpec:
    name: str
    protocol: type
    multi: bool = False  # several adapters active at once (e.g. payment providers per market)
    description: str = ""


class AdapterError(RuntimeError):
    pass


@dataclass
class AdapterRegistry:
    ports: dict[str, PortSpec] = field(default_factory=dict)
    factories: dict[str, dict[str, Factory]] = field(default_factory=dict)

    def define_port(self, name: str, protocol: type, *, multi: bool = False, description: str = "") -> None:
        if name in self.ports:
            raise AdapterError(f"port {name!r} already defined")
        self.ports[name] = PortSpec(name, protocol, multi, description)
        self.factories.setdefault(name, {})

    def register(self, port: str, name: str, factory: Factory, *, replace: bool = False) -> None:
        if port not in self.ports:
            raise AdapterError(f"unknown port {port!r}; define it first")
        if name in self.factories[port] and not replace:
            raise AdapterError(f"adapter {port}:{name} already registered")
        self.factories[port][name] = factory

    def adapter(self, port: str, name: str) -> Callable[[Factory], Factory]:
        def deco(factory: Factory) -> Factory:
            self.register(port, name, factory)
            return factory

        return deco

    def names(self, port: str) -> list[str]:
        return sorted(self.factories.get(port, {}))

    def create(self, port: str, name: str, settings: Settings) -> Any:
        try:
            factory = self.factories[port][name]
        except KeyError:
            raise AdapterError(
                f"no adapter {name!r} for port {port!r}; available: {self.names(port)}"
            ) from None
        instance = factory(AdapterContext(port, name, settings, settings.options_for(port, name)))
        self.check(port, instance)
        return instance

    def check(self, port: str, instance: Any) -> None:
        spec = self.ports[port]
        if getattr(spec.protocol, "_is_runtime_protocol", False) and not isinstance(instance, spec.protocol):
            raise AdapterError(f"{type(instance).__name__} does not implement port {port!r}")

    def load_entry_points(self, group: str = "tla.adapters") -> list[str]:
        loaded = []
        for ep in entry_points(group=group):
            try:
                ep.load()(self)
                loaded.append(ep.name)
            except Exception:  # a broken plugin must not take the API down silently
                log.exception("failed to load adapter plugin %s", ep.name)
                raise
        return loaded
