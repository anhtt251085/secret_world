from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id


class FactoryJob(Base):
    """One automatic photo -> 3D character run. The photo is deleted once concepts exist."""

    __tablename__ = "factory_jobs"
    __table_args__ = (Index("ix_factory_jobs_owner_created", "owner_id", "created_at"),)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(24))
    subject: Mapped[str] = mapped_column(String(8))
    seed: Mapped[int]
    briefs: Mapped[list[Any]]
    photo_key: Mapped[str | None] = mapped_column(String(255))
    concept_keys: Mapped[list[Any]]
    chosen: Mapped[int | None]
    mesh_key: Mapped[str | None] = mapped_column(String(255))
    mesh_stats: Mapped[dict[str, Any]]
    expression_keys: Mapped[dict[str, Any]]
    attempts: Mapped[list[Any]]  # quality-gate log: one entry per mesh attempt
    cost_usd_micros: Mapped[int] = mapped_column(default=0)
    error: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
