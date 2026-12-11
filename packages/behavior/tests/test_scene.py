"""Gate A4 (spec v0.4 §22): the room solver rejects every invalid placement, never approves a layout with
an unreachable interaction, and is deterministic."""

from __future__ import annotations

import math
import random

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from tla_behavior.scene import Grid, Item, Rect, RoomSpec, astar, solve, validate

ROOM = RoomSpec(width=6, depth=6, grid=0.25, spawn=(0.0, 1.5), door=(0.0, 2.6))


def codes(vs):
    return [v.code for v in vs]


def test_empty_room_is_valid_and_door_reachable():
    assert validate(ROOM, []) == []
    g = Grid.build(ROOM, [])
    path = astar(g, g.cell(*ROOM.spawn), g.cell(*ROOM.door))
    assert path is not None and path[0] == g.cell(*ROOM.spawn)


def test_out_of_bounds_and_overlap():
    assert codes(validate(ROOM, [Item("a", 2.9, 0, (0.4, 0.4))])) == ["layout_out_of_bounds"]
    assert codes(validate(ROOM, [Item("a", 0, 0, (1, 1)), Item("b", 0.5, 0, (1, 1))])) == ["layout_overlap"]
    # Touching edges is fine.
    assert validate(ROOM, [Item("a", 0, 0, (1, 1)), Item("b", 1.0, 0, (1, 1))]) == []
    # NaN never passes.
    assert "layout_out_of_bounds" in codes(validate(ROOM, [Item("a", math.nan, 0, (1, 1))]))


def test_rotation_swaps_footprint():
    long = Item("sofa", 2.4, 0, (2.0, 0.6), yaw_deg=0)
    assert codes(validate(ROOM, [long])) == ["layout_out_of_bounds"]
    assert validate(ROOM, [Item("sofa", 2.4, 0, (2.0, 0.6), yaw_deg=90)]) == []


def test_blocking_spawn_door_and_interaction():
    assert codes(validate(ROOM, [Item("bed", 0, 1.5, (1, 1))])) == ["layout_blocks_spawn"]
    # A full-width wall of shelves between spawn and door.
    wall = [Item(f"w{i}", -2.5 + i, 2.4, (1.0, 0.3)) for i in range(6)]
    assert "layout_blocks_door" in codes(validate(ROOM, wall))
    # A chair boxed in by four cabinets: nothing can reach it.
    chair = Item("chair", -2.0, -2.0, (0.5, 0.5), interactive=True)
    box = [
        Item("c1", -2.0, -1.0, (2.0, 0.6)),
        Item("c2", -1.0, -2.25, (0.6, 1.5)),
    ]
    assert codes(validate(ROOM, [chair, *box])) == ["layout_unreachable"]
    assert validate(ROOM, [chair]) == []


def _path_ok(g: Grid, path):
    for a, b in zip(path, path[1:], strict=False):
        di, dk = b[0] - a[0], b[1] - a[1]
        assert max(abs(di), abs(dk)) == 1
        assert g.free(b)
        if di and dk:
            assert g.free((a[0] + di, a[1])) and g.free((a[0], a[1] + dk))


item_st = st.builds(
    Item,
    id=st.sampled_from(["a", "b", "c", "d", "e", "f"]),
    x=st.floats(-3.2, 3.2, allow_nan=False),
    z=st.floats(-3.2, 3.2, allow_nan=False),
    size=st.tuples(st.floats(0.2, 2.0), st.floats(0.2, 2.0)),
    yaw_deg=st.sampled_from([0.0, 90.0, 180.0, 270.0, 45.0]),
    interactive=st.booleans(),
)


@settings(max_examples=100, deadline=None)
@given(st.lists(item_st, max_size=6, unique_by=lambda it: it.id))
def test_validate_matches_independent_oracle(items):
    """100 random layouts: the verdict equals a brute-force oracle, and is deterministic."""
    got = validate(ROOM, items)
    assert got == validate(ROOM, items)
    rects = [it.rect() for it in items]
    geometric_bad = any(abs(r.cx) + r.hx > 3 + 1e-9 or abs(r.cz) + r.hz > 3 + 1e-9 for r in rects) or any(
        rects[i].overlaps(rects[j]) for i in range(len(rects)) for j in range(i + 1, len(rects))
    )
    if geometric_bad:
        assert got and got[0].code in {"layout_out_of_bounds", "layout_overlap"}
        return
    g = Grid.build(ROOM, rects)
    spawn = g.cell(*ROOM.spawn)
    if not g.free(spawn):
        assert codes(got) == ["layout_blocks_spawn"]
        return
    # Oracle: reachability by A* (a different algorithm from the flood fill inside validate).
    door_ok = astar(g, spawn, g.cell(*ROOM.door)) is not None
    assert ("layout_blocks_door" in codes(got)) == (not door_ok)
    for it, r in zip(items, rects, strict=True):
        if not it.interactive:
            continue
        reach = ROOM.reach + ROOM.agent_radius
        cells = [
            (i, k)
            for i in range(g.nx)
            for k in range(g.nz)
            if g.free((i, k)) and r.distance_to(*g.center((i, k))) <= reach + 1e-9
        ]
        paths = [astar(g, spawn, c) for c in cells]
        for p in paths:
            if p:
                _path_ok(g, p)
        reachable = any(p is not None for p in paths)
        flagged = any(v.code == "layout_unreachable" and v.item_id == it.id for v in got)
        assert flagged == (not reachable)


@settings(max_examples=40, deadline=None)
@given(st.lists(item_st, max_size=5, unique_by=lambda it: it.id), st.integers(0, 10_000))
def test_solver_output_is_always_valid_and_deterministic(items, seed):
    rnd = random.Random(seed)
    wanted = [Item(it.id, it.x, it.z, it.size, rnd.choice([0.0, 90.0]), it.interactive) for it in items]
    placed, unplaced = solve(ROOM, [], wanted)
    assert validate(ROOM, placed) == []
    assert {p.id for p in placed} | set(unplaced) == {w.id for w in wanted}
    assert (placed, unplaced) == solve(ROOM, [], wanted)


def test_solver_uses_candidates_and_respects_fixed():
    fixed = [Item("bed", -2.0, -2.0, (1.8, 1.8), interactive=True)]
    want = [Item("chair", -2.0, -2.0, (0.6, 0.6), interactive=True)]  # wants the bed's spot
    placed, unplaced = solve(ROOM, fixed, want, candidates={"chair": [(1.5, -1.5, 0.0)]})
    assert unplaced == []
    chair = next(p for p in placed if p.id == "chair")
    assert (chair.x, chair.z) == (1.5, -1.5)
    with pytest.raises(ValueError):
        solve(ROOM, [Item("x", 9, 9, (1, 1))], [])


def test_rect_distance():
    r = Rect(0, 0, 1, 1)
    assert r.distance_to(0.5, 0.5) == 0 and r.distance_to(2, 1) == pytest.approx(1.0)
