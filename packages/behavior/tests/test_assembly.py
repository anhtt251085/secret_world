"""Character assembly (spec v0.4 §19): every proposed look is valid, the search is deterministic, and the
server check rejects records that break the library's rules."""

from __future__ import annotations

import dataclasses
import itertools

from hypothesis import given, settings
from hypothesis import strategies as st
from tla_behavior.assembly import (
    SLOT_ORDER,
    Dna,
    Hints,
    Library,
    Morph,
    Part,
    assemble,
    color_distance,
    coverage,
    validate,
)

ANY = frozenset({"any"})


def P(pid, slot, species=ANY, tags=(), occ=(), tris=100, bv=()):
    return Part(pid, 1, slot, frozenset(species), frozenset(tags), frozenset(occ), frozenset(bv), tris)


LIB = Library(
    family_id="chibi_biped_v1",
    rig_version="1.0.0",
    body_variants=("round", "slim"),
    species={
        "cat": {"fur": "#ffb36b", "belly": "#fff3e4", "accent": "#ff8fb1"},
        "bunny": {"fur": "#cdb8ff", "belly": "#fff4fa", "accent": "#ff9fcf"},
    },
    parts=(
        P("body_soft", "body", tags=("round",), occ=("torso",), bv=("round",)),
        P("body_slim", "body", tags=("sporty",), occ=("torso",), bv=("slim",)),
        P("head_round", "head", tags=("round", "cute")),
        P("head_bean", "head", tags=("cool",)),
        P("ears_cat", "ears", {"cat"}, ("cheeky",), ("ears_top",)),
        P("ears_cat_fold", "ears", {"cat"}, ("calm",), ("ears_side",)),
        P("ears_bunny_long", "ears", {"bunny"}, ("elegant",), ("ears_top", "crown")),
        P("ears_bunny_lop", "ears", {"bunny"}, ("sleepy",), ("ears_side",)),
        P("eyes_sparkle", "eyes", tags=("cute",)),
        P("eyes_sleepy", "eyes", tags=("sleepy",)),
        P("mouth_smile", "mouth", tags=("cute",)),
        P("mouth_fang", "mouth", tags=("cheeky",)),
        P("nose_button", "nose"),
        P("tail_cat", "tail", {"cat"}),
        P("tail_puff", "tail", {"bunny"}),
        P("tuft_curl", "tuft", tags=("cute",), occ=("crown",)),
        P("tuft_spiky", "tuft", tags=("cool",), occ=("crown",)),
        P("pattern_socks", "pattern", tags=("sporty",)),
        P("pattern_solid", "pattern"),
    ),
    vocabulary=frozenset({"round", "sporty", "cute", "cool", "cheeky", "calm", "elegant", "sleepy"}),
    morphs={"eye_size": Morph(-0.2, 0.5, 0.15), "head_width": Morph(-0.4, 0.4, 0.0)},
    palettes=(
        {"fur": "#ffb36b", "accent": "#ff8fb1"},
        {"fur": "#8fd9c8", "accent": "#ffcf6b"},
        {"fur": "#5b5a6e", "accent": "#ffd36b"},
    ),
    forbidden=frozenset({frozenset({"eyes_sleepy", "mouth_fang"})}),
    max_triangles=25_000,
)

hints_st = st.builds(
    Hints,
    species=st.sampled_from([None, "cat", "bunny"]),
    tags=st.lists(st.sampled_from(sorted(LIB.vocabulary)), max_size=4).map(tuple),
    colors=st.lists(st.sampled_from(["#ff0000", "#00ffaa", "#222233", "#ffffff"]), max_size=2).map(tuple),
    seed=st.one_of(st.none(), st.integers(0, 2**40)),
)


@settings(max_examples=150, deadline=None)
@given(hints_st, st.integers(1, 5))
def test_every_proposed_look_is_valid_distinct_and_deterministic(hints, count):
    looks = assemble(LIB, hints, count)
    assert 1 <= len(looks) <= count
    for d in looks:
        assert validate(LIB, d) == []
        if hints.species:
            assert d.species == hints.species
        assert set(d.palette) >= {"fur", "belly", "accent"}
    keys = {(d.body_variant, *sorted(d.parts.values())) for d in looks}
    assert len(keys) == len(looks)
    assert assemble(LIB, hints, count) == looks


def test_region_rule_bunny_long_ears_never_with_a_crown_tuft():
    looks = assemble(LIB, Hints(species="bunny", tags=("elegant", "cool")), 6)
    long_eared = [d for d in looks if d.parts["ears"] == "ears_bunny_long@1"]
    assert long_eared, "elegant should pick the long ears"
    assert all("tuft" not in d.parts for d in long_eared)


