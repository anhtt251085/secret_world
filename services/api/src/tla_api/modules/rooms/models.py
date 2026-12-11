from __future__ import annotations

import uuid

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id


class Room(Base):
    __tablename__ = "rooms"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    character_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), unique=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(index=True)
    layout_version: Mapped[int] = mapped_column(default=1)
    width_m: Mapped[float] = mapped_column(default=6.0)
    depth_m: Mapped[float] = mapped_column(default=6.0)
    # The room's look (an owned catalog item in the "environment" slot); None = the starter room.
    environment_sku: Mapped[str | None] = mapped_column(String(48), default=None)
    # Authored room shell (assets/scenes/room.*.json); None = the library default.
    template_id: Mapped[str | None] = mapped_column(String(64), default=None)


class PlacedItem(Base):
    __tablename__ = "placed_items"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    room_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), index=True)
    entitlement_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("entitlements.id", ondelete="CASCADE"), unique=True
    )
    sku: Mapped[str] = mapped_column(String(48))
    x: Mapped[float]
    z: Mapped[float]
    rotation_deg: Mapped[float] = mapped_column(default=0.0)
