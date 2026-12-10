from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable


@dataclass(frozen=True)
class PortraitResult:
    images: list[bytes]
    content_type: str = "image/png"
    cost_usd_micros: int = 0


@dataclass(frozen=True)
class AppearanceAttributes:
    """Bounded attributes the template mapper understands (never race/age/health/personality)."""

    hair_style: str | None = None
    hair_color: str | None = None
    eye_style: str | None = None
    eye_color: str | None = None
    skin_palette: str | None = None
    accessories: list[str] = field(default_factory=list)
    extra: dict[str, Any] = field(default_factory=dict)


@runtime_checkable
class ImageStylizer(Protocol):
    """Photo -> stylised 2D portrait variants, plus bounded attribute extraction."""

    async def stylize(
        self, photo: bytes, *, variants: int = 3, style: str = "tla_chibi_v1"
    ) -> PortraitResult: ...

    async def extract_attributes(self, image: bytes) -> AppearanceAttributes: ...
