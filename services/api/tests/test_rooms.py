from __future__ import annotations

from .conftest import H, key, onboard


async def _room(client, user="alice"):
    ch = await onboard(client, user)
    room = (await client.get(f"/v1/characters/{ch['id']}/room", headers=H(user))).json()
    return ch, room


async def test_layout_update_validates_and_versions(client):
    ch, room = await _room(client)
    items = [{"entitlement_id": i["entitlement_id"], "x": i["x"], "z": i["z"]} for i in room["items"]]
    url = f"/v1/rooms/{room['id']}/layout"

    r = await client.put(
        url,
        headers=H("alice"),
        json={"layout_version": room["layout_version"], "items": [{**items[0], "x": 2.9}] + items[1:]},
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "layout_out_of_bounds"

    r = await client.put(
        url,
        headers=H("alice"),
        json={
            "layout_version": room["layout_version"],
            "items": [{**it, "x": 0.0, "z": 0.0} for it in items],
        },
    )
    assert r.json()["error"]["code"] == "layout_overlap"

    r = await client.put(url, headers=H("alice"), json={"layout_version": 999, "items": items})
    assert r.status_code == 409

    # Remove the book: the character can no longer be asked to read.
    without_book = [it for it, raw in zip(items, room["items"], strict=True) if raw["sku"] != "book_picture"]
    r = await client.put(
        url, headers=H("alice"), json={"layout_version": room["layout_version"], "items": without_book}
    )
    assert r.status_code == 200 and r.json()["layout_version"] == room["layout_version"] + 1
    resp = (
        await client.post(
            f"/v1/characters/{ch['id']}/interactions",
            headers=H("alice"),
            json={
                "turn_id": "t",
                "idempotency_key": "k" * 12,
                "kind": "command",
                "command": {"type": "read"},
            },
        )
    ).json()
    assert resp["rejected"] == "no_object"


async def test_cannot_place_wearables_or_foreign_items(client):
    _, room = await _room(client, "alice")
    _, other = await _room(client, "bob")
    inv = (await client.get("/v1/inventory", headers=H("alice"))).json()["items"]
    tee = next(i for i in inv if i["sku"] == "tee_white")
    url = f"/v1/rooms/{room['id']}/layout"
    r = await client.put(
        url,
        headers=H("alice"),
        json={
            "layout_version": room["layout_version"],
            "items": [{"entitlement_id": tee["id"], "x": 0, "z": 0}],
        },
    )
    assert r.json()["error"]["code"] == "item_not_placeable"
    bob_item = other["items"][0]["entitlement_id"]
    r = await client.put(
        url,
        headers=H("alice"),
        json={
            "layout_version": room["layout_version"],
            "items": [{"entitlement_id": bob_item, "x": 0, "z": 0}],
        },
    )
    assert r.status_code == 404
    r = await client.get(f"/v1/rooms/{room['id']}", headers=H("bob"))
    assert r.status_code == 404


async def test_environment_starter_purchase_and_switch(client):
    _, room = await _room(client)
    assert room["environment"] == "env_cozy_home"
    url = f"/v1/rooms/{room['id']}/environment"

    # Not owned yet: refused, localized.
    r = await client.put(url, headers=H("alice"), json={"sku": "env_neon_rain"})
    assert r.status_code == 403 and r.json()["error"]["code"] == "environment_not_owned"
    # Furniture is not an environment.
    r = await client.put(url, headers=H("alice"), json={"sku": "sofa_cloud"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_an_environment"

    # Buy it with fake payments, then switch to it and back to the starter room.
    co = (
        await client.post(
            "/v1/checkout", headers=H("alice"), json={"sku": "env_neon_rain", "idempotency_key": key()}
        )
    ).json()
    order_id = co["order"]["id"]
    assert (await client.post(f"/v1/dev/payments/fake/{order_id}/pay", headers=H("alice"))).status_code == 200
    r = await client.put(url, headers=H("alice"), json={"sku": "env_neon_rain"})
    assert r.status_code == 200 and r.json()["environment"] == "env_neon_rain"
    again = (await client.get(f"/v1/rooms/{room['id']}", headers=H("alice"))).json()
    assert again["environment"] == "env_neon_rain"
    r = await client.put(url, headers=H("alice"), json={"sku": "env_cozy_home"})
    assert r.json()["environment"] == "env_cozy_home"

    # Someone else's room is not found.
    await onboard(client, "bob")
    r = await client.put(url, headers=H("bob"), json={"sku": "env_cozy_home"})
    assert r.status_code == 404


async def test_environments_are_not_placed_as_furniture(client):
    _, room = await _room(client)
    assert all(not i["sku"].startswith("env_") for i in room["items"])


async def test_scene_is_environment_dna_and_layout_rules_keep_room_walkable(client):
    from tla_contracts import EnvironmentDNA

    _, room = await _room(client)
    r = await client.get(f"/v1/rooms/{room['id']}/scene", headers=H("alice"))
    assert r.status_code == 200
    dna = EnvironmentDNA.model_validate(r.json())
    assert dna.template == "room.cozy.v1@1.0.0" and dna.revision == room["layout_version"]
    assert {p.sku for p in dna.placements} == {i["sku"] for i in room["items"]}
    assert any(a.kind == "sleep" for a in dna.anchors)
    assert room["template"] == "room.cozy.v1"

    # Putting the toy on the spawn point is refused with a localized reason.
    items = [
        {"entitlement_id": i["entitlement_id"], "x": i["x"], "z": i["z"], "rotation_deg": i["rotation_deg"]}
        for i in room["items"]
    ]
    toy = next(n for n, i in enumerate(room["items"]) if i["sku"] == "ball_red")
    items[toy] = {**items[toy], "x": 0.0, "z": 2.0}
    r = await client.put(
        f"/v1/rooms/{room['id']}/layout",
        headers=H("alice", "ja"),
        json={"layout_version": room["layout_version"], "items": items},
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "layout_blocks_spawn"
    assert "キャラクター" in r.json()["error"]["message"]


async def test_painted_rooms_are_sold_and_compile_to_their_own_theme(client):
    import json
    from pathlib import Path

    _, room = await _room(client)
    cat = (await client.get("/v1/catalog", headers=H("alice"))).json()["items"]
    themes = json.loads(
        (Path(__file__).parents[3] / "assets/scenes/themes.json").read_text(encoding="utf-8")
    )["themes"]
    envs = [i["sku"] for i in cat if i["slot"] == "environment"]
    for sku in envs:
        assert sku in themes, sku
    rooms = [s for s in envs if themes[s]["mode"] == "room3d" and s != "env_cozy_home"]
    assert len(rooms) >= 9
    for sku in rooms:
        assert themes[sku]["camera"] == "room.fixed.v1", sku
    co = (
        await client.post(
            "/v1/checkout", headers=H("alice"), json={"sku": "env_tet_home", "idempotency_key": key()}
        )
    ).json()
    await client.post(f"/v1/dev/payments/fake/{co['order']['id']}/pay", headers=H("alice"))
    r = await client.put(
        f"/v1/rooms/{room['id']}/environment", headers=H("alice"), json={"sku": "env_tet_home"}
    )
    assert r.json()["environment"] == "env_tet_home"
    scene = (await client.get(f"/v1/rooms/{room['id']}/scene", headers=H("alice"))).json()
    assert scene["theme"] == "env_tet_home" and scene["lighting"] == "tet.day" and scene["mode"] == "room3d"


async def test_open_worlds_are_sold_and_compile_to_a_district_with_a_follow_camera(client):
    import json
    from pathlib import Path

    _, room = await _room(client)
    cat = (await client.get("/v1/catalog", headers=H("alice"))).json()["items"]
    themes = json.loads(
        (Path(__file__).parents[3] / "assets/scenes/themes.json").read_text(encoding="utf-8")
    )["themes"]
    worlds = [
        i
        for i in cat
        if i["slot"] == "environment"
        and themes[i["sku"]]["mode"] == "district"
        and i["sku"] not in ("env_neon_city", "env_neon_rain")
    ]
    assert len(worlds) >= 8
    for w in worlds:
        assert themes[w["sku"]]["camera"] == "world.follow.v1", w["sku"]
        assert w["name"] and w["description"], w["sku"]
    co = (
        await client.post(
            "/v1/checkout", headers=H("alice"), json={"sku": "env_snow_village", "idempotency_key": key()}
        )
    ).json()
    await client.post(f"/v1/dev/payments/fake/{co['order']['id']}/pay", headers=H("alice"))
    r = await client.put(
        f"/v1/rooms/{room['id']}/environment", headers=H("alice"), json={"sku": "env_snow_village"}
    )
    assert r.json()["environment"] == "env_snow_village"
    scene = (await client.get(f"/v1/rooms/{room['id']}/scene", headers=H("alice"))).json()
    assert scene["mode"] == "district" and scene["camera"] == "world.follow.v1"
    assert scene["lighting"] == "snow.day" and scene["weather"] == "snow"
