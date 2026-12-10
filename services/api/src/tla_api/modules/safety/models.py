from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id


class SafetyEvent(Base):
    """Metadata only: never the message content."""

    __tablename__ = "safety_events"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    owner_id: Mapped[uuid.UUID] = mapped_column(index=True)
    kind: Mapped[str] = mapped_column(String(32))  # crisis_referral | input_blocked | output_blocked | report
    locale: Mapped[str] = mapped_column(String(8))
    resource_version: Mapped[str | None] = mapped_column(String(32))
    created_at: Mapped[datetime]


class DisclosureState(Base):
    __tablename__ = "disclosure_states"
    owner_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    last_disclosed_at: Mapped[datetime | None]
    last_activity_at: Mapped[datetime | None]
