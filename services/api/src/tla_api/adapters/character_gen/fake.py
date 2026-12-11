"""Deterministic, free stand-in for the character generator (dev and tests)."""

from __future__ import annotations

import hashlib

from ...core.plugins import AdapterContext, AdapterRegistry
from ...modules.factory.assets import tiny_glb, tiny_png
from ...ports.character_gen import GenAsset, Subject


def _rgb(*parts: object) -> tuple[int, int, int]:
    h = hashlib.sha256("|".join(map(str, parts)).encode()).digest()
    return h[0], h[1], h[2]


class FakeCharacterGenerator:
    def __init__(self, fail_mesh_times: int = 0) -> None:
        self.estimate_usd_micros = {"concept": 1, "mesh": 1, "expression": 1}
        self.calls: list[str] = []
        self._fail_mesh = fail_mesh_times

    async def concept(self, photo: bytes, *, brief: str, subject: Subject, seed: int) -> GenAsset:
        self.calls.append(f"concept:{brief}")
        return GenAsset(tiny_png(_rgb(photo[:64], brief, seed)), "image/png", 1, {"brief": brief})

    async def mesh(self, concept: bytes, *, seed: int) -> GenAsset:
        self.calls.append(f"mesh:{seed}")
        if self._fail_mesh > 0:
            self._fail_mesh -= 1
            return GenAsset(b"not a glb", "model/gltf-binary", 1)
        return GenAsset(tiny_glb(_rgb(concept, seed)), "model/gltf-binary", 1)

    async def expression(self, concept: bytes, *, expression: str, seed: int) -> GenAsset:
        self.calls.append(f"expression:{expression}")
        return GenAsset(tiny_png(_rgb(concept, expression)), "image/png", 1)


def _factory(ctx: AdapterContext) -> FakeCharacterGenerator:
    return FakeCharacterGenerator(fail_mesh_times=int(ctx.options.get("fail_mesh_times", 0)))


def register(registry: AdapterRegistry) -> None:
    registry.register("character_gen", "fake", _factory)
