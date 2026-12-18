"""The character's own speaking voice: a reply line in, a cute voice (WAV) out.

Only lines the character actually said are voiced (stored ``character`` messages), so the endpoint can't be
used as a general text-to-speech service. Each new clip counts against the account's daily
``tts_chars`` budget. Recent clips stay in a small in-process cache so a replay costs nothing. Clips are never
written to storage, so there is nothing personal to clean up after account deletion.
"""

from __future__ import annotations

import logging
import re
import uuid
from collections import OrderedDict
from typing import Literal

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, NotFound
from ...core.i18n import SUPPORTED, t
from ...core.metering import add_usage, get_usage
from ...ports.tts import VOICE_PRESETS, TTSRequest, TTSResult
from ..account.deps import current_account
from ..account.models import Account
from ..characters.schemas import voice_of
from ..characters.service import get_owned
from .models import DialogueMessage

log = logging.getLogger(__name__)
router = APIRouter(tags=["voice"])

# Extra semitones by reply energy: a lively reply sounds a little brighter, a quiet one stays put.
ENERGY_PITCH = {"low": 0.0, "mid": 0.5, "high": 1.5}
_EMOJI = re.compile("[\U0001f000-\U0001faff\u2600-\u27bf\u2b00-\u2bff\ufe0f\u200d]+")
_DECOR = re.compile(r"[~〜♪☆★]+")


def speakable(text: str) -> str:
    """What the voice actually says: no emoji or decorations (the same rule as the web client's)."""
    return re.sub(r"\s{2,}", " ", _DECOR.sub("", _EMOJI.sub("", text))).strip()


class ClipCache:
    """A small LRU of recent clips, so replaying a line neither re-synthesises nor re-meters it."""

    def __init__(self, size: int = 64) -> None:
        self.size = size
        self.items: OrderedDict[tuple, TTSResult] = OrderedDict()

    def get(self, key: tuple) -> TTSResult | None:
        hit = self.items.get(key)
        if hit is not None:
            self.items.move_to_end(key)
        return hit

    def put(self, key: tuple, clip: TTSResult) -> None:
        self.items[key] = clip
        self.items.move_to_end(key)
        while len(self.items) > self.size:
            self.items.popitem(last=False)


def _tts(c: Container):
    tts = c.adapters.get("tts")
    if tts is None:
        raise AppError("voice_unavailable", 503)
    return tts


def _cache(c: Container) -> ClipCache:
    return c.services.setdefault("voice_cache", ClipCache())


def _wav(clip: TTSResult) -> Response:
    return Response(
        clip.audio,
        media_type="audio/wav",
        headers={
            "cache-control": "private, max-age=3600",
            "x-voice-engine": clip.engine,
            "x-voice-seconds": f"{clip.seconds:.2f}",
        },
    )


@router.get(
    "/v1/characters/{character_id}/messages/{turn_id}/voice",
    response_class=Response,
    responses={
        200: {"content": {"audio/wav": {}}, "description": "The reply, spoken in the character's voice"}
    },
)
async def reply_voice(
    character_id: uuid.UUID,
    turn_id: str,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> Response:
    """The character's reply for a turn, in the character's own cute voice (WAV)."""
    tts = _tts(c)
    async with c.uow() as uow:
        ch = await get_owned(uow, acc.id, character_id)
        msg = await uow.session.scalar(
            select(DialogueMessage)
            .where(
                DialogueMessage.character_id == ch.id,
                DialogueMessage.turn_id == turn_id[:64],
                DialogueMessage.role == "character",
            )
            .order_by(DialogueMessage.created_at.desc())
            .limit(1)
        )
        if msg is None:
            raise NotFound()
        text = speakable(msg.text)
        if not text:
            raise AppError("nothing_to_say", 422)
        voice = voice_of(ch.personality)
        tone = (msg.meta or {}).get("tone") or {}
        speed = float((tone.get("voice") or {}).get("rate", 1.0))
        pitch = ENERGY_PITCH.get(tone.get("energy", "mid"), 0.5)
        key = (msg.id, voice, tts.name)
        clip = _cache(c).get(key)
        if clip is None:
            limit = c.settings.tts_daily_char_limit
            if await get_usage(uow, acc.id, "tts_chars") + len(text) > limit:
                raise AppError("voice_daily_limit", 429, limit=limit)
            clip = await tts.synthesize(TTSRequest(text, msg.lang, voice, speed, pitch))
            await add_usage(uow, acc.id, "tts_chars", len(text))
            _cache(c).put(key, clip)
    return _wav(clip)


@router.get(
    "/v1/voices/{preset}/sample",
    response_class=Response,
    responses={200: {"content": {"audio/wav": {}}, "description": "A short greeting in this voice"}},
)
async def voice_sample(
    preset: Literal["sweet", "bright", "soft"],
    lang: Literal["en", "ja", "vi"] = "en",
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> Response:
    """A fixed greeting in one of the voices, so the user can choose how their character sounds. Unmetered."""
    tts = _tts(c)
    assert preset in VOICE_PRESETS and lang in SUPPORTED
    key = ("sample", preset, lang, tts.name)
    clip = _cache(c).get(key)
    if clip is None:
        clip = await tts.synthesize(TTSRequest(t("voice.sample", lang), lang, preset))
        _cache(c).put(key, clip)
    return _wav(clip)
