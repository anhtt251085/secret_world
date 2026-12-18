from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from tla_api.adapters.clock.system import FixedClock
from tla_api.core.config import AdapterSelection, Settings
from tla_api.core.db import Base
from tla_api.main import create_app, default_registry

START = datetime(2026, 3, 2, 3, 0, tzinfo=UTC)  # 12:00 in Tokyo


def make_settings(tmp_path, **kw: Any) -> Settings:
    url = os.environ.get("TLA_TEST_DATABASE_URL") or f"sqlite+aiosqlite:///{tmp_path}/test.db"
    return Settings(
        env="test",
        database_url=url,
        adapter_options={"storage_local": {"root": str(tmp_path / "storage")}},
        **{"adapters": AdapterSelection(tts="chirp"), **kw},
    )


async def reset_db(app) -> None:
    """Postgres runs share one database: start each test from empty tables."""
    c = app.state.container
    if c.settings.database_url.startswith("postgresql"):
        async with c.engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await c.engine.dispose()


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(START)


@pytest.fixture
async def app(tmp_path, clock):
    application = create_app(
        make_settings(tmp_path), overrides={"clock": clock}, registry=default_registry(load_plugins=False)
    )
    await reset_db(application)
    async with application.router.lifespan_context(application):
        yield application


@pytest.fixture
async def client(app) -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as cl:
        yield cl


def H(user: str, lang: str = "en") -> dict[str, str]:
    return {"x-dev-user": user, "accept-language": lang}


async def onboard(
    client: httpx.AsyncClient,
    user: str = "alice",
    *,
    locale: str = "en",
    country: str = "US",
    tz: str = "Asia/Tokyo",
    **char: Any,
) -> dict[str, Any]:
    h = H(user, locale)
    r = await client.put(
        "/v1/account/settings",
        headers=h,
        json={"country": country, "ui_locale": locale, "timezone": tz, "age_confirmed": True},
    )
    assert r.status_code == 200, r.text
    body = {"name": char.pop("name", "Mochi"), "dialogue_locale": locale, **char}
    r = await client.post("/v1/characters", headers=h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def key() -> str:
    return uuid.uuid4().hex
