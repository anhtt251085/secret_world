from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, runtime_checkable

Subject = Literal["pet", "self"]

# Expression sprites the client swaps on a generated head (docs/character_visual_research.md section 7).
# "blink" and "talk" drive idle blinking and lip flaps; the rest map to TLA emotions and gestures.
EXPRESSIONS: tuple[str, ...] = ("joy", "sad", "surprise", "angry", "sleepy", "wink", "blink", "talk")
BRIEFS: tuple[str, ...] = ("faithful", "bolder", "wild")


@dataclass(frozen=True)
class GenAsset:
    data: bytes
    content_type: str
    cost_usd_micros: int = 0
    meta: dict[str, Any] = field(default_factory=dict)


@runtime_checkable
class CharacterGenerator(Protocol):
    """Customer photo -> original stylised character, fully automatic (no human per character).

    Personality is never inferred from the photo: these calls only deal with looks.
    """

    # Upper-bound cost estimates per call, used for budget checks before spending.
    estimate_usd_micros: dict[str, int]

    async def concept(self, photo: bytes, *, brief: str, subject: Subject, seed: int) -> GenAsset:
        """Redraw the subject as a 3D-friendly concept: full body, front, A-pose, plain background."""
        ...

    async def mesh(self, concept: bytes, *, seed: int) -> GenAsset:
        """Concept image -> textured GLB."""
        ...

    async def expression(self, concept: bytes, *, expression: str, seed: int) -> GenAsset:
        """Concept image -> the same character with a different facial expression (PNG)."""
        ...
