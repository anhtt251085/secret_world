"""Scene contracts: room templates, EnvironmentDNA and the asset registry manifest (spec v0.4 §§18, 20).

All numbers are metres / degrees in the room's own frame: +Y up, the room centred at the origin on the
X/Z floor plane. Floats are finite (no NaN / inf) so a manifest can never poison a solver.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .assets import FamilyId, Slot, Socket

Metre = Annotated[float, Field(allow_inf_nan=False, ge=-100, le=100)]
Vec2 = Annotated[list[Metre], Field(min_length=2, max_length=2)]
Vec3 = Annotated[list[Metre], Field(min_length=3, max_length=3)]
VersionRef = Annotated[str, Field(pattern=r"^[a-z0-9_.\-]{2,96}@\d+\.\d+\.\d+$")]
SemVer = Annotated[str, Field(pattern=r"^\d+\.\d+\.\d+$")]
Size2 = Annotated[
    list[Annotated[float, Field(gt=0, le=100, allow_inf_nan=False)]], Field(min_length=2, max_length=2)
]
Yaw = Literal[0, 90, 180, 270]  # rotation whitelist for placed furniture


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Box(_Strict):
    """Axis-aligned box on the floor plane: centre [x, z] and size [w, d]."""

    center: Vec2
    size: Size2


class AnchorKind(StrEnum):
    sit = "sit"
    sleep = "sleep"
    read = "read"
    play = "play"
    item_slot = "item_slot"


class Anchor(_Strict):
    id: str = Field(pattern=r"^[a-z0-9_]{2,48}$")
    kind: AnchorKind
    position: Vec2
    yaw_deg: Yaw = 0
    accepts: list[str] = Field(default_factory=list, description="item affordances or slots allowed here")


class RoomTemplate(_Strict):
    """An authored room shell (L2 room, spec §20.1). Furniture is placed separately."""

    schema_: Literal["tla.room_template.v1"] = Field("tla.room_template.v1", alias="schema")
    id: str = Field(pattern=r"^room\.[a-z0-9_.]+$")
    version: SemVer
    size_m: Annotated[list[Annotated[float, Field(gt=1, le=40)]], Field(min_length=2, max_length=2)]
    grid_m: float = Field(0.25, gt=0, le=1)
    spawn: Vec2
    door: Vec2
    clearance_m: float = Field(0.25, ge=0, le=2, description="free border kept around every placed item")
    agent_radius_m: float = Field(0.2, gt=0, le=1)
    colliders: list[Box] = Field(default_factory=list, description="fixed shell geometry (pillars, counters)")
    anchors: list[Anchor] = Field(default_factory=list)

    @model_validator(mode="after")
    def _inside(self) -> RoomTemplate:
        hw, hd = self.size_m[0] / 2, self.size_m[1] / 2
        points = [("spawn", self.spawn), ("door", self.door), *((a.id, a.position) for a in self.anchors)]
        for name, (x, z) in points:
            if abs(x) > hw or abs(z) > hd:
                raise ValueError(f"{name} lies outside the room")
        if len({a.id for a in self.anchors}) != len(self.anchors):
            raise ValueError("duplicate anchor id")
        return self


class EnvironmentMode(StrEnum):
    static = "static"  # L0 backdrop
    hybrid = "hybrid"  # L1 2.5D layers
    room3d = "room3d"  # L2 modular 3D room
    district = "district"  # open-world district (later paid product)


class BackgroundLayer(_Strict):
    asset: VersionRef
    depth_order: int = Field(ge=0, le=16)
    parallax: float = Field(0.0, ge=0, le=1, allow_inf_nan=False)


class ScenePlacement(_Strict):
    instance_id: str = Field(pattern=r"^[A-Za-z0-9_\-]{1,64}$")
    sku: str = Field(pattern=r"^[a-z0-9_]{3,48}$")
    entitlement_id: str | None = None
    position_m: Vec3
    yaw_deg: float = Field(0.0, ge=-360, le=360, allow_inf_nan=False)
    anchor: str | None = None
    footprint_m: Size2 | None = Field(default=None, description="occupancy box [w, d] before rotation")


class EnvironmentDNA(_Strict):
    """Everything needed to rebuild a user's environment deterministically (spec §20.2 step 4)."""

    schema_: Literal["tla.environment.v1"] = Field("tla.environment.v1", alias="schema")
    template: VersionRef
    theme: str = Field(pattern=r"^[a-z0-9_.]{3,64}$", description="environment SKU / theme id")
    mode: EnvironmentMode
    camera: str = Field(pattern=r"^[a-z0-9_.]{3,64}$")
    layers: list[BackgroundLayer] = Field(default_factory=list, max_length=8)
    lighting: str = Field(pattern=r"^[a-z0-9_.]{2,48}$")
    weather: str | None = Field(default=None, pattern=r"^[a-z0-9_.]{2,48}$")
    ambient_sound: str | None = None
    bounds_m: Annotated[list[Annotated[float, Field(gt=0, le=1000)]], Field(min_length=2, max_length=2)]
    grid_m: float = Field(gt=0, le=1)
    spawn: Vec2
    door: Vec2 | None = None
    agent_radius_m: float = Field(0.2, gt=0, le=1)
    colliders: list[Box] = Field(default_factory=list)
    anchors: list[Anchor] = Field(default_factory=list)
    placements: list[ScenePlacement] = Field(default_factory=list, max_length=64)
    generation_job_id: str | None = None
    seed: int = Field(0, ge=0, le=2**31 - 1)
    revision: int = Field(ge=0)


