"""Built-in feature modules (one package each). Order here does not matter: dependencies do."""

from __future__ import annotations

from importlib import import_module

from ..core.module import Module

BUILTIN_PACKAGES = [
    "system",
    "account",
    "safety",
    "characters",
    "catalog",
    "inventory",
    "rooms",
    "life",
    "memory",
    "dialogue",
    "commerce",
    "realtime",
    "factory",
    "assets",
]


def builtin_modules() -> list[Module]:
    return [import_module(f"{__name__}.{pkg}").module for pkg in BUILTIN_PACKAGES]


def load_all_models() -> None:
    """Import every module's models so Base.metadata is complete (used by Alembic and tests)."""
    from ..core import models as _core_models  # noqa: F401

    for m in builtin_modules():
        for path in m.models:
            import_module(path)
