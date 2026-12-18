from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable

# The character voices a user can pick. Each adapter decides how a preset sounds in each language.
VOICE_PRESETS: tuple[str, ...] = ("sweet", "bright", "soft")


@dataclass(frozen=True)
class TTSRequest:
    text: str
    lang: str  # en | ja | vi
    voice: str = "sweet"  # one of VOICE_PRESETS
    speed: float = 1.0  # 1 = normal; the reply tone's voice rate
    pitch: float = 0.0  # extra semitones on top of the preset (tone energy)


@dataclass(frozen=True)
class TTSResult:
    audio: bytes  # WAV, 16-bit PCM, mono
    sample_rate: int
    seconds: float
    engine: str


@runtime_checkable
class TTSClient(Protocol):
    """The character's speaking voice: text in one of our languages -> a cute voice as WAV."""

    name: str

    def supports(self, lang: str) -> bool: ...

    async def synthesize(self, request: TTSRequest) -> TTSResult: ...