def test_tags_steer_choices_and_locks_are_kept():
    cute = assemble(LIB, Hints(species="cat", tags=("cute",), seed=1), 1)[0]
    assert cute.parts["head"] == "head_round@1" and cute.parts["eyes"] == "eyes_sparkle@1"
    locked = assemble(LIB, Hints(species="cat", tags=("cute",), locked={"eyes": "eyes_sleepy"}, seed=1), 3)
    assert locked and all(d.parts["eyes"] == "eyes_sleepy@1" for d in locked)
    assert all(d.parts["mouth"] != "mouth_fang@1" for d in locked)  # forbidden with sleepy eyes


def test_impossible_requests_return_nothing():
    assert assemble(LIB, Hints(species="dragon")) == []
    assert assemble(LIB, Hints(species="cat", locked={"ears": "ears_bunny_long"})) == []


def test_photo_colours_snap_to_curated_swatches():
    d = assemble(LIB, Hints(species="cat", colors=("#7fdcc5", "#ffd000"), seed=3), 1)[0]
    assert d.palette["fur"] == "#8fd9c8"
    assert d.palette["accent"] in {p["accent"] for p in LIB.palettes}
    assert color_distance("#ffffff", "#ffffff") == 0
    assert color_distance("#000000", "#ffffff") > 99


def _good() -> Dna:
    return assemble(LIB, Hints(species="cat", seed=5), 1)[0]


def _with(d: Dna, **kw) -> Dna:
    return Dna(**{**d.__dict__, **kw})


def test_validate_rejects_bad_records():
    d = _good()
    parts = dict(d.parts)

    def code(**kw):
        return [v.code for v in validate(LIB, _with(d, **kw))]

    assert code(species="dragon") == ["dna_unknown_species"]
    assert code(body_variant="huge") == ["dna_unknown_body_variant"]
    assert code(parts={k: v for k, v in parts.items() if k != "eyes"}) == ["dna_missing_part"]
    assert code(parts={**parts, "ears": "ears_bunny_lop@1"}) == ["dna_part_incompatible"]
    assert code(parts={**parts, "ears": "ears_cat@9"}) == ["dna_unknown_part"]
    assert code(parts={**parts, "ears": "eyes_sparkle@1"}) == ["dna_part_wrong_slot"]
    assert code(parts={**parts, "eyes": "eyes_sleepy@1", "mouth": "mouth_fang@1"}) == ["part_forbidden_pair"]
    assert code(parts={**parts, "wings": "tail_cat@1"}) == ["dna_unknown_slot"]
    assert code(morphs={"eye_size": 0.9}) == ["dna_morph_out_of_range"]
    assert code(morphs={"nose_length": 0.1}) == ["dna_unknown_morph"]
    body = "body_soft@1" if d.body_variant == "slim" else "body_slim@1"
    assert code(parts={**parts, "body": body}) == ["dna_part_incompatible"]


def test_over_budget():
    heavy = dataclasses.replace(LIB, max_triangles=500)  # every part is 100 triangles
    assert assemble(heavy, Hints(species="cat")) == []
    assert any(v.code == "dna_over_budget" for v in validate(heavy, _good()))


def _brute_force(lib: Library, species: str) -> int:
    total = 0
    for body in lib.body_variants:
        per_slot = [[p for p in lib.parts if p.slot == s and p.fits(species, body)] for s in SLOT_ORDER]
        for combo in itertools.product(*[[*opts, None] for opts in per_slot]):
            parts = {p.slot: p.ref for p in combo if p is not None}
            if validate(lib, Dna(species, body, parts, {}, {}, 0)):
                continue
            # An optional slot counts as empty only when nothing fits there (the assembler's rule).
            if all(
                combo[i] is not None
                or all(validate(lib, Dna(species, body, {**parts, s: p.ref}, {}, {}, 0)) for p in per_slot[i])
                for i, s in enumerate(SLOT_ORDER)
            ):
                total += 1
    return total


def test_coverage_matches_brute_force():
    got = coverage(LIB)
    assert got == {sp: _brute_force(LIB, sp) for sp in LIB.species}
    # The raw product overstates variety: conflicts and per-species parts cut it down.
    assert got["bunny"] < 2 * 2 * 2 * 2 * 2 * 1 * 1 * 2 * 2


def test_later_looks_change_visible_parts_and_palettes():
    looks = assemble(LIB, Hints(species="bunny", tags=("sleepy",), seed=11), 3)
    assert len(looks) == 3
    assert looks[0].parts["ears"] == "ears_bunny_lop@1"  # the best match still comes first
    visible = [tuple(d.parts.get(s) for s in ("ears", "eyes", "tuft", "pattern")) for d in looks]
    for a, b in itertools.combinations(visible, 2):
        assert sum(x != y for x, y in zip(a, b, strict=True)) >= 2, visible
    assert len({d.palette["fur"] for d in looks}) == 3
