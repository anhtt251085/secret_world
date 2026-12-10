from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import timedelta
from functools import cache
from pathlib import Path
from typing import Any

from ...core.container import Container
from ...core.events import UnitOfWork
from ...core.i18n import t
from ...ports.moderation import SENSITIVE_PERSONAL
from .models import DisclosureState, SafetyEvent

RESOURCES_PATH = Path(__file__).with_name("resources.json")


@cache
def load_resources() -> dict[str, Any]:
    return json.loads(RESOURCES_PATH.read_text(encoding="utf-8"))


def crisis_resources(country: str | None) -> dict[str, Any]:
    data = load_resources()
    entries = data["countries"].get(country or "", [])
    return {"version": data["version"], "items": entries + data["fallback"]}


@dataclass(frozen=True)
class InputVerdict:
    crisis: bool
    blocked: bool
    categories: frozenset[str]


class SafetyService:
    def __init__(self, c: Container) -> None:
        self.c = c

    async def screen_input(self, uow: UnitOfWork, owner_id: uuid.UUID, text: str, lang: str) -> InputVerdict:
        res = await self.c.moderation.classify_input(text, lang)
        verdict = InputVerdict(crisis=res.self_harm, blocked=res.blocked, categories=res.categories)
        if verdict.crisis:
            uow.session.add(
                SafetyEvent(
                    owner_id=owner_id,
                    kind="crisis_referral",
                    locale=lang,
                    resource_version=load_resources()["version"],
                    created_at=uow.now,
                )
            )
        elif verdict.blocked:
            uow.session.add(
                SafetyEvent(owner_id=owner_id, kind="input_blocked", locale=lang, created_at=uow.now)
            )
        return verdict

    async def screen_output(self, uow: UnitOfWork, owner_id: uuid.UUID, text: str, lang: str) -> bool:
        res = await self.c.moderation.classify_output(text, lang)
        if res.blocked:
            uow.session.add(
                SafetyEvent(owner_id=owner_id, kind="output_blocked", locale=lang, created_at=uow.now)
            )
        return not res.blocked

    async def is_storable_memory(self, text: str, lang: str) -> bool:
        res = await self.c.moderation.classify_input(text, lang)
        return not (res.blocked or res.self_harm or SENSITIVE_PERSONAL in res.categories)

    def crisis_reply(self, locale: str, country: str | None) -> dict[str, Any]:
        return {"message": t("safety.crisis_message", locale), "resources": crisis_resources(country)}

    async def disclosure_due(self, uow: UnitOfWork, owner_id: uuid.UUID) -> bool:
        """True at the start of a session and at least every `disclosure_interval_s` of continuous use."""
        now = uow.now
        row = await uow.session.get(DisclosureState, owner_id, with_for_update=True)
        if row is None:
            row = DisclosureState(owner_id=owner_id)
            uow.session.add(row)
        new_session = row.last_activity_at is None or now - row.last_activity_at > timedelta(
            seconds=self.c.settings.session_gap_s
        )
        stale = row.last_disclosed_at is None or now - row.last_disclosed_at >= timedelta(
            seconds=self.c.settings.disclosure_interval_s
        )
        row.last_activity_at = now
        if new_session or stale:
            row.last_disclosed_at = now
            return True
        return False
