"""Filesystem storage for development. Signed URLs are HMAC tokens served by a dev route."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import time
from pathlib import Path

from ...core.plugins import AdapterContext, AdapterRegistry


class LocalStorage:
    def __init__(self, root: Path, secret: str, base_url: str) -> None:
        self.root = root
        self.secret = secret.encode()
        self.base_url = base_url.rstrip("/")

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if self.root.resolve() not in path.parents:
            raise ValueError("invalid storage key")
        return path

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        path = self._path(key)
        await asyncio.to_thread(path.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(path.write_bytes, data)

    async def get(self, key: str) -> bytes:
        return await asyncio.to_thread(self._path(key).read_bytes)

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self._path(key).unlink, True)

    def sign(self, key: str, method: str, exp: int) -> str:
        return hmac.new(self.secret, f"{method}:{key}:{exp}".encode(), hashlib.sha256).hexdigest()

    def verify(self, key: str, method: str, exp: int, sig: str) -> bool:
        return exp >= int(time.time()) and hmac.compare_digest(self.sign(key, method, exp), sig)

    async def signed_url(self, key: str, *, method: str = "GET", expires_s: int = 300) -> str:
        exp = int(time.time()) + expires_s
        return f"{self.base_url}/{key}?method={method}&exp={exp}&sig={self.sign(key, method, exp)}"


def _factory(ctx: AdapterContext) -> LocalStorage:
    return LocalStorage(
        Path(ctx.options.get("root", "var/storage")),
        str(ctx.options.get("secret", "dev-storage-secret")),
        # Relative by default: the API serves it, and the web dev server proxies /v1.
        str(ctx.options.get("base_url", "/v1/dev/storage")),
    )


def register(registry: AdapterRegistry) -> None:
    registry.register("storage", "local", _factory)
