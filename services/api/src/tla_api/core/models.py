"""Tables owned by the core: the durable event log, idempotency records, usage meters, model runs."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base, new_id


class EntityStream(Base):
    """Per-entity sequence counter for durable events."""

    __tablename__ = "entity_streams"
    entity_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    last_seq: Mapped[int] = mapped_column(default=0)


class WorldEvent(Base):
    __tablename__ = "world_events"
    __table_args__ = (
        UniqueConstraint("entity_id", "sequence", name="uq_world_events_entity_seq"),
        Index("ix_world_events_owner_time", "owner_id", "occurred_at"),
    )
    event_id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    entity_id: Mapped[uuid.UUID] = mapped_column(index=True)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    sequence: Mapped[int]
    type: Mapped[str] = mapped_column(String(64), index=True)
    occurred_at: Mapped[datetime]
    recorded_at: Mapped[datetime]
    payload: Mapped[dict[str, Any]]
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True)


class IdempotencyRecord(Base):
    __tablename__ = "idempotency_records"
    __table_args__ = (UniqueConstraint("scope", "owner_id", "key", name="uq_idempotency_scope_owner_key"),)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    scope: Mapped[str] = mapped_column(String(64))
    owner_id: Mapped[uuid.UUID]
    key: Mapped[str] = mapped_column(String(128))
    response: Mapped[dict[str, Any]]
    created_at: Mapped[datetime]


class UsageMeter(Base):
    __tablename__ = "usage_meters"
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    day: Mapped[date] = mapped_column(primary_key=True)
    metric: Mapped[str] = mapped_column(String(64), primary_key=True)
    amount: Mapped[int] = mapped_column(default=0)


class ModelRun(Base):
    """One call to a generative model (spec §21): what ran, on what, at what cost, and was it kept.

    No raw prompts, photos or outputs: only hashes and storage keys.
    """

    __tablename__ = "model_runs"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    job_id: Mapped[str | None] = mapped_column(String(64), index=True)
    task: Mapped[str] = mapped_column(String(48), index=True)
    adapter: Mapped[str] = mapped_column(String(48))
    model: Mapped[str | None] = mapped_column(String(120))
    prompt_version: Mapped[str | None] = mapped_column(String(48))
    input_sha256: Mapped[str | None] = mapped_column(String(64))
    output_sha256: Mapped[str | None] = mapped_column(String(64))
    latency_ms: Mapped[int] = mapped_column(default=0)
    cost_usd_micros: Mapped[int] = mapped_column(default=0)
    ok: Mapped[bool] = mapped_column(default=True)
    error_code: Mapped[str | None] = mapped_column(String(48))
    accepted: Mapped[bool | None] = mapped_column(default=None)
    created_at: Mapped[datetime]
