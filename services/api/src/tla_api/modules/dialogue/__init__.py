"""Interactions: chat (LLM -> validated action), taps and explicit commands, with the safety layer."""

from __future__ import annotations

import logging
import unicodedata
import uuid
from datetime import timedelta
from typing import Any, Literal

import tla_behavior as tb
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from tla_contracts import ActionProposal, ProposedAction

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError
from ...core.events import DomainEvent, UnitOfWork
from ...core.i18n import t
from ...core.idempotency import run_idempotent
from ...core.metering import add_usage
from ...core.module import Module
from ...ports.llm import LLMRequest
from ...ports.moderation import SENSITIVE_PERSONAL
from ..account.deps import current_account
from ..account.models import Account
from ..characters.models import Character
from ..characters.service import get_owned
from .models import DialogueMessage
from .prompting import build_messages
from .tone import Tone, compose, read_user_style, shape, vibe_for
from .voice import router as voice_router

log = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/characters/{character_id}", tags=["dialogue"])
PROPOSAL_SCHEMA = ActionProposal.model_json_schema()


class InteractionIn(BaseModel):
    turn_id: str = Field(min_length=1, max_length=64)
    idempotency_key: str = Field(min_length=8, max_length=128)
    kind: Literal["chat", "tap", "command"]
    text: str | None = Field(default=None, max_length=1000)
    command: ProposedAction | None = None
    client_seq: int | None = None
    modality: Literal["text", "voice"] = Field(
        default="text", description="How the user said it: typed, or spoken (speech-to-text on the device)"
    )


def _action_outcome(result: tb.AdvanceResult) -> tuple[dict[str, Any] | None, str | None]:
    started = rejected = None
    for e in result.emitted:
        if e.type == "action.started" and e.payload.get("source") in {"command", "tap"}:
            started = dict(e.payload)
        elif e.type == "action.rejected":
            rejected = str(e.payload.get("reason"))
    return started, rejected


