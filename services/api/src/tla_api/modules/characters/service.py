from __future__ import annotations

import uuid

from ...core.errors import NotFound
from ...core.events import UnitOfWork
from .models import Character
from .schemas import CharacterOut


async def get_owned(
    uow: UnitOfWork, owner_id: uuid.UUID, character_id: uuid.UUID, *, lock: bool = False
) -> Character:
    """Load a character the caller owns. Missing and foreign characters look identical (404)."""
    ch = await uow.session.get(Character, character_id, with_for_update=lock)
    if ch is None or ch.owner_id != owner_id:
        raise NotFound("character")
    return ch


def to_out(ch: Character) -> CharacterOut:
    return CharacterOut(
        id=str(ch.id),
        name=ch.name,
        family_id=ch.family_id,
        asset_version=ch.asset_version,
        appearance=ch.appearance,
        personality=ch.personality,
        dialogue_locale=ch.dialogue_locale,
        address_forms=ch.address_forms,
        version=ch.version,
        created_at=ch.created_at.isoformat(),
    )
