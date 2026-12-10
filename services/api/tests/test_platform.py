"""The extension machinery: adapter registry, module system, plugin hooks, i18n."""

from __future__ import annotations

import json
from typing import Protocol, runtime_checkable

import httpx
import pytest
from fastapi import APIRouter
from tla_api.core.events import DomainEvent
from tla_api.core.i18n import LOCALE_DIR, catalog, negotiate
from tla_api.core.module import Module, ModuleError, resolve
from tla_api.core.plugins import AdapterError, AdapterRegistry
from tla_api.main import create_app, default_registry
from tla_api.ports.llm import LLMRequest, LLMResult, LLMUsage

from .conftest import H, make_settings, onboard, reset_db


def test_registry_rejects_unknown_and_nonconforming(tmp_path):
    reg = default_registry(load_plugins=False)
    s = make_settings(tmp_path)
    with pytest.raises(AdapterError, match="available"):
        reg.create("llm", "does_not_exist", s)
    reg.register("llm", "broken", lambda ctx: object())
    with pytest.raises(AdapterError, match="does not implement"):
        reg.create("llm", "broken", s)


def test_plugin_can_define_a_new_port(tmp_path):
    @runtime_checkable
    class Translator(Protocol):
        async def translate(self, text: str, target: str) -> str: ...

    class Echo:
        async def translate(self, text: str, target: str) -> str:
            return text

    reg = AdapterRegistry()
    reg.define_port("translator", Translator)
    reg.register("translator", "echo", lambda ctx: Echo())
    assert isinstance(reg.create("translator", "echo", make_settings(tmp_path)), Echo)


def test_module_resolution_errors():
    a = Module("a", requires=("b",))
    b = Module("b", requires=("a",))
    with pytest.raises(ModuleError, match="not enabled"):
        resolve({"a": a, "b": b}, ["a"])
    with pytest.raises(ModuleError, match="cycle"):
        resolve({"a": a, "b": b}, ["*"])
    with pytest.raises(ModuleError, match="unknown"):
        resolve({"a": a}, ["zzz"])


async def test_override_adapter_and_extra_module(tmp_path, clock):
    """A plugin module adds a route and reacts to core events; an LLM override replaces the adapter."""
    seen: list[str] = []

    class CannedLLM:
        async def generate(self, request: LLMRequest) -> LLMResult:
            data = {"speech": "canned", "lang": request.locale, "action": {"type": "dance"}}
            return LLMResult(json.dumps(data), data, LLMUsage(1, 1), "canned")

    router = APIRouter()

    @router.get("/v1/hello-plugin")
    async def hello() -> dict[str, str]:
        return {"hello": "plugin"}

    def wire(c):
        async def on_created(uow, ev):
            seen.append(ev.payload["name"])
            await uow.publish(
                DomainEvent("plugin.welcomed", ev.entity_id, {"ok": True}, owner_id=ev.owner_id)
            )

        c.bus.subscribe("character.created", on_created)

    plugin = Module("welcome_plugin", router=router, requires=("characters",), wire=wire)
    app = create_app(
        make_settings(tmp_path),
        overrides={"clock": clock, "llm": CannedLLM()},
        registry=default_registry(load_plugins=False),
        extra_modules=[plugin],
    )
    await reset_db(app)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as client,
    ):
        assert (await client.get("/v1/hello-plugin")).json() == {"hello": "plugin"}
        ch = await onboard(client, "pluggy", name="Pip")
        assert seen == ["Pip"]
        r = await client.post(
            f"/v1/characters/{ch['id']}/interactions",
            headers=H("pluggy"),
            json={"turn_id": "t1", "idempotency_key": "k" * 10, "kind": "chat", "text": "hey"},
        )
        assert r.json()["reply"]["speech"] == "canned"
        assert r.json()["action"]["action"] == "dance"
        meta = (await client.get("/v1/meta")).json()
        assert "welcome_plugin" in meta["modules"] and meta["adapters"]["llm"] == "CannedLLM"
        ev = (await client.get("/v1/events", headers=H("pluggy"), params={"entity_id": ch["id"]})).json()
        assert "plugin.welcomed" in [e["type"] for e in ev["items"]]


def test_locale_catalogs_complete():
    en = set(catalog("en"))
    for lang in ("ja", "vi"):
        missing = en - set(catalog(lang))
        assert not missing, f"{lang} missing keys: {sorted(missing)}"
    assert {p.stem for p in LOCALE_DIR.glob("*.json")} == {"en", "ja", "vi"}


def test_negotiate():
    assert negotiate("vi-VN,vi;q=0.9,en;q=0.8") == "vi"
    assert negotiate("fr-FR, ja;q=0.5") == "ja"
    assert negotiate("de") == "en"
    assert negotiate(None) == "en"


async def test_health_and_meta(client):
    assert (await client.get("/healthz")).json() == {"status": "ok"}
    meta = (await client.get("/v1/meta")).json()
    assert meta["locales"] == ["en", "ja", "vi"]
    assert meta["markets"] == {"US": "USD", "JP": "JPY", "VN": "VND"}


async def test_errors_are_localized(client):
    r = await client.post("/v1/characters", headers=H("bob", "ja"), json={"name": "X"})
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "age_confirmation_required"
    assert "18歳" in r.json()["error"]["message"]
    r = await client.get("/v1/account")
    assert r.status_code == 401
