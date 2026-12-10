"""Counter-based deterministic randomness.

`rand(seed, counter)` is a pure function, so the same (seed, counter) pair always yields the
same number. State carries the counter, so replaying the same events from the same state is
bit-for-bit reproducible.
"""

from __future__ import annotations

import hashlib

_DENOM = float(2**64)


def rand(seed: int, counter: int) -> float:
    """Uniform float in [0, 1)."""
    digest = hashlib.blake2b(f"{seed}:{counter}".encode(), digest_size=8).digest()
    return int.from_bytes(digest, "big") / _DENOM


def seed_from(text: str) -> int:
    """Derive a stable 63-bit seed from an identifier (e.g. a character UUID)."""
    digest = hashlib.blake2b(text.encode(), digest_size=8).digest()
    return int.from_bytes(digest, "big") & ((1 << 63) - 1)
