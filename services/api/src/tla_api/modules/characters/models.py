from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id


class Character(Base):
    __tablename__ = "characters"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), unique=True)
    name: Mapped[str] = mapped_column(String(48))
    family_id: Mapped[str] = mapped_column(String(32))
    asset_version: Mapped[str | None] = mapped_column(String(64))
    appearance: Mapped[dict[str, Any]]
    personality: Mapped[dict[str, Any]]
    dialogue_locale: Mapped[str] = mapped_column(String(8))
    address_forms: Mapped[dict[str, Any]]
    version: Mapped[int] = mapped_column(default=1)
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]
