"""Character assembly contracts (spec v0.4 §19): a part library per family, and CharacterDNA.

A character is not a generated mesh. It is a small record that names approved, versioned parts from one
family's library, plus bounded morph weights and a palette. The same record renders the same character
everywhere, and the server can check every field before saving it.
"""

from __future__ import annotations

import re
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .assets import FamilyId, LocalizedText

Hex = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
PartId = Annotated[str, Field(pattern=r"^[a-z0-9_]{3,48}$")]
PartRef = Annotated[str, Field(pattern=r"^[a-z0-9_]{3,48}@\d{1,4}$", description="part_id@version")]
Tag = Annotated[str, Field(pattern=r"^[a-z0-9_]{2,24}$")]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class PartSlot(StrEnum):
    """Body parts that make up a character. Clothes are items (equipment), not part of the DNA."""

    body = "body"
    head = "head"
    ears = "ears"
    tail = "tail"
    eyes = "eyes"
    mouth = "mouth"
    nose = "nose"
    cheeks = "cheeks"
    tuft = "tuft"
    pattern = "pattern"
    hair = "hair"  # v2.0; optional, so v1 looks stay valid


REQUIRED_PART_SLOTS = frozenset(
    {PartSlot.body, PartSlot.head, PartSlot.ears, PartSlot.eyes, PartSlot.mouth, PartSlot.nose}
)


class PaletteChannel(StrEnum):
    fur = "fur"
    belly = "belly"
    accent = "accent"
    eye = "eye"
    cheek = "cheek"
    nose = "nose"
    skin = "skin"  # v2.0; chosen by the user from curated tones, never inferred


class PartDef(_Strict):
    """One certified (or placeholder) part in a family library."""

    part_id: PartId
    version: int = Field(1, ge=1, le=9999)
    slot: PartSlot
    species: list[Tag] = Field(min_length=1, description='species ids, or "any"')
    tags: list[Tag] = Field(default_factory=list, description="style words from the library vocabulary")
    occupies: list[Tag] = Field(
        default_factory=list, description="head/body regions this part fills; two parts may not share one"
    )
    body_variants: list[Tag] = Field(default_factory=list, description="certified body variants; empty = all")
    channels: list[PaletteChannel] = Field(
        default_factory=list, description="palette channels it is tinted by"
    )
    triangles: int = Field(0, ge=0, le=25_000)
    placeholder: bool = Field(False, description="stand-in until the commissioned part is approved")
    asset_id: str | None = Field(None, description="asset registry id of the real part, once published")
    license_provenance: str

    @property
    def ref(self) -> str:
        return f"{self.part_id}@{self.version}"


class MorphRange(_Strict):
    min: float = Field(ge=-1, le=1)
    max: float = Field(ge=-1, le=1)
    default: float = Field(0, ge=-1, le=1)

    @model_validator(mode="after")
    def _ordered(self) -> MorphRange:
        if not self.min <= self.default <= self.max:
            raise ValueError("morph range needs min <= default <= max")
        return self


class SpeciesDef(_Strict):
    id: Tag
    name: LocalizedText
    palette: dict[PaletteChannel, Hex] = Field(description="default colours")


class PartLibrary(_Strict):
    """Authoring file `assets/characters/<family>.parts.json`."""

    schema_: Literal["tla.partlib.v1"] = Field("tla.partlib.v1", alias="schema")
    family_id: FamilyId
    rig_version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    body_variants: list[Tag] = Field(min_length=1)
    species: list[SpeciesDef] = Field(min_length=1)
    vocabulary: list[Tag] = Field(description="the only style words hints may use")
    morphs: dict[Tag, MorphRange] = Field(default_factory=dict)
    palettes: list[dict[PaletteChannel, Hex]] = Field(
        default_factory=list, description="curated swatches; requested colours snap to these"
    )
    forbidden: list[list[PartId]] = Field(default_factory=list, description="part pairs never used together")
    max_triangles: int = Field(25_000, gt=0)
    parts: list[PartDef] = Field(min_length=1)

    @model_validator(mode="after")
    def _consistent(self) -> PartLibrary:
        species = {s.id for s in self.species}
        refs: set[str] = set()
        for p in self.parts:
            if p.ref in refs:
                raise ValueError(f"duplicate part {p.ref}")
            refs.add(p.ref)
            unknown = [s for s in p.species if s != "any" and s not in species]
            if unknown:
                raise ValueError(f"{p.ref}: unknown species {unknown}")
            bad = [t for t in p.tags if t not in self.vocabulary]
            if bad:
                raise ValueError(f"{p.ref}: tags outside the vocabulary {bad}")
            if any(v not in self.body_variants for v in p.body_variants):
                raise ValueError(f"{p.ref}: unknown body variant")
        ids = {p.part_id for p in self.parts}
        for pair in self.forbidden:
            if len(pair) != 2 or not set(pair) <= ids:
                raise ValueError(f"forbidden pair {pair} must name two known parts")
        for sp in self.species:
            for slot in REQUIRED_PART_SLOTS:
                if not any(p.slot == slot and ("any" in p.species or sp.id in p.species) for p in self.parts):
                    raise ValueError(f"species {sp.id} has no {slot.value} part")
        return self


class CharacterDNA(_Strict):
    """`tla.character.v1`: everything needed to rebuild a character's look, and nothing else."""

    schema_: Literal["tla.character.v1"] = Field("tla.character.v1", alias="schema")
    family_id: FamilyId
    rig_version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    species: Tag
    body_variant_id: Tag
    parts: dict[PartSlot, PartRef]
    morphs: dict[Tag, float] = Field(default_factory=dict)
    palette: dict[PaletteChannel, Hex]
    style_id: Tag | None = None
    texture_version: str = Field("1", pattern=r"^[0-9a-z_.]{1,16}$")
    seed: int = Field(ge=0, lt=2**63)
    revision: int = Field(1, ge=1)

    @field_validator("morphs")
    @classmethod
    def _bounded(cls, v: dict[str, float]) -> dict[str, float]:
        if any(not -1.0 <= x <= 1.0 for x in v.values()):
            raise ValueError("morph weights must be within [-1, 1]")
        return v


class StyleHints(_Strict):
    """What a user (or the photo analyser) asks the assembler for. Suggestions only, never identity facts."""

    species: Tag | None = None
    tags: list[Tag] = Field(default_factory=list, max_length=8)
    colors: list[Hex] = Field(default_factory=list, max_length=5, description="most important first")
    locked: dict[PartSlot, PartId] = Field(default_factory=dict, description="parts the user already chose")
    body_variant_id: Tag | None = None
    seed: int | None = Field(None, ge=0, lt=2**63)

    @field_validator("colors")
    @classmethod
    def _lower(cls, v: list[str]) -> list[str]:
        return [c.lower() for c in v if re.match(r"^#[0-9a-fA-F]{6}$", c)]
