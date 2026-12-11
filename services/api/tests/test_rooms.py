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
    assert room["environment"] == "env_cozy_room"
    url = f"/v1/rooms/{room['id']}/environment"

    # Not owned yet: refused, localized.
    r = await client.put(url, headers=H("alice"), json={"sku": "env_starry_night"})
    assert r.status_code == 403 and r.json()["error"]["code"] == "environment_not_owned"
    # Furniture is not an environment.
    r = await client.put(url, headers=H("alice"), json={"sku": "sofa_cloud"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_an_environment"

    # Buy it with fake payments, then switch to it and back to the starter room.
    co = (
        await client.post(
            "/v1/checkout", headers=H("alice"), json={"sku": "env_starry_night", "idempotency_key": key()}
        )
    ).json()
    order_id = co["order"]["id"]
    assert (await client.post(f"/v1/dev/payments/fake/{order_id}/pay", headers=H("alice"))).status_code == 200
    r = await client.put(url, headers=H("alice"), json={"sku": "env_starry_night"})
    assert r.status_code == 200 and r.json()["environment"] == "env_starry_night"
    again = (await client.get(f"/v1/rooms/{room['id']}", headers=H("alice"))).json()
    assert again["environment"] == "env_starry_night"
    r = await client.put(url, headers=H("alice"), json={"sku": "env_cozy_room"})
    assert r.json()["environment"] == "env_cozy_room"

    # Someone else's room is not found.
    await onboard(client, "bob")
    r = await client.put(url, headers=H("bob"), json={"sku": "env_cozy_room"})
    assert r.status_code == 404


async def test_environments_are_not_placed_as_furniture(client):
    _, room = await _room(client)
    assert all(not i["sku"].startswith("env_") for i in room["items"])
