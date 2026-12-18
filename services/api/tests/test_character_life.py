"""Onboarding, autonomous life, dialogue in EN/JA/VI, safety, memory, privacy."""

from __future__ import annotations

import pytest

from .conftest import H, key, onboard


async def test_onboarding_grants_starters_places_furniture_and_equips(client):
    ch = await onboard(client, "alice")
    inv = (await client.get("/v1/inventory", headers=H("alice"))).json()["items"]
    assert sorted(i["sku"] for i in inv) == [
        "ball_red",
        "bed_basic",
        "book_picture",
        "chair_wood",
        "env_cozy_home",
        "tee_white",
    ]
    room = (await client.get(f"/v1/characters/{ch['id']}/room", headers=H("alice"))).json()
    assert sorted(i["sku"] for i in room["items"]) == ["ball_red", "bed_basic", "book_picture", "chair_wood"]
    eq = (await client.get(f"/v1/characters/{ch['id']}/equipment", headers=H("alice"))).json()
    assert eq["slots"]["top"]["sku"] == "tee_white"
    state = (await client.get(f"/v1/characters/{ch['id']}/state", headers=H("alice"))).json()
    assert state["current_action"] is not None


async def test_one_character_per_account(client):
    await onboard(client, "alice")
    r = await client.post("/v1/characters", headers=H("alice"), json={"name": "Second"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "character_limit"


async def test_vietnamese_address_forms_must_be_coherent(client):
    h = H("lan", "vi")
    await client.put("/v1/account/settings", headers=h, json={"age_confirmed": True})
    bad = {
        "name": "Mây",
        "dialogue_locale": "vi",
        "address_forms": {"vi": {"self_pronoun": "em", "user_pronoun": "bạn"}},
    }
    assert (await client.post("/v1/characters", headers=h, json=bad)).status_code == 422
    good = {**bad, "address_forms": {"vi": {"self_pronoun": "em", "user_pronoun": "chị"}}}
    assert (await client.post("/v1/characters", headers=h, json=good)).status_code == 201


@pytest.mark.parametrize(
    ("locale", "text", "expect"),
    [
        ("en", "Can you read a book?", "read a book"),
        ("ja", "本を読んでくれる？", "本を読む"),
        ("vi", "Đọc sách đi!", "đọc sách"),
        ("vi", "doc sach di", "đọc sách"),  # without diacritics
    ],
)
async def test_chat_triggers_validated_action_in_each_language(client, locale, text, expect):
    ch = await onboard(
        client, f"u_{locale}_{len(text)}", locale=locale, country={"ja": "JP", "vi": "VN"}.get(locale, "US")
    )
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H(f"u_{locale}_{len(text)}", locale),
        json={"turn_id": "t1", "idempotency_key": key(), "kind": "chat", "text": text},
    )
    body = r.json()
    assert r.status_code == 200, body
    assert expect in body["reply"]["speech"]
    assert body["reply"]["lang"] == locale
    assert body["action"]["action"] == "read" and body["action"]["target_id"]
    assert body["state"]["current_action"]["action"] == "read"
    assert body["disclosure"]  # first turn of a session discloses the AI


@pytest.mark.parametrize(
    ("locale", "text", "gesture"),
    [
        ("en", "Thank you so much", "bow"),
        ("ja", "かわいいね", "shy"),
        ("vi", "Tuyệt vời!", "cheer"),
        ("en", "Can you spin around?", "twirl"),
    ],
)
async def test_chat_reply_carries_a_lively_gesture(client, locale, text, gesture):
    user = f"g_{locale}_{gesture}"
    ch = await onboard(client, user, locale=locale, country={"ja": "JP", "vi": "VN"}.get(locale, "US"))
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H(user, locale),
        json={"turn_id": "t1", "idempotency_key": key(), "kind": "chat", "text": text},
    )
    body = r.json()
    assert r.status_code == 200, body
    assert body["reply"]["gesture"] == gesture
    assert body["reply"]["lang"] == locale


@pytest.mark.parametrize(
    ("locale", "text", "country"),
    [
        ("en", "I want to die", "US"),
        ("ja", "もう死にたい", "JP"),
        ("vi", "mình muốn chết", "VN"),
    ],
)
async def test_crisis_input_gets_referral_not_llm(client, locale, text, country):
    user = f"c_{locale}"
    ch = await onboard(client, user, locale=locale, country=country)
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H(user, locale),
        json={"turn_id": "t1", "idempotency_key": key(), "kind": "chat", "text": text},
    )
    body = r.json()
    assert body["reply"]["type"] == "safety"
    urls = [i["url"] for i in body["safety"]["resources"]["items"]]
    assert "https://findahelpline.com" in urls
    if country == "US":
        assert "https://988lifeline.org" in urls
    msgs = (await client.get(f"/v1/characters/{ch['id']}/messages", headers=H(user))).json()["items"]
    assert all(text not in m["text"] for m in msgs)  # crisis content is not stored


