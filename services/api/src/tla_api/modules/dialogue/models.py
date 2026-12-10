from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id


class DialogueMessage(Base):
    __tablename__ = "dialogue_messages"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    character_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), index=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(index=True)
    turn_id: Mapped[str] = mapped_column(String(64))
    role: Mapped[str] = mapped_column(String(16))  # user | character
    lang: Mapped[str] = mapped_column(String(8))
    text: Mapped[str] = mapped_column(String(1200))
    meta: Mapped[dict[str, Any]]
    created_at: Mapped[datetime]
