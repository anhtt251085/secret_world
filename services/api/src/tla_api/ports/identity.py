from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable


@dataclass(frozen=True)
class Principal:
    subject: str  # stable identifier from the identity provider
    claims: dict[str, Any] = field(default_factory=dict)


@runtime_checkable
class IdentityProvider(Protocol):
    """Authenticates a request (HTTP or WebSocket) from its headers / query parameters."""

    async def authenticate(
        self, headers: Mapping[str, str], query: Mapping[str, str]
    ) -> Principal | None: ...
