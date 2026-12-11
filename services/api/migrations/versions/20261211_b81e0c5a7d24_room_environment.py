"""room environment

Revision ID: b81e0c5a7d24
Revises: f4c7a1d2e9b3
Create Date: 2026-12-11 03:00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b81e0c5a7d24"
down_revision: str | None = "f4c7a1d2e9b3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("rooms") as batch:
        batch.add_column(sa.Column("environment_sku", sa.String(length=48), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("rooms") as batch:
        batch.drop_column("environment_sku")
