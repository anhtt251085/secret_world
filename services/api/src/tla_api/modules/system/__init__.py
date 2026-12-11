from __future__ import annotations

import mimetypes

from fastapi import APIRouter, Depends, Response
from tla_contracts import CONTRACT_VERSION

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, NotFound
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


@router.get("/v1/dev/storage/{key:path}", include_in_schema=False)
async def dev_storage(
    key: str, exp: int, sig: str, method: str = "GET", c: Container = Depends(get_container)
) -> Response:
    """Serves signed URLs of the local (dev) storage adapter. Absent in production."""
    storage = c.storage
    if c.settings.env == "prod" or not hasattr(storage, "verify"):
        raise NotFound()
    if method != "GET" or not storage.verify(key, method, exp, sig):
        raise AppError("forbidden", 403)
    try:
        data = await storage.get(key)
    except (FileNotFoundError, ValueError):
        raise NotFound() from None
    kind = (
        "model/gltf-binary"
        if key.endswith(".glb")
        else mimetypes.guess_type(key)[0] or "application/octet-stream"
    )
    return Response(data, media_type=kind, headers={"cache-control": "private, max-age=300"})


module = Module(name="system", router=router)
