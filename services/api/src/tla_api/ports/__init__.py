"""Ports: the capabilities the domain needs from the outside world.

Add a new capability by writing a Protocol here (or in a plugin) and calling
``registry.define_port``; then register adapters for it.
"""

from __future__ import annotations

from ..core.plugins import AdapterRegistry
from .character_gen import CharacterGenerator, GenAsset
from .clock import Clock
from .identity import IdentityProvider, Principal
from .image import ImageStylizer
from .llm import ChatMessage, LLMClient, LLMRequest, LLMResult, LLMUsage
from .moderation import ModerationResult, Moderator
from .notifier import Notifier
from .payments import (
    CheckoutRequest,
    CheckoutSession,
    PaymentEvent,
    PaymentProvider,
    WebhookVerificationError,
)
from .storage import ObjectStorage
from .tts import VOICE_PRESETS, TTSClient, TTSRequest, TTSResult

CORE_PORTS: list[tuple[str, type, bool, str]] = [
    ("llm", LLMClient, False, "Dialogue / planning language model"),
    ("moderation", Moderator, False, "Input/output safety classification"),
    ("identity", IdentityProvider, False, "Request authentication"),
    ("notifier", Notifier, False, "Realtime fan-out to clients"),
    ("storage", ObjectStorage, False, "Private object storage"),
    ("image", ImageStylizer, False, "Photo -> stylised portrait + attributes"),
    ("clock", Clock, False, "Time source"),
    ("character_gen", CharacterGenerator, False, "Photo -> automatic 3D character (concept, mesh, faces)"),
    ("tts", TTSClient, False, "The character's speaking voice (text -> cute voice audio)"),
    ("payments", PaymentProvider, True, "Payment providers (several active, routed per market)"),
]


def define_core_ports(registry: AdapterRegistry) -> None:
    for name, proto, multi, desc in CORE_PORTS:
        registry.define_port(name, proto, multi=multi, description=desc)


__all__ = [
    "CORE_PORTS",
    "CharacterGenerator",
    "ChatMessage",
    "CheckoutRequest",
    "CheckoutSession",
    "Clock",
    "GenAsset",
    "IdentityProvider",
    "ImageStylizer",
    "LLMClient",
    "LLMRequest",
    "LLMResult",
    "LLMUsage",
    "ModerationResult",
    "Moderator",
    "Notifier",
    "ObjectStorage",
    "PaymentEvent",
    "PaymentProvider",
    "Principal",
    "TTSClient",
    "TTSRequest",
    "TTSResult",
    "VOICE_PRESETS",
    "WebhookVerificationError",
    "define_core_ports",
]
