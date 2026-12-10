"""Utility planner: score every available action, then sample one with seeded randomness."""

from __future__ import annotations

from dataclasses import dataclass

from .catalog import ActionCatalog
from .model import NEED_MAX, ActionDef, SimState, World
from .rng import rand

NIGHT_HOURS = frozenset({23, 0, 1, 2, 3, 4, 5, 6})


@dataclass(frozen=True)
class Choice:
    action_id: str
    target_id: str | None
    score: float


def local_hour(at: int, utc_offset_minutes: int) -> int:
    return ((at + utc_offset_minutes * 60) // 3600) % 24


def score_action(action: ActionDef, state: SimState, at: int, world: World) -> float:
    score = action.base_score
    for need, weight in action.need_weights.items():
        deficit = (NEED_MAX - state.needs.get(need, NEED_MAX)) / NEED_MAX
        score += weight * deficit
    for trait, weight in action.trait_weights.items():
        score += weight * state.traits.get(trait)
    if action.night_bias:
        if local_hour(at, world.utc_offset_minutes) in NIGHT_HOURS:
            score += action.night_bias
        else:
            score -= action.night_bias / 2
    if action.id in state.recent:
        score -= 0.5
    return max(0.0, score)


def candidates(state: SimState, at: int, world: World, catalog: ActionCatalog) -> list[Choice]:
    out: list[Choice] = []
    for action in catalog:
        if not action.autonomous:
            continue
        if state.needs.get("energy", 0) < action.min_energy:
            continue
        if state.cooldowns.get(action.id, 0) > at:
            continue
        target_id = None
        if action.affordance:
            obj = world.first_with(action.affordance)
            if obj is None:
                continue
            target_id = obj.id
        out.append(Choice(action.id, target_id, score_action(action, state, at, world)))
    return out


def _sample(choices: list[Choice], r: float) -> Choice:
    total = sum(c.score for c in choices)
    if total <= 0:
        return choices[0]
    point = r * total
    acc = 0.0
    for c in choices:
        acc += c.score
        if point < acc:
            return c
    return choices[-1]


def choose_action(state: SimState, at: int, world: World, catalog: ActionCatalog) -> tuple[Choice, int]:
    """Return the chosen action and the advanced RNG counter. `idle` is the fallback."""
    options = candidates(state, at, world, catalog)
    if not options:
        return Choice("idle", None, 0.0), state.rng_counter
    r = rand(state.rng_seed, state.rng_counter)
    return _sample(options, r), state.rng_counter + 1


def choose_highlights(state: SimState, world: World, catalog: ActionCatalog, k: int) -> tuple[list[str], int]:
    """Pick up to k distinct daytime activities for an offline day summary."""
    noon = 12 * 3600 - world.utc_offset_minutes * 60  # scoring "at noon" avoids the night bias
    pool = [
        c
        for c in candidates(state.with_(cooldowns={}, recent=()), noon, world, catalog)
        if c.action_id not in {"idle", "sleep"}
    ]
    counter = state.rng_counter
    picked: list[str] = []
    while pool and len(picked) < k:
        c = _sample(pool, rand(state.rng_seed, counter))
        counter += 1
        picked.append(c.action_id)
        pool = [p for p in pool if p.action_id != c.action_id]
    return picked, counter