class DialogueService:
    def __init__(self, c: Container) -> None:
        self.c = c

    async def interact(
        self, uow: UnitOfWork, acc: Account, ch: Character, body: InteractionIn
    ) -> dict[str, Any]:
        life = self.c.service("life")
        safety = self.c.service("safety")
        now = int(uow.now.timestamp())
        lang = ch.dialogue_locale
        resp: dict[str, Any] = {
            "turn_id": body.turn_id,
            "kind": body.kind,
            "reply": None,
            "action": None,
            "rejected": None,
            "safety": None,
            "disclosure": None,
        }
        if await safety.disclosure_due(uow, acc.id):
            resp["disclosure"] = t("safety.disclosure", acc.ui_locale)
            await uow.publish(
                DomainEvent(
                    "safety.disclosure_reminder",
                    ch.id,
                    {"text": resp["disclosure"]},
                    owner_id=acc.id,
                    durable=False,
                )
            )

        if body.kind == "tap":
            await life.advance(uow, ch.id)
            row, result = await life.advance(uow, ch.id, [tb.SimEvent("tap", now)])
        elif body.kind == "command":
            if body.command is None:
                raise AppError("command_required", 422)
            await life.advance(uow, ch.id)
            row, result = await life.advance(
                uow,
                ch.id,
                [
                    tb.SimEvent(
                        "command", now, action_id=body.command.type.value, target_id=body.command.target_id
                    )
                ],
            )
        else:
            row, result = await self._chat(uow, acc, ch, body, lang, resp)
        resp["action"], resp["rejected"] = _action_outcome(result)
        resp["state"] = life.snapshot(row)
        return resp

    async def _chat(
        self,
        uow: UnitOfWork,
        acc: Account,
        ch: Character,
        body: InteractionIn,
        lang: str,
        resp: dict[str, Any],
    ):
        life, safety, memory = self.c.service("life"), self.c.service("safety"), self.c.service("memory")
        text = unicodedata.normalize("NFC", (body.text or "").strip())
        if not text:
            raise AppError("text_required", 422)
        now = int(uow.now.timestamp())
        verdict = await safety.screen_input(uow, acc.id, text, lang)
        if verdict.crisis:
            resp["safety"] = safety.crisis_reply(lang, acc.country)
            resp["reply"] = {
                "type": "safety",
                "speech": resp["safety"]["message"],
                "lang": lang,
                "emotion": "calm",
                "gesture": "none",
            }
            # The crisis message itself is not stored; only a content-free marker.
            await self._store(
                uow, ch, acc, body.turn_id, "user", lang, "[withheld: safety]", {"safety": "crisis"}
            )
            row, result = await life.advance(uow, ch.id, [tb.SimEvent("dialogue", now)])
            return row, result
        if verdict.blocked:
            resp["reply"] = {
                "type": "blocked",
                "speech": t("safety.blocked_input", lang),
                "lang": lang,
                "emotion": "neutral",
                "gesture": "none",
            }
            row, result = await life.advance(uow, ch.id)
            return row, result

        turns = await add_usage(uow, acc.id, "llm_turns")
        if turns > self.c.settings.llm_daily_turn_limit:
            resp["reply"] = {
                "type": "resting",
                "speech": t("dialogue.resting", lang, name=ch.name),
                "lang": lang,
                "emotion": "calm",
                "gesture": "none",
            }
            row, result = await life.advance(uow, ch.id)
            return row, result

        row, _ = await life.advance(uow, ch.id)
        rooms = self.c.service("rooms")
        objects = [
            {"id": o.id, "affordances": sorted(o.affordances)} for o in await rooms.world_objects(uow, ch.id)
        ]
        mems = [m.text for m in await memory.recent(uow, ch.id, 8)]
        history = await self._history(uow, ch.id, 6)
        room = await rooms.get_or_create(uow, ch.id, acc.id)
        tone = compose(
            read_user_style(text, [t for role, t in history if role == "user"], lang),
            vibe_for(room.environment_sku),
            body.modality,
            (ch.personality or {}).get("preset", "cheerful"),
        )
        commandable = [a.id for a in life.catalog if a.commandable]
        messages = build_messages(
            character=ch,
            snapshot=life.snapshot(row),
            objects=objects,
            memories=mems,
            history=history,
            user_text=text,
            commandable_actions=commandable,
            tone=tone,
        )
        proposal = await self._generate(uow, acc, messages, lang, tone)
        reply_type = "dialogue"
        if proposal is None or not await safety.screen_output(uow, acc.id, proposal.speech, lang):
            proposal = ActionProposal(speech=t("dialogue.fallback", lang), lang=lang)  # type: ignore[arg-type]
            reply_type = "fallback"
        proposal = shape(proposal, tone, body.turn_id)
        events = [tb.SimEvent("dialogue", now, seq=0)]
        if proposal.action is not None and proposal.action.type.value != "talk":
            events.append(
                tb.SimEvent(
                    "command",
                    now,
                    seq=1,
                    action_id=proposal.action.type.value,
                    target_id=proposal.action.target_id,
                )
            )
        row, result = await life.advance(uow, ch.id, events)
        # Conservative memory policy: nothing is remembered from a turn that touched sensitive topics.
        candidates = [] if SENSITIVE_PERSONAL in verdict.categories else proposal.memory_candidates
        await memory.propose(
            uow, character_id=ch.id, owner_id=acc.id, candidates=candidates, lang=lang, turn_id=body.turn_id
        )
        await self._store(uow, ch, acc, body.turn_id, "user", lang, text, {"modality": body.modality})
        await self._store(
            uow,
            ch,
            acc,
            body.turn_id,
            "character",
            proposal.lang.value,
            proposal.speech,
            {
                "emotion": proposal.emotion.value,
                "gesture": proposal.gesture.value,
                "type": reply_type,
                "tone": tone.public(),
            },
        )
        resp["reply"] = {
            "type": reply_type,
            "speech": proposal.speech,
            "lang": proposal.lang.value,
            "emotion": proposal.emotion.value,
            "gesture": proposal.gesture.value,
            "tone": tone.public(),
        }
        await uow.publish(
            DomainEvent(
                "dialogue.message",
                ch.id,
                {"turn_id": body.turn_id, **resp["reply"]},
                owner_id=acc.id,
                durable=False,
            )
        )
        return row, result

    async def _generate(
        self, uow: UnitOfWork, acc: Account, messages: list, lang: str, tone: Tone | None = None
    ) -> ActionProposal | None:
        try:
            result = await self.c.llm.generate(
                LLMRequest(
                    messages=messages,
                    response_schema=PROPOSAL_SCHEMA,
                    schema_name="action_proposal",
                    locale=lang,
                    metadata=tone.metadata(lang) if tone else {},
                )
            )
        except Exception:
            log.exception("llm generation failed")
            return None
        await add_usage(uow, acc.id, "llm_tokens_in", result.usage.input_tokens)
        await add_usage(uow, acc.id, "llm_tokens_out", result.usage.output_tokens)
        try:
            return ActionProposal.model_validate(result.parsed if result.parsed is not None else {})
        except ValidationError:
            log.warning("invalid action proposal from %s", result.model)
            return None

    async def _history(self, uow: UnitOfWork, character_id: uuid.UUID, n: int) -> list[tuple[str, str]]:
        rows = (
            await uow.session.scalars(
                select(DialogueMessage)
                .where(DialogueMessage.character_id == character_id)
                .order_by(DialogueMessage.created_at.desc())
                .limit(n)
            )
        ).all()
        return [(m.role, m.text) for m in reversed(rows) if not m.meta.get("safety")]

    async def _store(
        self,
        uow: UnitOfWork,
        ch: Character,
        acc: Account,
        turn_id: str,
        role: str,
        lang: str,
        text: str,
        meta: dict[str, Any],
    ) -> None:
        uow.session.add(
            DialogueMessage(
                character_id=ch.id,
                owner_id=acc.id,
                turn_id=turn_id,
                role=role,
                lang=lang,
                text=text[:1200],
                meta=meta,
                created_at=uow.now + timedelta(microseconds=1 if role == "character" else 0),
            )
        )