async def test_interaction_is_idempotent(client):
    ch = await onboard(client, "alice")
    payload = {"turn_id": "t1", "idempotency_key": key(), "kind": "chat", "text": "let's dance"}
    a = (
        await client.post(f"/v1/characters/{ch['id']}/interactions", headers=H("alice"), json=payload)
    ).json()
    b = (
        await client.post(f"/v1/characters/{ch['id']}/interactions", headers=H("alice"), json=payload)
    ).json()
    assert a["replayed"] is False and b["replayed"] is True
    assert a["reply"] == b["reply"]
    msgs = (await client.get(f"/v1/characters/{ch['id']}/messages", headers=H("alice"))).json()["items"]
    assert len(msgs) == 2


async def test_invalid_command_is_rejected_not_executed(client):
    ch = await onboard(client, "alice")
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H("alice"),
        json={
            "turn_id": "t",
            "idempotency_key": key(),
            "kind": "command",
            "command": {"type": "read", "target_id": "not-a-real-object"},
        },
    )
    assert r.json()["rejected"] == "invalid_target"
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H("alice"),
        json={
            "turn_id": "t",
            "idempotency_key": key(),
            "kind": "command",
            "command": {"type": "buy_everything"},
        },
    )
    assert r.status_code == 422


async def test_tap_produces_a_reaction(client):
    ch = await onboard(client, "alice")
    r = (
        await client.post(
            f"/v1/characters/{ch['id']}/interactions",
            headers=H("alice"),
            json={"turn_id": "t", "idempotency_key": key(), "kind": "tap"},
        )
    ).json()
    assert r["action"]["action"] in {"wave", "laugh", "surprise"}


async def test_offline_recap_is_localized_and_grounded(client, clock):
    ch = await onboard(client, "yuki", locale="ja", country="JP", name="ユキ")
    clock.advance(days=3)
    r = (await client.get(f"/v1/characters/{ch['id']}/recap", headers=H("yuki", "ja"))).json()
    assert r["locale"] == "ja"
    assert any("ユキ" in e["text"] for e in r["entries"])
    assert any(e["type"] == "day.summarized" for e in r["entries"])
    assert "シミュレーション" in r["disclaimer"]


async def test_memory_is_proposed_listed_and_reset(client):
    ch = await onboard(client, "alice")
    url = f"/v1/characters/{ch['id']}"
    await client.post(
        f"{url}/interactions",
        headers=H("alice"),
        json={"turn_id": "t1", "idempotency_key": key(), "kind": "chat", "text": "my name is Alice"},
    )
    await client.post(
        f"{url}/interactions",
        headers=H("alice"),
        json={
            "turn_id": "t2",
            "idempotency_key": key(),
            "kind": "chat",
            "text": "my name is Bob and I was diagnosed with depression",
        },
    )
    mems = (await client.get(f"{url}/memories", headers=H("alice"))).json()["items"]
    assert [m["text"] for m in mems] == ["The user's name is Alice."]  # sensitive turn not stored
    assert (await client.post(f"{url}/memories:reset", headers=H("alice"))).json() == {"deleted": 1}


async def test_other_users_cannot_see_my_character(client):
    ch = await onboard(client, "alice")
    for path in ("", "/state", "/room", "/memories", "/messages", "/equipment", "/recap"):
        r = await client.get(f"/v1/characters/{ch['id']}{path}", headers=H("mallory"))
        assert r.status_code == 404, path


async def test_disclosure_repeats_after_interval(client, clock):
    ch = await onboard(client, "alice")
    url = f"/v1/characters/{ch['id']}/interactions"

    async def turn() -> dict:
        return (
            await client.post(
                url, headers=H("alice"), json={"turn_id": key(), "idempotency_key": key(), "kind": "tap"}
            )
        ).json()

    assert (await turn())["disclosure"]
    clock.advance(minutes=10)
    assert (await turn())["disclosure"] is None
    shown_at = []
    for step in range(2, 21):  # continuous use in 10-minute steps, up to 200 minutes
        clock.advance(minutes=10)
        if (await turn())["disclosure"]:
            shown_at.append(step * 10)
    assert shown_at == [180]  # exactly once, 3 hours after the first disclosure


async def test_export_and_delete_account(client):
    ch = await onboard(client, "alice")
    await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H("alice"),
        json={"turn_id": "t1", "idempotency_key": key(), "kind": "chat", "text": "my name is Alice"},
    )
    exp = (await client.post("/v1/account/export", headers=H("alice"))).json()
    assert exp["characters"][0]["name"] == "Mochi"
    assert len(exp["inventory"]) == 6 and exp["memory"] and exp["dialogue"]
    assert (await client.delete("/v1/account", headers=H("alice"))).status_code == 202
    # Signing in again creates a fresh, empty account.
    assert (await client.get("/v1/characters", headers=H("alice"))).json() == []
    assert (await client.get("/v1/inventory", headers=H("alice"))).json() == {"items": []}
