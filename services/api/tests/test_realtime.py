from __future__ import annotations

import asyncio

from fastapi.testclient import TestClient
from tla_api.main import create_app, default_registry

from .conftest import make_settings, reset_db


def test_websocket_backlog_then_live(tmp_path, clock):
    app = create_app(
        make_settings(tmp_path), overrides={"clock": clock}, registry=default_registry(load_plugins=False)
    )
    asyncio.run(reset_db(app))
    with TestClient(app) as tc:
        h = {"x-dev-user": "alice"}
        tc.put("/v1/account/settings", headers=h, json={"age_confirmed": True, "country": "US"})
        ch = tc.post("/v1/characters", headers=h, json={"name": "Mochi"}).json()
        with tc.websocket_connect(f"/v1/events/ws?dev_user=alice&character_id={ch['id']}&after=0") as ws:
            backlog = []
            while True:
                msg = ws.receive_json()
                if msg.get("type") == "ready":
                    break
                backlog.append(msg)
            assert backlog and backlog[0]["sequence"] == 1
            assert [m["sequence"] for m in backlog] == sorted(m["sequence"] for m in backlog)

            tc.post(f"/v1/characters/{ch['id']}/touch", headers=h)
            live = ws.receive_json()
            assert live["entity_id"] == ch["id"] and live["sequence"] > backlog[-1]["sequence"]

            ws.send_text('{"type": "heartbeat"}')
            for _ in range(20):
                if ws.receive_json().get("type") == "heartbeat_ack":
                    break
            else:
                raise AssertionError("no heartbeat ack")


def test_websocket_rejects_foreign_character(tmp_path, clock):
    import pytest
    from starlette.websockets import WebSocketDisconnect

    app = create_app(
        make_settings(tmp_path), overrides={"clock": clock}, registry=default_registry(load_plugins=False)
    )
    asyncio.run(reset_db(app))
    with TestClient(app) as tc:
        tc.put("/v1/account/settings", headers={"x-dev-user": "alice"}, json={"age_confirmed": True})
        ch = tc.post("/v1/characters", headers={"x-dev-user": "alice"}, json={"name": "Mochi"}).json()
        with (
            pytest.raises(WebSocketDisconnect),
            tc.websocket_connect(f"/v1/events/ws?dev_user=mallory&character_id={ch['id']}") as ws,
        ):
            ws.receive_json()
