"""Companion safety layer: crisis detection/referral, AI disclosure, output policy (spec v0.2 section 7)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete

from ...core.container import Container
from ...core.deps import get_locale
from ...core.events import PublishedEvent, UnitOfWork
from ...core.i18n import t
from ...core.module import Module
from .models import DisclosureState, SafetyEvent
from .service import SafetyService, crisis_resources

router = APIRouter(prefix="/v1/safety", tags=["safety"])


@router.get("/resources")
async def resources(country: str | None = Query(default=None, pattern=r"^[A-Z]{2}$")) -> dict[str, Any]:
    return crisis_resources(country)


@router.get("/disclosure")
async def disclosure(locale: str = Depends(get_locale)) -> dict[str, str]:
    return {"text": t("safety.disclosure", locale), "protocol_url": "/safety-protocol"}


def _wire(c: Container) -> None:
    c.services["safety"] = SafetyService(c)

    async def on_account_deleted(uow: UnitOfWork, ev: PublishedEvent) -> None:
        owner = uuid.UUID(ev.payload["account_id"])
        await uow.session.execute(delete(SafetyEvent).where(SafetyEvent.owner_id == owner))
        await uow.session.execute(delete(DisclosureState).where(DisclosureState.owner_id == owner))

    c.bus.subscribe("account.deletion_requested", on_account_deleted)


module = Module(
    name="safety", router=router, requires=("account",), wire=_wire, models=("tla_api.modules.safety.models",)
)
