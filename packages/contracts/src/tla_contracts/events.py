"""Server -> client event envelope (WSS /v1/events). Durable events carry a per-entity sequence."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from .common import CONTRACT_VERSION


class EventType(StrEnum):
    character_created = "character.created"
    character_state_changed = "character.state_changed"
    action_started = "action.started"
    action_completed = "action.completed"
    action_interrupted = "action.interrupted"
    action_rejected = "action.rejected"
    day_summarized = "day.summarized"
    dialogue_delta = "dialogue.delta"
    dialogue_message = "dialogue.message"
    dialogue_cancelled = "dialogue.cancelled"
    item_granted = "item.granted"
    item_revoked = "item.revoked"
    equipment_changed = "equipment.changed"
    room_layout_changed = "room.layout_changed"
    order_paid = "order.paid"
    order_refunded = "order.refunded"
    safety_disclosure_reminder = "safety.disclosure_reminder"
    account_deletion_requested = "account.deletion_requested"


class ServerEvent(BaseModel):
    v: str = CONTRACT_VERSION
    event_id: UUID
    type: str
    entity_id: UUID
    sequence: int | None = Field(default=None, description="Present for durable events only")
    occurred_at: datetime
    payload: dict[str, Any] = Field(default_factory=dict)
