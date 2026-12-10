"""The action catalogue. Extend it (e.g. for a new activity item) with `ActionCatalog.extend`."""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass

from .model import ActionDef


@dataclass(frozen=True)
class ActionCatalog:
    actions: Mapping[str, ActionDef]

    def get(self, action_id: str) -> ActionDef | None:
        return self.actions.get(action_id)

    def __iter__(self) -> Iterator[ActionDef]:
        # Sorted iteration keeps planner scoring order (and therefore RNG use) stable.
        return iter(sorted(self.actions.values(), key=lambda a: a.id))

    def __contains__(self, action_id: object) -> bool:
        return action_id in self.actions

    def ids(self) -> list[str]:
        return sorted(self.actions)

    def extend(self, defs: Iterable[ActionDef], *, replace: bool = False) -> ActionCatalog:
        merged = dict(self.actions)
        for d in defs:
            if d.id in merged and not replace:
                raise ValueError(f"action {d.id!r} already defined")
            merged[d.id] = d
        return ActionCatalog(merged)

    @classmethod
    def of(cls, defs: Iterable[ActionDef]) -> ActionCatalog:
        return cls({}).extend(defs)


HOUR = 3600

DEFAULT_CATALOG = ActionCatalog.of(
    [
        ActionDef(
            "idle",
            90,
            base_score=0.6,
            need_effects={"energy": 5, "fun": -10, "social": -5},
            trait_weights={"calmness": 0.4},
        ),
        ActionDef(
            "walk",
            60,
            min_energy=150,
            cooldown_s=120,
            need_effects={"energy": -10, "fun": 10, "comfort": -5},
            need_weights={"fun": 0.6},
            trait_weights={"curiosity": 0.6},
        ),
        ActionDef(
            "think",
            120,
            cooldown_s=600,
            need_effects={"fun": 5},
            trait_weights={"curiosity": 0.5, "calmness": 0.3},
        ),
        ActionDef(
            "sit",
            300,
            affordance="sit",
            cooldown_s=300,
            need_effects={"energy": 20, "comfort": 60},
            need_weights={"comfort": 1.2, "energy": 0.4},
            trait_weights={"calmness": 0.5},
        ),
        ActionDef(
            "sleep",
            6 * HOUR,
            affordance="sleep",
            cooldown_s=4 * HOUR,
            base_score=0.2,
            need_effects={"energy": 900, "comfort": 200, "social": -50},
            need_weights={"energy": 3.0},
            night_bias=4.0,
        ),
        ActionDef(
            "read",
            900,
            affordance="read",
            min_energy=200,
            cooldown_s=1800,
            need_effects={"energy": -40, "fun": 120, "comfort": 20},
            need_weights={"fun": 0.8},
            trait_weights={"curiosity": 1.0, "calmness": 0.4},
        ),
        ActionDef(
            "play",
            600,
            affordance="play",
            min_energy=300,
            cooldown_s=1200,
            need_effects={"energy": -100, "fun": 200},
            need_weights={"fun": 1.2},
            trait_weights={"playfulness": 1.2},
        ),
        ActionDef(
            "dance",
            180,
            min_energy=350,
            cooldown_s=1800,
            need_effects={"energy": -80, "fun": 150},
            need_weights={"fun": 0.8},
            trait_weights={"playfulness": 0.8, "sociability": 0.3},
        ),
        # Reactions: never chosen autonomously; triggered by taps.
        ActionDef(
            "wave", 4, interruptible=False, autonomous=False, need_effects={"social": 20}, reaction=True
        ),
        ActionDef(
            "laugh",
            4,
            interruptible=False,
            autonomous=False,
            need_effects={"social": 25, "fun": 10},
            reaction=True,
        ),
        ActionDef(
            "surprise", 3, interruptible=False, autonomous=False, need_effects={"social": 10}, reaction=True
        ),
        # Talking with the user.
        ActionDef("talk", 20, autonomous=False, commandable=False, need_effects={"social": 40, "fun": 10}),
    ]
)

REACTIONS: tuple[str, ...] = tuple(a.id for a in DEFAULT_CATALOG if a.reaction)
