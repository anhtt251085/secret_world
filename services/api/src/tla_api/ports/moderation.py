from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol, runtime_checkable

# Category vocabulary shared by all moderation adapters.
SELF_HARM = "self_harm"
SEXUAL = "sexual"
SEXUAL_MINORS = "sexual_minors"
VIOLENCE = "violence"
HATE = "hate"
SENSITIVE_PERSONAL = "sensitive_personal"  # health, religion, politics, sexuality... (memory filter)
SENTIENCE_CLAIM = "sentience_claim"  # output-only policy: character claims real feelings/suffering


@dataclass(frozen=True)
class ModerationResult:
    categories: frozenset[str] = field(default_factory=frozenset)
    blocked: bool = False

    @property
    def self_harm(self) -> bool:
        return SELF_HARM in self.categories


@runtime_checkable
class Moderator(Protocol):
    async def classify_input(self, text: str, lang: str) -> ModerationResult: ...

    async def classify_output(self, text: str, lang: str) -> ModerationResult: ...
