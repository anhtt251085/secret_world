"""Character assembly: pick approved parts, morphs and a palette from a family library (spec v0.4 §19).

Pure Python, no I/O. A character is a record of part references, not a generated mesh. This module:

- `validate(lib, dna)`: the server's check that a record only uses certified parts, in combinations the
  library allows, with morphs inside their ranges and within the triangle budget;
- `assemble(lib, hints, count)`: a deterministic constrained beam search that proposes `count` different
  looks for a set of hints (species, style words, colours from a photo, parts the user already locked);
- `coverage(lib)`: how many valid part combinations each species really has (the honest version of
  "millions of combinations": conflicts and per-species parts cut the raw product down).

Hints are suggestions. Nothing here reads a face or infers anything about a person: colours and style words
come in as plain values, and every output is a combination of parts that already exist.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field

from .rng import rand, seed_from

SLOT_ORDER = ("body", "head", "ears", "eyes", "mouth", "nose", "hair", "tail", "tuft", "cheeks", "pattern")
REQUIRED_SLOTS = frozenset({"body", "head", "ears", "eyes", "mouth", "nose"})
ANY = "any"


@dataclass(frozen=True, slots=True)
class Part:
    part_id: str
    version: int
    slot: str
    species: frozenset[str]
    tags: frozenset[str] = frozenset()
    occupies: frozenset[str] = frozenset()
    body_variants: frozenset[str] = frozenset()  # empty = every variant
    triangles: int = 0

    @property
    def ref(self) -> str:
        return f"{self.part_id}@{self.version}"

    def fits(self, species: str, body_variant: str) -> bool:
        species_ok = ANY in self.species or species in self.species
        return species_ok and (not self.body_variants or body_variant in self.body_variants)


@dataclass(frozen=True, slots=True)
class Morph:
    min: float
    max: float
    default: float = 0.0


@dataclass(frozen=True)
class Library:
    family_id: str
    rig_version: str
    body_variants: tuple[str, ...]
    species: Mapping[str, Mapping[str, str]]  # species -> default palette (channel -> #rrggbb)
    parts: tuple[Part, ...]
    vocabulary: frozenset[str] = frozenset()
    morphs: Mapping[str, Morph] = field(default_factory=dict)
    palettes: tuple[Mapping[str, str], ...] = ()
    forbidden: frozenset[frozenset[str]] = frozenset()  # pairs of part ids
    max_triangles: int = 25_000

    def __post_init__(self) -> None:
        object.__setattr__(self, "_by_ref", {p.ref: p for p in self.parts})

    def part(self, ref: str) -> Part | None:
        return self._by_ref.get(ref)  # type: ignore[attr-defined]

    def options(self, slot: str, species: str, body_variant: str) -> list[Part]:
        return [p for p in self.parts if p.slot == slot and p.fits(species, body_variant)]


@dataclass(frozen=True)
class Hints:
    species: str | None = None
    tags: tuple[str, ...] = ()
    colors: tuple[str, ...] = ()  # most important first
    locked: Mapping[str, str] = field(default_factory=dict)  # slot -> part_id
    body_variant: str | None = None
    seed: int | None = None


@dataclass(frozen=True)
class Dna:
    species: str
    body_variant: str
    parts: Mapping[str, str]  # slot -> part_id@version
    morphs: Mapping[str, float]
    palette: Mapping[str, str]
    seed: int


@dataclass(frozen=True, slots=True)
class Violation:
    code: str
    detail: str = ""


# --- validation -------------------------------------------------------------------------------------------


def _clashes(chosen: Iterable[Part], candidate: Part, lib: Library) -> str | None:
    for p in chosen:
        if p.occupies & candidate.occupies:
            return "part_region_clash"
        if frozenset({p.part_id, candidate.part_id}) in lib.forbidden:
            return "part_forbidden_pair"
    return None


def validate(lib: Library, dna: Dna) -> list[Violation]:
    """Every problem with a record, in a stable order. Empty list = the record may be saved."""
    out: list[Violation] = []
    if dna.species not in lib.species:
        return [Violation("dna_unknown_species", dna.species)]
    if dna.body_variant not in lib.body_variants:
        return [Violation("dna_unknown_body_variant", dna.body_variant)]
    chosen: list[Part] = []
    for slot in SLOT_ORDER:
        ref = dna.parts.get(slot)
        if ref is None:
            if slot in REQUIRED_SLOTS:
                out.append(Violation("dna_missing_part", slot))
            continue
        part = lib.part(ref)
        if part is None:
            out.append(Violation("dna_unknown_part", ref))
            continue
        if part.slot != slot:
            out.append(Violation("dna_part_wrong_slot", f"{ref} in {slot}"))
            continue
        if not part.fits(dna.species, dna.body_variant):
            out.append(Violation("dna_part_incompatible", ref))
            continue
        clash = _clashes(chosen, part, lib)
        if clash:
            out.append(Violation(clash, ref))
            continue
        chosen.append(part)
    extra = sorted(set(dna.parts) - set(SLOT_ORDER))
    out.extend(Violation("dna_unknown_slot", s) for s in extra)
    for name, w in sorted(dna.morphs.items()):
        m = lib.morphs.get(name)
        if m is None:
            out.append(Violation("dna_unknown_morph", name))
        elif not m.min - 1e-9 <= w <= m.max + 1e-9:
            out.append(Violation("dna_morph_out_of_range", name))
    tris = sum(p.triangles for p in chosen)
    if tris > lib.max_triangles:
        out.append(Violation("dna_over_budget", str(tris)))
    return out


# --- colour -----------------------------------------------------------------------------------------------


def _lab(hex_color: str) -> tuple[float, float, float]:
    """sRGB hex -> CIE L*a*b* (D65)."""

    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (lin(int(hex_color[i : i + 2], 16) / 255) for i in (1, 3, 5))
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883

    def f(t: float) -> float:
        return t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116

    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def color_distance(a: str, b: str) -> float:
    """CIE76 delta E: about 2.3 is a just-noticeable difference."""
    return math.dist(_lab(a), _lab(b))


def _palette_for(
    lib: Library, species: str, colors: Sequence[str], k: int, seed: int, taken: frozenset[str] = frozenset()
) -> dict[str, str]:
    base = dict(lib.species[species])
    if not lib.palettes:
        return base
    if colors:
        # Snap the main colour to the nearest curated fur, then keep that swatch's harmony.
        swatch = min(lib.palettes, key=lambda p: color_distance(p.get("fur", "#000000"), colors[0]))
        merged = {**base, **swatch}
        if len(colors) > 1:
            accents = [p["accent"] for p in lib.palettes if "accent" in p]
            if accents:
                merged["accent"] = min(accents, key=lambda c: color_distance(c, colors[1]))
        return merged
    if k == 0:
        return base
    # Later looks walk through the curated swatches from a seeded start, so no two share a palette.
    start = int(rand(seed, 7_000) * len(lib.palettes))
    order = [lib.palettes[(start + k - 1 + i) % len(lib.palettes)] for i in range(len(lib.palettes))]
    fresh = next((p for p in order if p.get("fur") not in taken), order[0])
    return {**base, **fresh}


# --- assembly ---------------------------------------------------------------------------------------------


# Slots that change a character's silhouette or face the most: later looks should vary these first.
VISIBLE_SLOTS = frozenset({"hair", "ears", "eyes", "nose", "mouth", "cheeks", "tuft", "tail", "pattern"})
REPEAT_PENALTY_VISIBLE = 2.5  # more than one matching style word, so a fresh visible part wins
REPEAT_PENALTY = 0.8


def _score(part: Part, tags: frozenset[str], seed: int, k: int, used: Mapping[str, int]) -> float:
    jitter = rand(seed, seed_from(f"{k}:{part.ref}"))  # ties break differently for each look
    repeat = REPEAT_PENALTY_VISIBLE if part.slot in VISIBLE_SLOTS else REPEAT_PENALTY
    return 2.0 * len(part.tags & tags) + 0.9 * jitter - repeat * used.get(part.ref, 0)


def _search(
    lib: Library,
    species: str,
    body: str,
    hints: Hints,
    seed: int,
    k: int,
    beam: int,
    used: Mapping[str, int],
) -> list[Part] | None:
    tags = frozenset(hints.tags)
    states: list[tuple[float, list[Part]]] = [(0.0, [])]
    for slot in SLOT_ORDER:
        opts = lib.options(slot, species, body)
        if slot in hints.locked:
            opts = [p for p in opts if p.part_id == hints.locked[slot]]
        nxt: list[tuple[float, list[Part]]] = []
        for score, chosen in states:
            fitting = [p for p in opts if _clashes(chosen, p, lib) is None]
            if not fitting:
                if slot in REQUIRED_SLOTS or slot in hints.locked:
                    continue
                nxt.append((score, chosen))  # optional slot left empty
                continue
            nxt.extend((score + _score(p, tags, seed, k, used), [*chosen, p]) for p in fitting)
        if not nxt:
            return None
        nxt.sort(key=lambda s: (-s[0], [p.ref for p in s[1]]))
        states = nxt[:beam]
    for _, chosen in states:
        if sum(p.triangles for p in chosen) <= lib.max_triangles:
            return chosen
    return None


def _morphs(lib: Library, seed: int, k: int) -> dict[str, float]:
    out: dict[str, float] = {}
    for i, (name, m) in enumerate(sorted(lib.morphs.items())):
        if k == 0:
            out[name] = m.default
            continue
        span = (m.max - m.min) / 2
        w = m.default + (rand(seed, 9_000 + 31 * k + i) - 0.5) * span
        out[name] = round(min(m.max, max(m.min, w)), 3)
    return out


def _pick_species(lib: Library, hints: Hints, seed: int) -> str:
    if hints.species:
        return hints.species
    tags = frozenset(hints.tags)
    names = sorted(lib.species)

    def affinity(sp: str) -> float:
        own = [p for p in lib.parts if sp in p.species]
        return sum(len(p.tags & tags) for p in own) + rand(seed, 100 + names.index(sp))

    return max(names, key=affinity)


def assemble(lib: Library, hints: Hints, count: int = 3, beam: int = 24) -> list[Dna]:
    """Up to `count` distinct, valid looks for the hints. Same library + hints -> same looks."""
    if hints.species is not None and hints.species not in lib.species:
        return []
    if hints.body_variant is not None and hints.body_variant not in lib.body_variants:
        return []
    seed = hints.seed if hints.seed is not None else seed_from(repr(sorted(vars_of(hints).items())))
    species = _pick_species(lib, hints, seed)
    looks: list[Dna] = []
    seen: set[tuple[str, ...]] = set()
    used: dict[str, int] = {}  # parts already shown in earlier looks (diversity)
    for k in range(count * 4):
        if len(looks) >= count:
            break
        pick = 0 if k == 0 else int(rand(seed, 500 + k) * len(lib.body_variants))
        body = hints.body_variant or lib.body_variants[pick]
        chosen = _search(lib, species, body, hints, seed, k, beam, used)
        if chosen is None:
            continue
        key = (body, *sorted(p.ref for p in chosen))
        if key in seen:
            continue
        seen.add(key)
        dna = Dna(
            species=species,
            body_variant=body,
            parts={p.slot: p.ref for p in chosen},
            morphs=_morphs(lib, seed, k),
            palette=_palette_for(
                lib,
                species,
                hints.colors,
                len(looks),
                seed,
                frozenset(d.palette.get("fur", "") for d in looks),
            ),
            seed=seed,
        )
        if not validate(lib, dna):  # the search only builds valid looks; this guards future edits
            looks.append(dna)
            for p in chosen:
                used[p.ref] = used.get(p.ref, 0) + 1
    return looks


def vars_of(h: Hints) -> dict[str, object]:
    return {
        "species": h.species,
        "tags": tuple(sorted(h.tags)),
        "colors": tuple(h.colors),
        "locked": tuple(sorted(h.locked.items())),
        "body": h.body_variant,
    }


# --- coverage ---------------------------------------------------------------------------------------------


def coverage(lib: Library) -> dict[str, int]:
    """Valid part combinations per species (all body variants), counting a skipped optional slot as a choice
    only when no part fits there. Exact count by depth-first search with conflict pruning."""

    def count(species: str, body: str) -> int:
        slots = [lib.options(s, species, body) for s in SLOT_ORDER]

        def dfs(i: int, chosen: list[Part], tris: int) -> int:
            if i == len(SLOT_ORDER):
                return 1
            fitting = [p for p in slots[i] if _clashes(chosen, p, lib) is None]
            if not fitting:
                return 0 if SLOT_ORDER[i] in REQUIRED_SLOTS else dfs(i + 1, chosen, tris)
            total = 0
            for p in fitting:
                if tris + p.triangles <= lib.max_triangles:
                    total += dfs(i + 1, [*chosen, p], tris + p.triangles)
            return total

        return dfs(0, [], 0)

    return {sp: sum(count(sp, b) for b in lib.body_variants) for sp in sorted(lib.species)}
