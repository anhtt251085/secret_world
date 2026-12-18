"""WAV encoding shared by the voice adapters (16-bit PCM, mono)."""

from __future__ import annotations

import io
import struct
import wave
from collections.abc import Sequence


def to_wav(samples: Sequence[float], sample_rate: int) -> bytes:
    """Floats in [-1, 1] -> a WAV file."""
    pcm = struct.pack(f"<{len(samples)}h", *(int(max(-1.0, min(1.0, s)) * 32767) for s in samples))
    return pcm_to_wav(pcm, sample_rate)


def pcm_to_wav(pcm: bytes, sample_rate: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm)
    return buf.getvalue()


def read_wav(data: bytes) -> tuple[list[float], int]:
    """A WAV file -> floats and the sample rate (for tests and checks)."""
    with wave.open(io.BytesIO(data), "rb") as w:
        sr = w.getframerate()
        raw = w.readframes(w.getnframes())
    n = len(raw) // 2
    return [s / 32767 for s in struct.unpack(f"<{n}h", raw)], sr
