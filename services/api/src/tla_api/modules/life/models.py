from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base


class CharacterState(Base):
    """Authoritative simulation state (tla_behavior.SimState as JSON) plus indexed scheduling columns."""

    __tablename__ = "character_states"
    character_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(index=True)
    version: Mapped[int] = mapped_column(default=1)
    sim: Mapped[dict[str, Any]]
    next_decision_at: Mapped[datetime] = mapped_column(index=True)
    last_sim_at: Mapped[datetime]
    last_active_at: Mapped[datetime | None] = mapped_column(index=True)
    updated_at: Mapped[datetime]
