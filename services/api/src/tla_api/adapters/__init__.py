"""Built-in adapters. Each sub-module exposes ``register(registry)``.

Third-party adapters do the same through the ``tla.adapters`` entry-point group.
"""

from __future__ import annotations

from ..core.plugins import AdapterRegistry
from .character_gen import fake as character_gen_fake
from .character_gen import fal as character_gen_fal
from .clock import system as clock_system
from .identity import dev_header
from .image import fake as image_fake
from .llm import openai_compatible, scripted
from .moderation import keyword
from .notifier import memory as notifier_memory
from .payments import fake as payments_fake
from .payments import stripe
from .storage import local as storage_local
from .tts import chirp as tts_chirp
from .tts import neural as tts_neural

BUILTINS = [
    character_gen_fake,
    character_gen_fal,
    clock_system,
    dev_header,
    image_fake,
    openai_compatible,
    scripted,
    keyword,
    notifier_memory,
    payments_fake,
    stripe,
    storage_local,
    tts_chirp,
    tts_neural,
]


def register_builtin_adapters(registry: AdapterRegistry) -> None:
    for mod in BUILTINS:
        mod.register(registry)