@router.post("/interactions")
async def interact(
    character_id: uuid.UUID,
    body: InteractionIn,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    svc: DialogueService = c.service("dialogue")
    async with c.uow() as uow:
        ch = await get_owned(uow, acc.id, character_id, lock=True)

        async def run() -> dict[str, Any]:
            return await svc.interact(uow, acc, ch, body)

        resp, replayed = await run_idempotent(uow, "interaction", acc.id, body.idempotency_key, run)
    return {**resp, "replayed": replayed}


@router.get("/messages")
async def messages(
    character_id: uuid.UUID,
    limit: int = 50,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> dict[str, Any]:
    async with c.uow() as uow:
        await get_owned(uow, acc.id, character_id)
        rows = (
            await uow.session.scalars(
                select(DialogueMessage)
                .where(DialogueMessage.character_id == character_id)
                .order_by(DialogueMessage.created_at.desc())
                .limit(min(limit, 200))
            )
        ).all()
    return {
        "items": [
            {
                "turn_id": m.turn_id,
                "role": m.role,
                "lang": m.lang,
                "text": m.text,
                "meta": m.meta,
                "created_at": m.created_at.isoformat(),
            }
            for m in reversed(rows)
        ]
    }


async def _export(uow: UnitOfWork, acc: Any) -> list[dict[str, Any]]:
    rows = await uow.session.scalars(select(DialogueMessage).where(DialogueMessage.owner_id == acc.id))
    return [
        {
            "turn_id": m.turn_id,
            "role": m.role,
            "lang": m.lang,
            "text": m.text,
            "created_at": m.created_at.isoformat(),
        }
        for m in rows.all()
    ]


def _wire(c: Container) -> None:
    c.services["dialogue"] = DialogueService(c)


api = APIRouter()
api.include_router(router)
api.include_router(voice_router)

module = Module(
    name="dialogue",
    router=api,
    requires=("life", "safety", "memory"),
    wire=_wire,
    export=_export,
    models=("tla_api.modules.dialogue.models",),
)
