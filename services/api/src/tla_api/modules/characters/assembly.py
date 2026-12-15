"""Part libraries and the server-side check of CharacterDNA (spec v0.4 §19)."""

from __future__ import annotations

from pathlib import Path

from tla_behavior import assembly as asm
from tla_contracts import CharacterDNA, PartLibrary, StyleHints

from ...core.errors import AppError


def to_engine(lib: PartLibrary) -> asm.Library:
    return asm.Library(
        family_id=lib.family_id.value,
        rig_version=lib.rig_version,
        body_variants=tuple(lib.body_variants),
        species={s.id: {k.value: v for k, v in s.palette.items()} for s in lib.species},
        parts=tuple(
            asm.Part(
                part_id=p.part_id,
                version=p.version,
                slot=p.slot.value,
                species=frozenset(p.species),
                tags=frozenset(p.tags),
                occupies=frozenset(p.occupies),
                body_variants=frozenset(p.body_variants),
                triangles=p.triangles,
            )
            for p in lib.parts
        ),
        vocabulary=frozenset(lib.vocabulary),
        morphs={k: asm.Morph(m.min, m.max, m.default) for k, m in lib.morphs.items()},
        palettes=tuple({k.value: v for k, v in p.items()} for p in lib.palettes),
        forbidden=frozenset(frozenset(pair) for pair in lib.forbidden),
        max_triangles=lib.max_triangles,
    )


def dna_to_engine(dna: CharacterDNA) -> asm.Dna:
    return asm.Dna(
        species=dna.species,
        body_variant=dna.body_variant_id,
        parts={k.value: v for k, v in dna.parts.items()},
        morphs=dict(dna.morphs),
        palette={k.value: v for k, v in dna.palette.items()},
        seed=dna.seed,
    )


class PartsLibrary:
    """Every `assets/characters/*.parts.json`, loaded once."""

    def __init__(self, root: Path) -> None:
        self.libraries: dict[str, PartLibrary] = {}
        self.engines: dict[str, asm.Library] = {}
        self.coverage: dict[str, dict[str, int]] = {}
        for p in sorted(root.glob("*.parts.json")):
            lib = PartLibrary.model_validate_json(p.read_text(encoding="utf-8"))
            fam = lib.family_id.value
            self.libraries[fam] = lib
            self.engines[fam] = to_engine(lib)
            self.coverage[fam] = asm.coverage(self.engines[fam])

    def get(self, family_id: str) -> tuple[PartLibrary, asm.Library]:
        if family_id not in self.libraries:
            raise AppError("family_has_no_parts", 422, family=family_id)
        return self.libraries[family_id], self.engines[family_id]

    def check(self, family_id: str, dna: CharacterDNA) -> None:
        """Reject a record that uses unknown, incompatible or clashing parts, or out-of-range morphs."""
        if dna.family_id.value != family_id:
            raise AppError("dna_family_mismatch", 422, family=family_id)
        lib, engine = self.get(family_id)
        if dna.rig_version != lib.rig_version:
            raise AppError("dna_rig_mismatch", 422, rig=lib.rig_version)
        problems = asm.validate(engine, dna_to_engine(dna))
        if problems:
            first = problems[0]
            raise AppError(first.code, 422, detail=first.detail, count=len(problems))

    def assemble(self, family_id: str, hints: StyleHints, count: int) -> list[CharacterDNA]:
        lib, engine = self.get(family_id)
        unknown = [t for t in hints.tags if t not in lib.vocabulary]
        if unknown:
            raise AppError("style_tag_unknown", 422, tag=unknown[0])
        if hints.species is not None and hints.species not in engine.species:
            raise AppError("dna_unknown_species", 422, detail=hints.species, count=1)
        looks = asm.assemble(
            engine,
            asm.Hints(
                species=hints.species,
                tags=tuple(hints.tags),
                colors=tuple(hints.colors),
                locked={k.value: v for k, v in hints.locked.items()},
                body_variant=hints.body_variant_id,
                seed=hints.seed,
            ),
            count=count,
        )
        return [
            CharacterDNA(
                family_id=lib.family_id,
                rig_version=lib.rig_version,
                species=d.species,
                body_variant_id=d.body_variant,
                parts=d.parts,  # type: ignore[arg-type]
                morphs=dict(d.morphs),
                palette=d.palette,  # type: ignore[arg-type]
                seed=d.seed,
            )
            for d in looks
        ]
