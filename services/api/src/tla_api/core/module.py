"""Feature modules. Each module owns its tables, router, event handlers and data hooks.

Modules are discovered from ``tla_api.modules.BUILTIN_MODULES`` and from the entry-point group
``tla.modules``; ``Settings.modules`` selects which are enabled. Dependencies are checked at
start-up, and modules are wired in dependency order.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from importlib.metadata import entry_points
from typing import TYPE_CHECKING, Any

from fastapi import APIRouter

if TYPE_CHECKING:
    from .container import Container
    from .events import UnitOfWork


ExportHook = Callable[["UnitOfWork", Any], Awaitable[dict[str, Any]]]


@dataclass
class Module:
    name: str
    router: APIRouter | None = None
    requires: tuple[str, ...] = ()
    # Called once at start-up to subscribe handlers / register services on the container.
    wire: Callable[[Container], None] | None = None
    # Called on startup after schema creation (e.g. seeding).
    on_startup: Callable[[Container], Awaitable[None]] | None = None
    # Contributes a section to the user's data export (POST /v1/account/export).
    export: ExportHook | None = None
    # Imported for side effects so SQLAlchemy sees the module's tables.
    models: tuple[str, ...] = field(default_factory=tuple)


class ModuleError(RuntimeError):
    pass


def discover(builtin: list[Module]) -> dict[str, Module]:
    found = {m.name: m for m in builtin}
    for ep in entry_points(group="tla.modules"):
        mod = ep.load()
        if not isinstance(mod, Module):
            raise ModuleError(f"entry point {ep.name} did not provide a Module")
        if mod.name in found:
            raise ModuleError(f"duplicate module name {mod.name!r}")
        found[mod.name] = mod
    return found


def resolve(available: dict[str, Module], wanted: list[str]) -> list[Module]:
    """Return enabled modules in dependency order, failing loudly on a missing dependency."""
    names = list(available) if "*" in wanted else wanted
    for n in names:
        if n not in available:
            raise ModuleError(f"unknown module {n!r}; available: {sorted(available)}")
    ordered: list[Module] = []
    state: dict[str, str] = {}

    def visit(n: str, trail: tuple[str, ...]) -> None:
        if state.get(n) == "done":
            return
        if state.get(n) == "visiting":
            raise ModuleError(f"module dependency cycle: {' -> '.join((*trail, n))}")
        if n not in names:
            raise ModuleError(f"module {trail[-1]!r} requires {n!r}, which is not enabled")
        state[n] = "visiting"
        for dep in available[n].requires:
            visit(dep, (*trail, n))
        state[n] = "done"
        ordered.append(available[n])

    for n in names:
        visit(n, ())
    return ordered
