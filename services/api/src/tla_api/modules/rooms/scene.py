"""Room templates, server-side layout rules and EnvironmentDNA compilation (spec v0.4 §20.2–20.3)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from tla_behavior import scene
from tla_contracts import EnvironmentDNA, ItemManifest, RoomTemplate

from ...core.errors import AppError


@dataclass(frozen=True)
class Theme:
    mode: str
    camera: str
    lighting: str
    weather: str | None


class SceneLibrary:
    """Authored room templates and the theme map, loaded once from `assets/scenes`."""

    def __init__(self, root: Path) -> None:
        self.templates: dict[str, RoomTemplate] = {}
        for p in sorted(root.glob("room.*.json")):
            t = RoomTemplate.model_validate_json(p.read_text(encoding="utf-8"))
            self.templates[t.id] = t
        raw: dict[str, Any] = json.loads((root / "themes.json").read_text(encoding="utf-8"))
        self.default_template: str = raw["default_template"]
        self.themes = {k: Theme(**v) for k, v in raw["themes"].items()}
        self.fallback = Theme(**raw["fallback"])
        if self.default_template not in self.templates:
            raise ValueError(f"default room template {self.default_template} is missing")

    def template(self, template_id: str | None) -> RoomTemplate:
        default = self.templates[self.default_template]
        return self.templates.get(template_id or self.default_template) or default

    def theme(self, sku: str) -> Theme:
        return self.themes.get(sku, self.fallback)


def room_spec(t: RoomTemplate, width: float, depth: float) -> scene.RoomSpec:
    """The solver's view of a room. The stored room size wins (older rooms keep their size)."""
    return scene.RoomSpec(
        width=width,
        depth=depth,
        grid=t.grid_m,
        spawn=(t.spawn[0], t.spawn[1]),
        door=(t.door[0], t.door[1]),
        agent_radius=t.agent_radius_m,
        colliders=tuple(
            scene.Rect(b.center[0], b.center[1], b.size[0] / 2, b.size[1] / 2) for b in t.colliders
        ),
    )


def footprint(item: ItemManifest) -> tuple[float, float]:
    if item.footprint_m:
        return (item.footprint_m[0], item.footprint_m[1])
    side = max(2 * item.footprint_radius_m, 0.05)
    return (side, side)


def to_item(entity_id: str, item: ItemManifest, x: float, z: float, yaw: float) -> scene.Item:
    return scene.Item(entity_id, x, z, footprint(item), yaw, interactive=bool(item.affordances))


def check(spec: scene.RoomSpec, items: list[scene.Item], skus: dict[str, str]) -> None:
    """Raise the first violation as a localized 422 (the full list goes in `violations`)."""
    found = scene.validate(spec, items)
    if not found:
        return
    first = found[0]
    raise AppError(first.code, 422, sku=skus.get(first.item_id or "", ""), count=len(found))


def compile_dna(
    lib: SceneLibrary,
    *,
    template_id: str | None,
    environment_sku: str,
    size_m: tuple[float, float],
    placements: list[dict[str, Any]],
    revision: int,
    footprints: dict[str, tuple[float, float]] | None = None,
) -> EnvironmentDNA:
    t = lib.template(template_id)
    th = lib.theme(environment_sku)
    return EnvironmentDNA.model_validate(
        {
            "schema": "tla.environment.v1",
            "template": f"{t.id}@{t.version}",
            "theme": environment_sku,
            "mode": th.mode,
            "camera": th.camera,
            "lighting": th.lighting,
            "weather": th.weather,
            "bounds_m": list(size_m),
            "grid_m": t.grid_m,
            "spawn": t.spawn,
            "door": t.door,
            "agent_radius_m": t.agent_radius_m,
            "colliders": [b.model_dump() for b in t.colliders],
            "anchors": [a.model_dump() for a in t.anchors],
            "placements": [
                {
                    "instance_id": p["id"],
                    "sku": p["sku"],
                    "entitlement_id": p["entitlement_id"],
                    "position_m": [p["x"], 0.0, p["z"]],
                    "yaw_deg": p["rotation_deg"],
                    "footprint_m": list(footprints[p["sku"]])
                    if footprints and p["sku"] in footprints
                    else None,
                }
                for p in placements
            ],
            "revision": revision,
        }
    )
