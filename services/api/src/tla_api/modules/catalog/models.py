from __future__ import annotations

from typing import Any

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base


class ItemDefinition(Base):
    __tablename__ = "item_definitions"
    sku: Mapped[str] = mapped_column(String(48), primary_key=True)
    catalog_version: Mapped[str] = mapped_column(String(32))
    slot: Mapped[str] = mapped_column(String(16))
    starter: Mapped[bool] = mapped_column(default=False)
    status: Mapped[str] = mapped_column(String(16), default="active")
    manifest: Mapped[dict[str, Any]]


class Price(Base):
    __tablename__ = "prices"
    sku: Mapped[str] = mapped_column(ForeignKey("item_definitions.sku", ondelete="CASCADE"), primary_key=True)
    currency: Mapped[str] = mapped_column(String(3), primary_key=True)
    amount_minor: Mapped[int]
    tax_inclusive: Mapped[bool] = mapped_column(default=True)
