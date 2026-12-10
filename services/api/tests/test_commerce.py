from __future__ import annotations

import uuid

from .conftest import H, key, onboard


async def _buy(client, user: str, sku: str) -> dict:
    r = await client.post("/v1/checkout", headers=H(user), json={"sku": sku, "idempotency_key": key()})
    assert r.status_code == 200, r.text
    return r.json()


async def test_catalog_is_priced_and_localized_per_market(client):
    await onboard(client, "taro", locale="ja", country="JP")
    cat = (await client.get("/v1/catalog", headers=H("taro", "ja"))).json()
    assert cat["market"] == "JP" and cat["currency"] == "JPY"
    hat = next(i for i in cat["items"] if i["sku"] == "hat_straw")
    assert hat["name"] == "麦わら帽子" and hat["price"] == {"currency": "JPY", "amount_minor": 300}
    await onboard(client, "lan", locale="vi", country="VN")
    cat = (await client.get("/v1/catalog", headers=H("lan", "vi"))).json()
    hat = next(i for i in cat["items"] if i["sku"] == "hat_straw")
    assert hat["name"] == "Mũ rơm" and hat["price"]["currency"] == "VND"


async def test_purchase_grant_equip_refund_lifecycle(client, app):
    ch = await onboard(client, "alice")
    co = await _buy(client, "alice", "hat_straw")
    order_id = co["order"]["id"]
    assert co["order"]["status"] == "pending" and co["checkout_url"]

    assert (await client.post(f"/v1/dev/payments/fake/{order_id}/pay", headers=H("alice"))).json() == {
        "status": "paid"
    }
    inv = (await client.get("/v1/inventory", headers=H("alice"))).json()["items"]
    hat = next(i for i in inv if i["sku"] == "hat_straw")
    assert hat["origin_type"] == "purchase"

    r = await client.put(
        f"/v1/characters/{ch['id']}/equipment/head", headers=H("alice"), json={"entitlement_id": hat["id"]}
    )
    assert r.json()["slots"]["head"]["sku"] == "hat_straw"
    r = await client.put(
        f"/v1/characters/{ch['id']}/equipment/face", headers=H("alice"), json={"entitlement_id": hat["id"]}
    )
    assert r.json()["error"]["code"] == "item_slot_mismatch"

    # Buying again while owned is refused.
    r = await client.post(
        "/v1/checkout", headers=H("alice"), json={"sku": "hat_straw", "idempotency_key": key()}
    )
    assert r.status_code == 409

    assert (await client.post(f"/v1/dev/payments/fake/{order_id}/refund", headers=H("alice"))).json() == {
        "status": "refunded"
    }
    inv = (await client.get("/v1/inventory", headers=H("alice"))).json()["items"]
    assert "hat_straw" not in [i["sku"] for i in inv]
    eq = (await client.get(f"/v1/characters/{ch['id']}/equipment", headers=H("alice"))).json()["slots"]
    assert "head" not in eq
    orders = (await client.get("/v1/orders", headers=H("alice"))).json()["items"]
    assert orders[0]["status"] == "refunded"


async def test_webhooks_are_verified_idempotent_and_checked(client, app):
    await onboard(client, "alice")
    co = await _buy(client, "alice", "glasses_round")
    fake = app.state.container.payments["fake"]
    oid = uuid.UUID(co["order"]["id"])

    body, headers = fake.build_webhook(
        kind="paid", order_id=oid, amount_minor=99, currency="USD", event_id="evt_1"
    )
    assert (await client.post("/v1/webhooks/fake", content=body, headers=headers)).json() == {
        "status": "paid"
    }
    assert (await client.post("/v1/webhooks/fake", content=body, headers=headers)).json() == {
        "status": "duplicate"
    }
    body2, headers2 = fake.build_webhook(
        kind="paid", order_id=oid, amount_minor=99, currency="USD", event_id="evt_2"
    )
    assert (await client.post("/v1/webhooks/fake", content=body2, headers=headers2)).json() == {
        "status": "already_paid"
    }
    inv = (await client.get("/v1/inventory", headers=H("alice"))).json()["items"]
    assert [i["sku"] for i in inv].count("glasses_round") == 1

    r = await client.post("/v1/webhooks/fake", content=body, headers={"x-fake-signature": "forged"})
    assert r.status_code == 400

    co2 = await _buy(client, "alice", "hoodie_mint")
    body3, headers3 = fake.build_webhook(
        kind="paid", order_id=uuid.UUID(co2["order"]["id"]), amount_minor=1, currency="USD"
    )
    assert (await client.post("/v1/webhooks/fake", content=body3, headers=headers3)).json() == {
        "status": "amount_mismatch"
    }


async def test_checkout_rejects_starters_and_unknown(client):
    await onboard(client, "alice")
    for sku in ("tee_white", "nope_nope"):
        r = await client.post("/v1/checkout", headers=H("alice"), json={"sku": sku, "idempotency_key": key()})
        assert r.json()["error"]["code"] == "not_for_sale"


async def test_checkout_idempotency(client):
    await onboard(client, "alice")
    payload = {"sku": "lamp_moon", "idempotency_key": key()}
    a = (await client.post("/v1/checkout", headers=H("alice"), json=payload)).json()
    b = (await client.post("/v1/checkout", headers=H("alice"), json=payload)).json()
    assert a["order"]["id"] == b["order"]["id"] and b["replayed"] is True
