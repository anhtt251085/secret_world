"""TLA deterministic life simulation. Pure Python, no I/O, no clock access: time is an input."""

from . import assembly, scene
from .catalog import DEFAULT_CATALOG, REACTIONS, ActionCatalog
from .engine import DETAIL_WINDOW_S, CommandCheck, advance, validate_command
from .model import (
    NEED_KEYS,
    SIM_VERSION,
    ActionDef,
    AdvanceResult,
    CurrentAction,
    Emitted,
    SimEvent,
    SimState,
    Traits,
    World,
    WorldObject,
    initial_state,
)
from .rng import rand, seed_from

__all__ = [
    "DEFAULT_CATALOG",
    "DETAIL_WINDOW_S",
    "NEED_KEYS",
    "REACTIONS",
    "SIM_VERSION",
    "ActionCatalog",
    "ActionDef",
    "AdvanceResult",
    "CommandCheck",
    "CurrentAction",
    "Emitted",
    "SimEvent",
    "SimState",
    "Traits",
    "World",
    "WorldObject",
    "advance",
    "initial_state",
    "rand",
    "assembly",
    "scene",
    "seed_from",
    "validate_command",
]
