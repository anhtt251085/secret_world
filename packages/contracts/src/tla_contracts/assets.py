"""Canonical asset contract v1 (spec v0.2 section 6)."""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class FamilyId(StrEnum):
    chibi_biped_v1 = "chibi_biped_v1"  # spec v0.4 P0 family: beautiful chibi mascot
    chibi_human_v1 = "chibi_human_v1"
    pet_dog_v1 = "pet_dog_v1"
    pet_cat_v1 = "pet_cat_v1"
    pet_bunny_v1 = "pet_bunny_v1"
    pet_bear_v1 = "pet_bear_v1"


class Slot(StrEnum):
    head = "head"
    face = "face"
    top = "top"
    bottom = "bottom"
    shoes = "shoes"
    accessory = "accessory"
    back = "back"
    hand = "hand"
    furniture = "furniture"
    activity = "activity"
    environment = "environment"


class Layer(StrEnum):
    underwear = "underwear"
    base = "base"
    outer = "outer"
    accessory = "accessory"
    room = "room"


class Socket(StrEnum):
    head = "head"
    neck = "neck"
    hand_l = "hand_l"
    hand_r = "hand_r"
    back = "back"
    collar = "collar"


WEARABLE_SLOTS = frozenset(
    {Slot.head, Slot.face, Slot.top, Slot.bottom, Slot.shoes, Slot.accessory, Slot.back, Slot.hand}
)
PLACEABLE_SLOTS = frozenset({Slot.furniture, Slot.activity})


class AvatarManifest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    asset_id: str
    family_id: FamilyId
    rig_version: str
    body_variant: str = "base"
    mesh_topology_version: str
    uv_version: str
    morphs: dict[str, float] = Field(default_factory=dict)
    presets: dict[str, str] = Field(default_factory=dict)
    colors: dict[str, str] = Field(default_factory=dict)
    uri: str | None = None
    sha256: str | None = None


class LocalizedText(BaseModel):
    en: str
    ja: str
    vi: str


class ItemManifest(BaseModel):
    """Authoring-time description of an item (assets/catalog/*.json)."""

    model_config = ConfigDict(extra="forbid")
    sku: str = Field(pattern=r"^[a-z0-9_]{3,48}$")
    slot: Slot
    layer: Layer
    compatible_family_ids: list[FamilyId]
    rig_version_range: str = ">=1,<2"
    asset_version: str = "1"
    socket_id: Socket | None = None
    skinned_mesh_id: str | None = None
    body_morph_shapekeys: bool = False
    affordances: list[str] = Field(default_factory=list)
    footprint_radius_m: float = Field(default=0.4, ge=0, le=3)
    footprint_m: list[float] | None = Field(
        default=None,
        min_length=2,
        max_length=2,
        description="[w, d] metres of the occupancy box before rotation; default is a square of 2 x radius",
    )
    default_position: list[float] | None = Field(
        default=None,
        min_length=2,
        max_length=2,
        description="[x, z] metres from room centre, for starter auto-placement",
    )
    starter: bool = False
    name: LocalizedText
    description: LocalizedText | None = None
    prices: dict[str, int] = Field(default_factory=dict, description="currency -> amount in minor units")
    license_provenance: str
    collection: str | None = None
