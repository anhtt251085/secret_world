"""Value types for the life simulation. Everything is immutable and JSON-serialisable.

Time is integer seconds since the Unix epoch (UTC). Needs are integers in [0, 1000] so that
arithmetic is exact and replay is bit-for-bit deterministic.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field, replace
from typing import Any, Literal

SIM_VERSION = 1
NEED_KEYS: tuple[str, ...] = ("energy", "fun", "social", "comfort")
NEED_MAX = 1000
TRAIT_KEYS: tuple[str, ...] = ("curiosity", "sociability", "playfulness", "calmness")


def clamp_need(value: int) -> int:
    return max(0, min(NEED_MAX, value))


@dataclass(frozen=True)
class Traits:
    curiosity: float = 0.5
    sociability: float = 0.5
    playfulness: float = 0.5
    calmness: float = 0.5

    def get(self, key: str) -> float:
        return float(getattr(self, key))

    @classmethod
    def from_mapping(cls, data: Mapping[str, float] | None) -> Traits:
        data = data or {}
        values = {k: min(1.0, max(0.0, float(data.get(k, 0.5)))) for k in TRAIT_KEYS}
        return cls(**values)


@dataclass(frozen=True)
class ActionDef:
    """A semantic action the character can perform. IDs are part of the public contract."""

    id: str
    duration_s: int
    interruptible: bool = True
    affordance: str | None = None  # a world object offering this affordance is required
    min_energy: int = 0
    cooldown_s: int = 0
    base_score: float = 1.0
    need_effects: Mapping[str, int] = field(default_factory=dict)  # applied over the full duration
    need_weights: Mapping[str, float] = field(default_factory=dict)  # deficit -> desirability
    trait_weights: Mapping[str, float] = field(default_factory=dict)
    night_bias: float = 0.0  # added at local night, subtracted (halved) during the day
    autonomous: bool = True  # may be chosen by the planner
    commandable: bool = True  # may be requested by the user / LLM
    reaction: bool = False  # short reaction to a tap


@dataclass(frozen=True)
class WorldObject:
    id: str
    affordances: frozenset[str]
    position: tuple[float, float] = (0.0, 0.0)


@dataclass(frozen=True)
class World:
    objects: tuple[WorldObject, ...] = ()
    utc_offset_minutes: int = 0

    def object(self, object_id: str) -> WorldObject | None:
        for obj in self.objects:
            if obj.id == object_id:
                return obj
        return None

    def first_with(self, affordance: str) -> WorldObject | None:
        matches = sorted((o for o in self.objects if affordance in o.affordances), key=lambda o: o.id)
        return matches[0] if matches else None


@dataclass(frozen=True)
class CurrentAction:
    action_id: str
    started_at: int
    ends_at: int
    target_id: str | None = None


@dataclass(frozen=True)
class SimState:
    rng_seed: int
    needs: Mapping[str, int]
    next_decision_at: int
    last_sim_at: int
    traits: Traits = Traits()
    sim_version: int = SIM_VERSION
    rng_counter: int = 0
    current: CurrentAction | None = None
    cooldowns: Mapping[str, int] = field(default_factory=dict)  # action_id -> available_at
    recent: tuple[str, ...] = ()

    @property
    def mood(self) -> str:
        """Simulated mood label derived from needs (presentation only, never a real feeling)."""
        if self.needs.get("energy", 0) < 250:
            return "sleepy"
        avg = sum(self.needs.get(k, 0) for k in NEED_KEYS) / len(NEED_KEYS)
        if avg >= 650:
            return "cheerful"
        if avg >= 450:
            return "content"
        return "bored"

    def with_(self, **changes: Any) -> SimState:
        return replace(self, **changes)

    # -- persistence -------------------------------------------------------------------
    def to_dict(self) -> dict[str, Any]:
        return {
            "sim_version": self.sim_version,
            "rng_seed": self.rng_seed,
            "rng_counter": self.rng_counter,
            "needs": dict(self.needs),
            "traits": {k: self.traits.get(k) for k in TRAIT_KEYS},
            "next_decision_at": self.next_decision_at,
            "last_sim_at": self.last_sim_at,
            "current": None
            if self.current is None
            else {
                "action_id": self.current.action_id,
                "started_at": self.current.started_at,
                "ends_at": self.current.ends_at,
                "target_id": self.current.target_id,
            },
            "cooldowns": dict(self.cooldowns),
            "recent": list(self.recent),
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> SimState:
        cur = data.get("current")
        return cls(
            sim_version=int(data.get("sim_version", SIM_VERSION)),
            rng_seed=int(data["rng_seed"]),
            rng_counter=int(data.get("rng_counter", 0)),
            needs={k: int(v) for k, v in data["needs"].items()},
            traits=Traits.from_mapping(data.get("traits")),
            next_decision_at=int(data["next_decision_at"]),
            last_sim_at=int(data["last_sim_at"]),
            current=None if cur is None else CurrentAction(**cur),
            cooldowns={k: int(v) for k, v in data.get("cooldowns", {}).items()},
            recent=tuple(data.get("recent", ())),
        )


EventKind = Literal["tap", "command", "dialogue", "world_changed"]


@dataclass(frozen=True)
class SimEvent:
    """An external stimulus. `seq` orders events that share a timestamp."""

    kind: EventKind
    at: int
    seq: int = 0
    action_id: str | None = None
    target_id: str | None = None


@dataclass(frozen=True)
class Emitted:
    """A domain event produced by the simulation (persisted by the caller)."""

    type: str
    at: int
    payload: Mapping[str, Any]


@dataclass(frozen=True)
class AdvanceResult:
    state: SimState
    emitted: tuple[Emitted, ...]
    capped: bool = False


def initial_state(*, rng_seed: int, now: int, traits: Traits | None = None) -> SimState:
    return SimState(
        rng_seed=rng_seed,
        needs={"energy": 800, "fun": 500, "social": 500, "comfort": 600},
        traits=traits or Traits(),
        next_decision_at=now,
        last_sim_at=now,
    )
