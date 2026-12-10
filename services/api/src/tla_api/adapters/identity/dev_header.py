"""Development identity: trust `X-Dev-User` (or `?dev_user=` for WebSockets). Never in prod."""

from __future__ import annotations

import re
from collections.abc import Mapping

from ...core.plugins import AdapterContext, AdapterError, AdapterRegistry
from ...ports.identity import Principal

_VALID = re.compile(r"^[A-Za-z0-9_.@-]{1,64}$")


class DevHeaderIdentity:
    async def authenticate(self, headers: Mapping[str, str], query: Mapping[str, str]) -> Principal | None:
        user = headers.get("x-dev-user") or query.get("dev_user")
        if not user or not _VALID.match(user):
            return None
        return Principal(subject=f"dev:{user}", claims={"dev": True})


def _factory(ctx: AdapterContext) -> DevHeaderIdentity:
    if ctx.settings.env == "prod":
        raise AdapterError("dev_header identity is not allowed when TLA_ENV=prod")
    return DevHeaderIdentity()


def register(registry: AdapterRegistry) -> None:
    registry.register("identity", "dev_header", _factory)
