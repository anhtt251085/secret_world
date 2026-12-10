from __future__ import annotations

from fastapi import APIRouter, Depends
from tla_contracts import CONTRACT_VERSION

from ...core.container import Container
from ...core.deps import get_container
from ...core.module import Module

router = APIRouter(tags=["system"])


@router.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/v1/meta")
async def meta(c: Container = Depends(get_container)) -> dict:
    """What this deployment runs: adapters per port, modules, locales, contract version."""
    return {
        "contract_version": CONTRACT_VERSION,
        "env": c.settings.env,
        "adapters": {port: type(a).__name__ for port, a in sorted(c.adapters.items())},
        "payment_providers": sorted(c.payments),
        "modules": [m.name for m in c.modules],
        "locales": c.settings.supported_locales,
        "markets": {k: v.currency for k, v in c.settings.markets.items()},
    }


module = Module(name="system", router=router)
