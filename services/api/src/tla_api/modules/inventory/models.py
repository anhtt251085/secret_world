from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id


class Entitlement(Base):
    """Durable ownership of one SKU. Never granted by the client; unique grant_key prevents duplicates."""

    __tablename__ = "entitlements"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    owner_id: Mapped[uuid.UUID] = mapped_column(index=True)
    sku: Mapped[str] = mapped_column(ForeignKey("item_definitions.sku"))
    origin_type: Mapped[str] = mapped_column(String(16))  # starter | purchase | grant | promo | subscription
    origin_order_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    grant_key: Mapped[str] = mapped_column(String(128), unique=True)
    granted_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]


class Equipment(Base):
    __tablename__ = "equipment"
    character_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    slot: Mapped[str] = mapped_column(String(16), primary_key=True)
    entitlement_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("entitlements.id", ondelete="CASCADE"))
    updated_at: Mapped[datetime]
