"""Application factory. `uvicorn tla_api.main:app` or `tla-api serve`."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .adapters import register_builtin_adapters
from .core import models as _core_models  # noqa: F401  (core tables)
from .core.config import Settings
from .core.container import Container, build_container
from .core.db import Base
from .core.errors import install_error_handlers
from .core.module import Module, discover, resolve
from .core.plugins import AdapterRegistry
from .modules import builtin_modules
from .ports import define_core_ports

log = logging.getLogger("tla_api")


def default_registry(*, load_plugins: bool = True) -> AdapterRegistry:
    registry = AdapterRegistry()
    define_core_ports(registry)
    register_builtin_adapters(registry)
    if load_plugins:
        registry.load_entry_points()
    return registry


def create_app(
    settings: Settings | None = None,
    *,
    overrides: dict[str, Any] | None = None,
    registry: AdapterRegistry | None = None,
    extra_modules: list[Module] | None = None,
) -> FastAPI:
    settings = settings or Settings()
    registry = registry or default_registry()
    container = build_container(settings, registry, overrides)
    container.modules = resolve(discover([*builtin_modules(), *(extra_modules or [])]), settings.modules)
    for m in container.modules:
        if m.wire is not None:
            m.wire(container)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await startup(container)
        try:
            yield
        finally:
            await container.engine.dispose()

    app = FastAPI(title="TLA Living World API", version="0.1.0", lifespan=lifespan)
    app.state.container = container
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_error_handlers(app)
    for m in container.modules:
        if m.router is not None:
            app.include_router(m.router)
    log.info("modules: %s", [m.name for m in container.modules])
    return app


async def startup(container: Container) -> None:
    if container.settings.auto_create_schema:
        async with container.engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    for m in container.modules:
        if m.on_startup is not None:
            await m.on_startup(container)


# Run with: uvicorn --factory tla_api.main:create_app   (or `tla-api serve`)
