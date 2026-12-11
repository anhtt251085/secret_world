from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from ...core.db import Base, new_id

JSONB = JSON().with_variant(postgresql.JSONB(), "postgresql")


class AssetLicenseRow(Base):
    """A captured licence (spec §18.3 `asset_license`). Rights default to *not permitted*."""

    __tablename__ = "asset_licenses"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    supplier: Mapped[str] = mapped_column(String(120))
    source_url: Mapped[str | None] = mapped_column(String(500))
    terms_url: Mapped[str | None] = mapped_column(String(500))
    spdx_or_custom: Mapped[str] = mapped_column(String(64))
    attribution: Mapped[str | None] = mapped_column(String(300))
    rights: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    review_status: Mapped[str] = mapped_column(String(16), default="pending")  # pending | approved | rejected
    reviewer: Mapped[str | None] = mapped_column(String(255))
    captured_at: Mapped[datetime]


class Asset(Base):
    __tablename__ = "assets"
    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    kind: Mapped[str] = mapped_column(String(24), index=True)
    active_version_id: Mapped[uuid.UUID | None] = mapped_column()


class AssetVersion(Base):
    """One immutable asset version. Only `state`, review fields and `qa` change after import."""

    __tablename__ = "asset_versions"
    __table_args__ = (UniqueConstraint("asset_id", "version", name="uq_asset_version"),)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_id)
    asset_id: Mapped[str] = mapped_column(ForeignKey("assets.id", ondelete="CASCADE"), index=True)
    version: Mapped[str] = mapped_column(String(32))
    kind: Mapped[str] = mapped_column(String(24))
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    size_bytes: Mapped[int]
    manifest: Mapped[dict[str, Any]] = mapped_column(JSONB)
    license_id: Mapped[str] = mapped_column(ForeignKey("asset_licenses.id"))
    state: Mapped[str] = mapped_column(String(16), index=True)
    qa: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    history: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    imported_by: Mapped[str] = mapped_column(String(255))
    approved_by: Mapped[str | None] = mapped_column(String(255))
    published_by: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime]


class AssetDependency(Base):
    __tablename__ = "asset_dependencies"
    version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("asset_versions.id", ondelete="CASCADE"), primary_key=True
    )
    dependency_ref: Mapped[str] = mapped_column(String(120), primary_key=True)  # "<id>@<semver>"
    role: Mapped[str] = mapped_column(String(32), default="uses")


class AssetCompatibility(Base):
    __tablename__ = "asset_compatibility"
    version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("asset_versions.id", ondelete="CASCADE"), primary_key=True
    )
    family_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    rig_version: Mapped[str | None] = mapped_column(String(32))
    slot: Mapped[str | None] = mapped_column(String(24))
