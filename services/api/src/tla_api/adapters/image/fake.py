"""Stand-in image pipeline: echoes the photo and returns neutral preset attributes."""

from __future__ import annotations

from ...core.plugins import AdapterRegistry
from ...ports.image import AppearanceAttributes, PortraitResult


class FakeStylizer:
    async def stylize(
        self, photo: bytes, *, variants: int = 3, style: str = "tla_chibi_v1"
    ) -> PortraitResult:
        return PortraitResult(images=[photo] * variants)

    async def extract_attributes(self, image: bytes) -> AppearanceAttributes:
        return AppearanceAttributes(
            hair_style="bob",
            hair_color="#3b2a20",
            eye_style="round",
            eye_color="#3a2b1f",
            skin_palette="medium",
        )


def register(registry: AdapterRegistry) -> None:
    registry.register("image", "fake", lambda ctx: FakeStylizer())
