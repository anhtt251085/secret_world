"""Animal characters: a furnished room, the starter tee on, and any outfit from the shop."""

import pytest

from .conftest import H, onboard
from .test_commerce import _buy

PETS = ["pet_cat_v1", "pet_dog_v1", "pet_bunny_v1", "pet_bear_v1"]


@pytest.mark.parametrize("family", PETS)
async def test_pet_gets_room_and_starter_tee(client, family):
    ch = await onboard(
        client,
        "alice",
        family_id=family,
        appearance={"presets": {"pattern": "solid"}, "colors": {"fur": "#f6c89f"}},
    )
    assert ch["family_id"] == family
    room = (await client.get(f"/v1/characters/{ch['id']}/room", headers=H("alice"))).json()
    assert sorted(i["sku"] for i in room["items"]) == ["ball_red", "bed_basic", "book_picture", "chair_wood"]
    eq = (await client.get(f"/v1/characters/{ch['id']}/equipment", headers=H("alice"))).json()["slots"]
    assert eq["top"]["sku"] == "tee_white"  # animals wear clothes too


async def test_cat_can_wear_a_hat_and_a_hoodie(client):
    ch = await onboard(client, "alice", family_id="pet_cat_v1")
    for sku in ("hat_straw", "hoodie_mint"):
        co = await _buy(client, "alice", sku)
        await client.post(f"/v1/dev/payments/fake/{co['order']['id']}/pay", headers=H("alice"))
    inv = {i["sku"]: i for i in (await client.get("/v1/inventory", headers=H("alice"))).json()["items"]}
    url = f"/v1/characters/{ch['id']}/equipment"
    r = await client.put(f"{url}/head", headers=H("alice"), json={"entitlement_id": inv["hat_straw"]["id"]})
    assert r.json()["slots"]["head"]["sku"] == "hat_straw"
    r = await client.put(f"{url}/top", headers=H("alice"), json={"entitlement_id": inv["hoodie_mint"]["id"]})
    assert r.json()["slots"]["top"]["sku"] == "hoodie_mint"
