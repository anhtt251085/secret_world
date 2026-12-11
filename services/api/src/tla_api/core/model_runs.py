"""Model-run log (spec v0.4 §21): one row per generative model call, for cost/quality dashboards.

Callers pass hashes and storage keys, never raw prompts, photos or outputs.
"""

from __future__ import annotations

import hashlib
import time
from collections.abc import Awaitable, Callable
from typing import Any

from .events import UnitOfWork
from .models import ModelRun


def sha256(data: bytes | None) -> str | None:
    return None if data is None else hashlib.sha256(data).hexdigest()


async def record_model_run(uow: UnitOfWork, **fields: Any) -> ModelRun:
    row = ModelRun(created_at=uow.now, **fields)
    uow.session.add(row)
    await uow.session.flush()
    return row


async def timed[T](call: Callable[[], Awaitable[T]]) -> tuple[T | None, int, BaseException | None]:
    """Run a model call and measure it; returns (result, latency_ms, error)."""
    t0 = time.perf_counter()
    try:
        result = await call()
        return result, int((time.perf_counter() - t0) * 1000), None
    except Exception as e:  # recorded by the caller, then re-raised
        return None, int((time.perf_counter() - t0) * 1000), e


__all__ = ["record_model_run", "sha256", "timed"]
