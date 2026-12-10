"""`advance()` — the single entry point of the simulation.

One function serves both live rooms and offline catch-up:

* Decisions happen only at action boundaries (``state.next_decision_at``) or when an external
  event arrives. There is no fixed tick.
* Need effects are applied when an action completes (or pro-rated when it is interrupted).
  Calling ``advance`` mid-action therefore changes nothing but ``last_sim_at``, which is what
  makes the result independent of how a time span is chunked (see the property tests).
* Gaps longer than ``detail_window_s`` are aggregated into ``day.summarized`` events instead of
  being simulated step by step, which bounds catch-up cost.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from .catalog import DEFAULT_CATALOG, REACTIONS, ActionCatalog
from .model import (
    NEED_KEYS,
    AdvanceResult,
    CurrentAction,
    Emitted,
    SimEvent,
    SimState,
    World,
    clamp_need,
)
from .planner import choose_action, choose_highlights
from .rng import rand

DETAIL_WINDOW_S = 24 * 3600
MAX_SUMMARY_DAYS = 30
DEFAULT_MAX_STEPS = 5000
RESTED_NEEDS = {"energy": 800, "fun": 500, "social": 400, "comfort": 600}


@dataclass(frozen=True)
class CommandCheck:
    ok: bool
    reason: str | None = None
    target_id: str | None = None


def validate_command(
    state: SimState,
    world: World,
    action_id: str,
    target_id: str | None = None,
    catalog: ActionCatalog = DEFAULT_CATALOG,
) -> CommandCheck:
    """Check whether a requested action (from the user or an LLM proposal) can start now."""
    action = catalog.get(action_id)
    if action is None:
        return CommandCheck(False, "unknown_action")
    if not action.commandable:
        return CommandCheck(False, "not_allowed")
    if state.current is not None:
        current = catalog.get(state.current.action_id)
        if current is not None and not current.interruptible:
            return CommandCheck(False, "busy")
    resolved: str | None = None
    if action.affordance:
        if target_id is not None:
            obj = world.object(target_id)
            if obj is None or action.affordance not in obj.affordances:
                return CommandCheck(False, "invalid_target")
            resolved = obj.id
        else:
            obj = world.first_with(action.affordance)
            if obj is None:
                return CommandCheck(False, "no_object")
            resolved = obj.id
    elif target_id is not None:
        return CommandCheck(False, "invalid_target")
    if state.needs.get("energy", 0) < action.min_energy:
        return CommandCheck(False, "too_tired")
    return CommandCheck(True, None, resolved)


def advance(
    state: SimState,
    until: int,
    events: list[SimEvent] | tuple[SimEvent, ...] = (),
    world: World | None = None,
    catalog: ActionCatalog = DEFAULT_CATALOG,
    *,
    detail_window_s: int = DETAIL_WINDOW_S,
    max_steps: int = DEFAULT_MAX_STEPS,
) -> AdvanceResult:
    world = world or World()
    if until < state.last_sim_at:
        return AdvanceResult(state, ())  # time never goes backwards; nothing to do

    # Late events (older than the last simulated instant) are applied "now".
    queue = sorted(
        (e if e.at >= state.last_sim_at else _retime(e, state.last_sim_at) for e in events if e.at <= until),
        key=lambda e: (e.at, e.seq),
    )
    emitted: list[Emitted] = []

    aggregate_to = until - detail_window_s
    if queue:
        aggregate_to = min(aggregate_to, queue[0].at)
    if aggregate_to - state.last_sim_at > detail_window_s:
        state, summaries = _aggregate(state, aggregate_to, world, catalog)
        emitted.extend(summaries)

    steps = 0
    i = 0
    capped = False
    while True:
        next_event = queue[i] if i < len(queue) else None
        if next_event is not None and next_event.at <= state.next_decision_at:
            state = _handle_event(state, next_event, world, catalog, emitted)
            i += 1
        elif state.next_decision_at <= until:
            state = _decide(state, state.next_decision_at, world, catalog, emitted)
        else:
            break
        steps += 1
        if steps >= max_steps:
            capped = True
            break

    if not capped:
        state = state.with_(last_sim_at=max(state.last_sim_at, until))
    return AdvanceResult(state, tuple(emitted), capped)


# -- internals ----------------------------------------------------------------------------


def _retime(e: SimEvent, at: int) -> SimEvent:
    return SimEvent(kind=e.kind, at=at, seq=e.seq, action_id=e.action_id, target_id=e.target_id)


def _apply_effects(
    needs: dict[str, int], effects: dict[str, int] | object, fraction_num: int, fraction_den: int
):
    out = dict(needs)
    for key, delta in dict(effects).items():  # type: ignore[call-overload]
        if key in out:
            out[key] = clamp_need(out[key] + (delta * fraction_num) // fraction_den)
    return out


def _finish_current(
    state: SimState, at: int, catalog: ActionCatalog, emitted: list[Emitted], *, interrupted: bool
) -> SimState:
    cur = state.current
    if cur is None:
        return state
    action = catalog.get(cur.action_id)
    needs = dict(state.needs)
    cooldowns = dict(state.cooldowns)
    if action is not None:
        total = max(1, cur.ends_at - cur.started_at)
        done = max(0, min(total, at - cur.started_at))
        needs = _apply_effects(needs, action.need_effects, done if interrupted else total, total)
        if action.cooldown_s:
            cooldowns[action.id] = at + action.cooldown_s
    payload = {"action": cur.action_id, "target_id": cur.target_id, "started_at": cur.started_at}
    emitted.append(Emitted("action.interrupted" if interrupted else "action.completed", at, payload))
    recent = (state.recent + (cur.action_id,))[-3:]
    return state.with_(current=None, needs=needs, cooldowns=cooldowns, recent=recent)


def _start(
    state: SimState,
    action_id: str,
    target_id: str | None,
    at: int,
    catalog: ActionCatalog,
    emitted: list[Emitted],
    *,
    source: str,
) -> SimState:
    action = catalog.get(action_id)
    assert action is not None
    ends_at = at + action.duration_s
    emitted.append(
        Emitted(
            "action.started",
            at,
            {
                "action": action_id,
                "target_id": target_id,
                "duration_s": action.duration_s,
                "ends_at": ends_at,
                "source": source,
            },
        )
    )
    return state.with_(current=CurrentAction(action_id, at, ends_at, target_id), next_decision_at=ends_at)


def _decide(
    state: SimState, at: int, world: World, catalog: ActionCatalog, emitted: list[Emitted]
) -> SimState:
    if state.current is not None and state.current.ends_at <= at:
        state = _finish_current(state, at, catalog, emitted, interrupted=False)
    elif state.current is not None:
        return state.with_(next_decision_at=state.current.ends_at)
    choice, counter = choose_action(state, at, world, catalog)
    state = state.with_(rng_counter=counter)
    return _start(state, choice.action_id, choice.target_id, at, catalog, emitted, source="autonomous")


def _interrupt_if_possible(
    state: SimState, at: int, catalog: ActionCatalog, emitted: list[Emitted]
) -> SimState | None:
    if state.current is None:
        return state
    if state.current.ends_at <= at:
        return _finish_current(state, at, catalog, emitted, interrupted=False)
    current = catalog.get(state.current.action_id)
    if current is not None and not current.interruptible:
        return None
    return _finish_current(state, at, catalog, emitted, interrupted=True)


def _handle_event(
    state: SimState, ev: SimEvent, world: World, catalog: ActionCatalog, emitted: list[Emitted]
) -> SimState:
    if ev.kind == "command":
        check = validate_command(state, world, ev.action_id or "", ev.target_id, catalog)
        if not check.ok:
            emitted.append(
                Emitted("action.rejected", ev.at, {"action": ev.action_id, "reason": check.reason})
            )
            return state
        interrupted = _interrupt_if_possible(state, ev.at, catalog, emitted)
        assert interrupted is not None  # validate_command already checked interruptibility
        return _start(
            interrupted, ev.action_id or "", check.target_id, ev.at, catalog, emitted, source="command"
        )

    if ev.kind == "tap":
        interrupted = _interrupt_if_possible(state, ev.at, catalog, emitted)
        if interrupted is None:
            return state  # busy with a non-interruptible reaction; ignore the tap
        reactions = [r for r in REACTIONS if r in catalog]
        if not reactions:
            return interrupted.with_(next_decision_at=ev.at)
        was_sleeping = state.current is not None and state.current.action_id == "sleep"
        if was_sleeping and "surprise" in reactions:
            pick = "surprise"
        else:
            r = rand(interrupted.rng_seed, interrupted.rng_counter)
            pick = reactions[int(r * len(reactions)) % len(reactions)]
            interrupted = interrupted.with_(rng_counter=interrupted.rng_counter + 1)
        return _start(interrupted, pick, None, ev.at, catalog, emitted, source="tap")

    if ev.kind == "dialogue":
        interrupted = _interrupt_if_possible(state, ev.at, catalog, emitted)
        if interrupted is None or "talk" not in catalog:
            return state
        return _start(interrupted, "talk", None, ev.at, catalog, emitted, source="dialogue")

    if ev.kind == "world_changed":
        cur = state.current
        if cur is not None and cur.target_id is not None and world.object(cur.target_id) is None:
            state = _finish_current(state, ev.at, catalog, emitted, interrupted=True)
            return state.with_(next_decision_at=ev.at)
        return state

    raise ValueError(f"unknown event kind {ev.kind!r}")


def _aggregate(
    state: SimState, to_t: int, world: World, catalog: ActionCatalog
) -> tuple[SimState, list[Emitted]]:
    """Summarise a long absence as per-day highlights instead of simulating every step."""
    emitted: list[Emitted] = []
    offset = timedelta(minutes=world.utc_offset_minutes)
    start_day = (datetime.fromtimestamp(state.last_sim_at, UTC) + offset).date()
    end_day = (datetime.fromtimestamp(to_t, UTC) + offset).date()
    days = (end_day - start_day).days
    counter = state.rng_counter
    first = max(1, days - MAX_SUMMARY_DAYS + 1)
    if days > MAX_SUMMARY_DAYS:
        emitted.append(
            Emitted(
                "day.summarized",
                to_t,
                {"date": None, "skipped_days": days - MAX_SUMMARY_DAYS, "highlights": []},
            )
        )
    for d in range(first, days + 1):
        day = start_day + timedelta(days=d)
        highlights, counter = choose_highlights(state.with_(rng_counter=counter), world, catalog, k=3)
        emitted.append(Emitted("day.summarized", to_t, {"date": day.isoformat(), "highlights": highlights}))
    if state.current is not None:
        emitted.insert(
            0,
            Emitted(
                "action.completed",
                state.current.ends_at,
                {
                    "action": state.current.action_id,
                    "target_id": state.current.target_id,
                    "started_at": state.current.started_at,
                },
            ),
        )
    needs = {k: RESTED_NEEDS.get(k, state.needs.get(k, 500)) for k in NEED_KEYS}
    new_state = state.with_(
        current=None,
        needs=needs,
        cooldowns={},
        recent=(),
        rng_counter=counter,
        next_decision_at=to_t,
        last_sim_at=to_t,
    )
    return new_state, emitted