# ---- Asset registry (spec §18.3) -------------------------------------------------------------------


class AssetKind(StrEnum):
    body = "body"
    part = "part"
    garment = "garment"
    rigid_prop = "rigid_prop"
    furniture = "furniture"
    background_layer = "background_layer"
    texture = "texture"
    animation = "animation"
    audio = "audio"
    room_template = "room_template"
    theme = "theme"


class AssetState(StrEnum):
    quarantine = "quarantine"
    rights_review = "rights_review"
    normalized = "normalized"
    validated = "validated"
    art_review = "art_review"
    approved = "approved"
    published = "published"
    retired = "retired"
    revoked = "revoked"


class Rights(_Strict):
    """What a licence permits. Unknown means *not* permitted for publishing (spec §18.3)."""

    commercial_game: bool = False
    client_delivery: bool = False
    in_game_sale: bool = False
    modification: bool = False
    standalone_redistribution: bool = False
    model_training: bool = False
    attribution_required: bool = False
    noncommercial_only: bool = False


class AssetLicense(_Strict):
    id: str = Field(pattern=r"^[a-z0-9_.\-]{3,64}$")
    supplier: str = Field(min_length=1, max_length=120)
    source_url: str | None = Field(default=None, max_length=500)
    spdx_or_custom: str = Field(
        min_length=2, max_length=64, description="e.g. CC0-1.0, CC-BY-4.0, owned-contract"
    )
    terms_url: str | None = Field(default=None, max_length=500)
    attribution: str | None = Field(default=None, max_length=300)
    rights: Rights = Field(default_factory=Rights)


class Attachment(_Strict):
    socket: Socket
    offset_m: Vec3 = Field(default_factory=lambda: [0.0, 0.0, 0.0])


class AssetQA(_Strict):
    status: Literal["pending", "passed", "failed"] = "pending"
    suite: str = "fit-v1"


class AssetManifest(_Strict):
    """`tla.asset.v1`: one immutable asset version as imported into the registry."""

    schema_: Literal["tla.asset.v1"] = Field("tla.asset.v1", alias="schema")
    id: str = Field(pattern=r"^[a-z0-9_.\-]{2,80}$")
    version: SemVer
    kind: AssetKind
    blob_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    size_bytes: int = Field(ge=1, le=64 * 1024 * 1024)
    content_type: str = Field(default="model/gltf-binary", max_length=64)
    family_ids: list[FamilyId] = Field(default_factory=list)
    rig_version: SemVer | None = None
    slot: Slot | None = None
    attachment: Attachment | None = None
    allowed_body_variants: list[str] = Field(default_factory=list)
    triangles: int | None = Field(default=None, ge=0, le=2_000_000)
    license_id: str
    dependencies: list[VersionRef] = Field(default_factory=list)
    qa: AssetQA = Field(default_factory=AssetQA)
    provenance: Literal["authored", "commissioned", "cc0_pack", "purchased_pack", "ai_generated"] = "authored"
