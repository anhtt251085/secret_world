from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

Brief = Literal["faithful", "bolder", "wild"]
JobStatus = Literal["queued", "concepts", "awaiting_choice", "meshing", "faces", "ready", "failed"]


class FactoryJobCreate(BaseModel):
    photo: str = Field(
        description="Base64-encoded JPEG/PNG/WebP photo of the user's own pet or of themselves"
    )
    subject: Literal["pet", "self"]
    consent: bool = Field(description="The user owns the photo and agrees to its processing; must be true")
    briefs: list[Brief] = Field(
        default_factory=lambda: ["faithful", "bolder", "wild"], min_length=1, max_length=3
    )


class FactoryChoose(BaseModel):
    index: int = Field(ge=0, le=2)


class ConceptOut(BaseModel):
    index: int
    brief: Brief
    url: str


class MeshOut(BaseModel):
    url: str
    triangles: int
    textures: int
    bytes: int


class FactoryJobOut(BaseModel):
    id: uuid.UUID
    status: JobStatus
    subject: Literal["pet", "self"]
    concepts: list[ConceptOut]
    chosen: int | None
    mesh: MeshOut | None
    expressions: dict[str, str]
    attempts: list[dict[str, Any]]
    cost_usd_micros: int
    error: str | None
    created_at: datetime
    updated_at: datetime
