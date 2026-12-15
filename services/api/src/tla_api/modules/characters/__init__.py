"""Character identity: name, appearance parameters, personality, language and address forms."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, Conflict
from ...core.events import DomainEvent, PublishedEvent, UnitOfWork
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from .assembly import PartsLibrary
from .models import Character
from .schemas import AssembleIn, AssembleOut, CharacterCreate, CharacterOut, CharacterPatch
from .service import get_owned, to_out

router = APIRouter(prefix="/v1/characters", tags=["characters"])


async def _check_factory_look(
    c: Container, uow: UnitOfWork, owner: uuid.UUID, job_id: uuid.UUID | None
) -> None:
    """A generated look must be the owner's own, finished Factory job."""
    if job_id is None:
        return
    check = c.services.get("factory_look_ready")
    if check is None or not await check(uow, owner, job_id):
        raise AppError("factory_look_unavailable", 422)


def _parts(c: Container) -> PartsLibrary:
    lib = c.services.get("character_parts")
    if lib is None:
        lib = c.services["character_parts"] = PartsLibrary(c.settings.characters_path)
    return lib


def _check_dna(c: Container, family_id: str, appearance: dict[str, Any] | None) -> None:
    from tla_contracts import CharacterDNA

    raw = (appearance or {}).get("dna")
    if raw is not None:
        _parts(c).check(family_id, CharacterDNA.model_validate(raw))


@router.get("/parts/{family_id}")
async def get_parts(family_id: str, c: Container = Depends(get_container)) -> dict[str, Any]:
    """The family's part library (for the editor), with the real number of valid combinations."""
    parts = _parts(c)
    lib, _ = parts.get(family_id)
    out = lib.model_dump(mode="json", by_alias=True)
    out["coverage"] = parts.coverage[family_id]
    return out


@router.post("/assemble", response_model=AssembleOut)
async def assemble_look(
    body: AssembleIn, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> AssembleOut:
    """Propose looks from hints. Deterministic and free: nothing is generated or saved."""
    return AssembleOut(looks=_parts(c).assemble(body.family_id.value, body.hints, body.count))


@router.post("", response_model=CharacterOut, status_code=201)
async def create_character(
    body: CharacterCreate, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> CharacterOut:
    if acc.age_confirmed_at is None:
        raise AppError("age_confirmation_required", 403)
    async with c.uow() as uow:
        if await uow.session.scalar(select(Character.id).where(Character.owner_id == acc.id)):
            raise Conflict("character_limit")
        await _check_factory_look(c, uow, acc.id, body.appearance.factory_job_id)
        _check_dna(c, body.family_id.value, body.appearance.model_dump(mode="json"))
        ch = Character(
            owner_id=acc.id,
            name=body.name.strip(),
            family_id=body.family_id.value,
            asset_version=body.avatar_asset_version,
            appearance=body.appearance.model_dump(mode="json"),
            personality=body.personality.model_dump(),
            dialogue_locale=body.dialogue_locale.value,
            address_forms=body.address_forms.model_dump(),
            created_at=uow.now,
            updated_at=uow.now,
        )
        uow.session.add(ch)
        await uow.session.flush()
        await uow.publish(
            DomainEvent(
                "character.created",
                ch.id,
                owner_id=acc.id,
                payload={
                    "character_id": str(ch.id),
                    "name": ch.name,
                    "family_id": ch.family_id,
                    "traits": body.personality.traits,
                    "dialogue_locale": ch.dialogue_locale,
                },
            )
        )
    return to_out(ch)


@router.get("", response_model=list[CharacterOut])
async def list_characters(acc: Account = Depends(current_account), c: Container = Depends(get_container)):
    async with c.uow() as uow:
        rows = (await uow.session.scalars(select(Character).where(Character.owner_id == acc.id))).all()
    return [to_out(ch) for ch in rows]


@router.get("/{character_id}", response_model=CharacterOut)
async def get_character(
    character_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> CharacterOut:
    async with c.uow() as uow:
        return to_out(await get_owned(uow, acc.id, character_id))


@router.patch("/{character_id}", response_model=CharacterOut)
async def patch_character(
    character_id: uuid.UUID,
    body: CharacterPatch,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> CharacterOut:
    async with c.uow() as uow:
        ch = await get_owned(uow, acc.id, character_id, lock=True)
        if ch.version != body.version:
            raise Conflict("version_conflict", current=ch.version)
        if body.appearance is not None:
            await _check_factory_look(c, uow, acc.id, body.appearance.factory_job_id)
            _check_dna(c, ch.family_id, body.appearance.model_dump(mode="json"))
        changed = body.model_dump(exclude_unset=True, exclude={"version"}, mode="json")
        for key, value in changed.items():
            setattr(ch, key, value)
        ch.version += 1
        ch.updated_at = uow.now
        await uow.publish(
            DomainEvent(
                "character.updated", ch.id, owner_id=acc.id, payload={"fields": sorted(changed)}, durable=True
            )
        )
    return to_out(ch)


async def _on_account_deleted(uow: UnitOfWork, ev: PublishedEvent) -> None:
    # Dependent rows (state, room, equipment, memories, messages) cascade at the database level.
    await uow.session.execute(
        delete(Character).where(Character.owner_id == uuid.UUID(ev.payload["account_id"]))
    )


async def _export(uow: UnitOfWork, acc: Any) -> list[dict[str, Any]]:
    rows = (await uow.session.scalars(select(Character).where(Character.owner_id == acc.id))).all()
    return [to_out(ch).model_dump() for ch in rows]


def _wire(c: Container) -> None:
    c.bus.subscribe("account.deletion_requested", _on_account_deleted)


module = Module(
    name="characters",
    router=router,
    requires=("account",),
    wire=_wire,
    export=_export,
    models=("tla_api.modules.characters.models",),
)
