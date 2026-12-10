from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st
from tla_behavior import (
    DEFAULT_CATALOG,
    NEED_KEYS,
    SimEvent,
    SimState,
    Traits,
    World,
    WorldObject,
    advance,
    initial_state,
    seed_from,
    validate_command,
)

T0 = 1_767_225_600  # 2026-01-01T00:00:00Z
ROOM = World(
    objects=(
        WorldObject("bed_1", frozenset({"sleep", "sit"})),
        WorldObject("chair_1", frozenset({"sit"})),
        WorldObject("book_1", frozenset({"read"})),
        WorldObject("ball_1", frozenset({"play"})),
    ),
    utc_offset_minutes=9 * 60,
)


def fresh(seed: str = "char-1") -> SimState:
    return initial_state(rng_seed=seed_from(seed), now=T0, traits=Traits(curiosity=0.8))


def test_same_inputs_same_outputs():
    a = advance(fresh(), T0 + 6 * 3600, world=ROOM)
    b = advance(fresh(), T0 + 6 * 3600, world=ROOM)
    assert a == b
    assert any(e.type == "action.started" for e in a.emitted)


def test_different_seeds_diverge():
    a = advance(fresh("a"), T0 + 6 * 3600, world=ROOM)
    b = advance(fresh("b"), T0 + 6 * 3600, world=ROOM)
    assert [e.payload.get("action") for e in a.emitted] != [e.payload.get("action") for e in b.emitted]


@settings(max_examples=60, deadline=None)
@given(split=st.integers(min_value=0, max_value=20 * 3600), seed=st.text(min_size=1, max_size=8))
def test_chunking_invariance(split: int, seed: str):
    """advance(T) == advance(advance(T1), T) for any T1 inside the detail window."""
    end = T0 + 20 * 3600
    whole = advance(fresh(seed), end, world=ROOM)
    first = advance(fresh(seed), T0 + split, world=ROOM)
    second = advance(first.state, end, world=ROOM)
    assert second.state == whole.state
    assert first.emitted + second.emitted == whole.emitted


@settings(max_examples=40, deadline=None)
@given(
    taps=st.lists(st.integers(min_value=0, max_value=10 * 3600), max_size=6),
    split=st.integers(min_value=0, max_value=10 * 3600),
)
def test_chunking_invariance_with_events(taps: list[int], split: int):
    events = [SimEvent("tap", T0 + t, seq=i) for i, t in enumerate(sorted(taps))]
    end = T0 + 10 * 3600
    whole = advance(fresh(), end, events, ROOM)
    first = advance(fresh(), T0 + split, [e for e in events if e.at <= T0 + split], ROOM)
    second = advance(first.state, end, [e for e in events if e.at > T0 + split], ROOM)
    assert second.state == whole.state


def test_needs_stay_in_bounds_over_a_month():
    res = advance(fresh(), T0 + 30 * 86400, world=ROOM, detail_window_s=10 * 86400 * 4)
    for k in NEED_KEYS:
        assert 0 <= res.state.needs[k] <= 1000


def test_long_absence_is_aggregated_and_bounded():
    res = advance(fresh(), T0 + 7 * 86400, world=ROOM)
    summaries = [e for e in res.emitted if e.type == "day.summarized"]
    assert 5 <= len(summaries) <= 7
    assert len(res.emitted) < 1000  # bounded catch-up
    assert res.state.last_sim_at == T0 + 7 * 86400


def test_command_requires_object():
    state = advance(fresh(), T0, world=World()).state
    assert validate_command(state, World(), "read").reason == "no_object"
    assert validate_command(state, ROOM, "read").target_id == "book_1"
    assert validate_command(state, ROOM, "read", "chair_1").reason == "invalid_target"
    assert validate_command(state, ROOM, "fly").reason == "unknown_action"
    assert validate_command(state, ROOM, "talk").reason == "not_allowed"


def test_command_event_starts_requested_action():
    start = advance(fresh(), T0, world=ROOM).state
    res = advance(start, T0 + 10, [SimEvent("command", T0 + 5, action_id="dance")], ROOM)
    started = [e for e in res.emitted if e.type == "action.started"]
    assert started[-1].payload["action"] == "dance"
    assert started[-1].payload["source"] == "command"


def test_tap_wakes_a_sleeper_with_surprise():
    state = fresh().with_(needs={"energy": 0, "fun": 500, "social": 500, "comfort": 500})
    night = T0 + 15 * 3600  # 00:00 local (UTC+9)
    state = state.with_(next_decision_at=night, last_sim_at=night)
    slept = advance(state, night, world=ROOM).state
    assert slept.current is not None and slept.current.action_id == "sleep"
    res = advance(slept, night + 60, [SimEvent("tap", night + 30)], ROOM)
    types = [(e.type, e.payload.get("action")) for e in res.emitted]
    assert ("action.interrupted", "sleep") in types
    assert ("action.started", "surprise") in types


def test_state_roundtrip():
    s = advance(fresh(), T0 + 3600, world=ROOM).state
    assert SimState.from_dict(s.to_dict()) == s


def test_time_never_goes_backwards():
    s = advance(fresh(), T0 + 100, world=ROOM).state
    res = advance(s, T0 + 50, world=ROOM)
    assert res.state == s and res.emitted == ()


def test_catalog_extension():
    from tla_behavior import ActionDef

    cat = DEFAULT_CATALOG.extend(
        [ActionDef("guitar", 300, affordance="music", trait_weights={"playfulness": 2})]
    )
    world = World(objects=(WorldObject("guitar_1", frozenset({"music"})),))
    state = advance(fresh(), T0, world=world, catalog=cat).state
    assert validate_command(state, world, "guitar", catalog=cat).ok
