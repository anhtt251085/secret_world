"""Accounts, settings (locale, country, timezone, age gate), data export and deletion."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from ...core.container import Container
from ...core.deps import get_container
from ...core.events import DomainEvent
from ...core.module import Module
from .deps import current_account
from .models import Account

router = APIRouter(prefix="/v1/account", tags=["account"])


class AccountOut(BaseModel):
    id: str
    country: str | None
    ui_locale: str
    timezone: str
    age_confirmed: bool
    market: str


class SettingsIn(BaseModel):
    country: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    ui_locale: Literal["en", "ja", "vi"] | None = None
    timezone: str | None = None
    age_confirmed: bool | None = Field(default=None, description="User confirms they are 18 or older")

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str | None) -> str | None:
        if v is None:
            return v
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as e:
            raise ValueError("unknown IANA timezone") from e
        return v


def _out(c: Container, a: Account) -> AccountOut:
    return AccountOut(
        id=str(a.id),
        country=a.country,
        ui_locale=a.ui_locale,
        timezone=a.timezone,
        age_confirmed=a.age_confirmed_at is not None,
        market=c.settings.market_for_country(a.country),
    )


@router.get("", response_model=AccountOut)
async def get_account(
    acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> AccountOut:
    return _out(c, acc)


@router.put("/settings", response_model=AccountOut)
async def put_settings(
    body: SettingsIn, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> AccountOut:
    async with c.uow() as uow:
        row = await uow.session.get(Account, acc.id, with_for_update=True)
        assert row is not None
        if body.country is not None:
            row.country = body.country
        if body.ui_locale is not None:
            row.ui_locale = body.ui_locale
        if body.timezone is not None:
            row.timezone = body.timezone
        if body.age_confirmed and row.age_confirmed_at is None:
            row.age_confirmed_at = uow.now
    return _out(c, row)


@router.post("/export")
async def export_data(
    acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> dict[str, Any]:
    """Synchronous export for the alpha; move to an async job when data grows."""
    out: dict[str, Any] = {"exported_at": None, "account": _out(c, acc).model_dump()}
    async with c.uow() as uow:
        out["exported_at"] = uow.now.isoformat()
        for m in c.modules:
            if m.export is not None:
                out[m.name] = await m.export(uow, acc)
    return out


@router.delete("", status_code=202)
async def delete_account(
    acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> dict:
    """Each module deletes its own data in a handler for `account.deletion_requested`."""
    async with c.uow() as uow:
        await uow.publish(DomainEvent("account.deletion_requested", acc.id, {"account_id": str(acc.id)}))
        row = await uow.session.get(Account, acc.id, with_for_update=True)
        assert row is not None
        row.status = "deleted"
        row.subject = f"deleted:{row.id}"
        row.country = None
        row.deleted_at = uow.now
    return {"status": "deleted"}


def utc_offset_minutes(tz: str, at: datetime) -> int:
    off = at.astimezone(ZoneInfo(tz)).utcoffset()
    return int(off.total_seconds() // 60) if off else 0


module = Module(name="account", router=router, models=("tla_api.modules.account.models",))
