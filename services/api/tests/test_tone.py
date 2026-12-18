"""Conversation tone: the reply adapts to the user's style, the scene's vibe and typing vs talking."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from tla_api.modules.dialogue.prompting import build_messages
from tla_api.modules.dialogue.tone import (
    SCENE_VIBES,
    VIBES,
    UserStyle,
    compose,
    read_user_style,
    shape,
    tone_instructions,
    vibe_for,
)
from tla_contracts import ActionProposal

from .conftest import H, key, onboard

# ---- reading the user's style -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "lang", "register", "energy"),
    [
        ("heyyy omg lol that's sooo cool!!", "en", "casual", "high"),
        ("Good evening. Could you please tell me about your day?", "en", "polite", "low"),
        ("やっほー！めっちゃたのしいじゃん！！", "ja", "casual", "high"),
        ("こんにちは。今日はいかがでしょうか。お話しできますか。", "ja", "polite", "low"),
        ("hihi đc nè, vui ghê!!", "vi", "casual", "high"),
        ("Dạ, xin chào bạn ạ.", "vi", "polite", "low"),
        ("what are you doing", "en", "neutral", "mid"),
    ],
)
def test_reads_register_and_energy_from_how_the_user_writes(text, lang, register, energy):
    style = read_user_style(text, [], lang)
    assert (style.register, style.energy) == (register, energy), style


@pytest.mark.parametrize(
    ("text", "lang", "feeling"),
    [
        ("I had a bad day, I'm so tired", "en", "down"),
        ("今日はつらいことがあって…", "ja", "down"),
        ("hôm nay mình buồn quá", "vi", "down"),
        ("yay I passed my exam!", "en", "excited"),
        ("やったー！", "ja", "excited"),
        ("nice weather", "en", "neutral"),
    ],
)
def test_reads_how_this_message_feels(text, lang, feeling):
    style = read_user_style(text, [], lang)
    assert style.feeling == feeling
    if feeling == "down":
        assert style.energy == "low"


def test_emoji_and_short_messages_and_earlier_messages_count():
    assert read_user_style("hi 😊🌸", [], "en").emoji
    assert read_user_style("hello", ["hi 😊", "yay 🌸"], "en").emoji
    assert not read_user_style("Good evening.", ["hi 😊"], "en").emoji
    assert not read_user_style("hi", [], "en").emoji
    assert read_user_style("ok", ["k", "sure"], "en").brevity == "short"
    # A casual habit carries over from earlier messages to a plain one.
    assert read_user_style("what's up", ["lol yeah", "gonna nap haha"], "en").register == "casual"


# ---- scenes and the combined tone --------------------------------------------------------------------


def test_every_environment_has_a_vibe_with_lines_in_three_languages():
    import json
    from pathlib import Path

    root = Path(__file__).parents[3]
    catalog = json.loads((root / "assets/catalog/catalog_v1.json").read_text(encoding="utf-8"))
    envs = [i["sku"] for i in catalog["items"] if i["slot"] == "environment"]
    for sku in envs:
        assert sku in SCENE_VIBES, sku
    for v in VIBES.values():
        assert set(v.describe) == set(v.flavour) == {"en", "ja", "vi"}, v.id
        assert v.gestures
    assert vibe_for(None).id == "cozy" and vibe_for("env_unknown").id == "cozy"


def test_the_scene_nudges_energy_and_comfort_wins_over_the_scene():
    mid = UserStyle(energy="mid")
    assert compose(mid, VIBES["sweet"]).energy == "high"
    assert compose(mid, VIBES["dreamy"]).energy == "low"
    assert compose(mid, VIBES["cozy"]).energy == "mid"
    assert compose(mid, VIBES["cozy"], preset="calm").energy == "low"
    down = UserStyle(energy="low", feeling="down", emoji=True)
    tone = compose(down, VIBES["neon"])
    assert tone.energy == "low" and not tone.emoji
    assert tone.gestures() == ("nod", "think")


def test_talking_means_short_replies_without_emoji_and_a_voice_that_follows_the_energy():
    tone = compose(UserStyle(energy="high", emoji=True), VIBES["sweet"], "voice")
    assert tone.modality == "voice" and tone.length == "short" and not tone.emoji
    assert tone.voice()["rate"] > compose(UserStyle(energy="low"), VIBES["cozy"]).voice()["rate"]
    assert tone.public()["voice"] == tone.voice()


@pytest.mark.parametrize("lang", ["en", "ja", "vi"])
def test_prompt_carries_the_tone_in_the_reply_language(lang):
    tone = compose(UserStyle(register="casual", feeling="down"), VIBES["festive"], "voice")
    text = tone_instructions(tone, lang)
    assert VIBES["festive"].describe[lang] in text
    assert "nod" in text
    character = SimpleNamespace(
        name="Mochi", dialogue_locale=lang, address_forms={}, personality={"preset": "calm"}
    )
    if lang == "ja":
        character.address_forms = {"ja": {"first_person": "わたし", "user_suffix": "さん"}}
    if lang == "vi":
        character.address_forms = {"vi": {"self_pronoun": "mình", "user_pronoun": "bạn"}}
    msgs = build_messages(
        character=character,
        snapshot={"mood": "content"},
        objects=[],
        memories=[],
        history=[],
        user_text="hi",
        commandable_actions=["dance"],
        tone=tone,
    )
    assert text in msgs[0].content


def test_shape_removes_emoji_and_calms_loud_gestures_when_the_user_is_down():
    p = ActionProposal(speech="Yay!! 🎉 Let's party ✨", lang="en", emotion="joy", gesture="dance")
    down = compose(UserStyle(feeling="down", energy="low"), VIBES["sweet"])
    out = shape(p, down)
    assert out.speech == "Yay!! Let's party" and out.gesture.value == "nod" and out.emotion.value == "calm"
    # An action the user asked for keeps its motion.
    acting = p.model_copy(update={"action": {"type": "dance"}})
    assert shape(acting, down).gesture.value == "dance"
    # A lively user gets a gesture from the scene's palette when the model gave none.
    plain = ActionProposal(speech="Sure", lang="en")
    lively = compose(UserStyle(energy="high"), VIBES["sweet"])
    assert shape(plain, lively, "t1").gesture.value in VIBES["sweet"].gestures


# ---- end to end through the chat endpoint ---------------------------------------------------------------


async def _say(client, user, ch, text, locale="en", modality="text"):
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H(user, locale),
        json={"turn_id": key(), "idempotency_key": key(), "kind": "chat", "text": text, "modality": modality},
    )
    assert r.status_code == 200, r.json()
    return r.json()["reply"]


async def test_reply_mirrors_a_casual_excited_user_and_a_polite_one(client):
    ch = await onboard(client, "tone_en")
    casual = await _say(client, "tone_en", ch, "heyyy!! hi lol 😆🎉")
    assert casual["tone"]["register"] == "casual" and casual["tone"]["energy"] == "high"
    assert casual["speech"].startswith("Ooh! Heyyy!") and casual["speech"].endswith("🏠")
    assert casual["gesture"] == "wave"
    polite = await _say(client, "tone_en", ch, "Good evening. Hello, could you please say hello?")
    assert polite["tone"]["register"] == "polite"
    assert "lovely to see you" in polite["speech"] and "🏠" not in polite["speech"]


async def test_reply_comforts_a_user_who_sounds_down(client):
    ch = await onboard(client, "tone_down", locale="vi", country="VN")
    reply = await _say(client, "tone_down", ch, "hôm nay mình mệt và buồn quá", "vi")
    assert reply["tone"]["feeling"] == "down" and reply["tone"]["energy"] == "low"
    assert "Mình ở đây" in reply["speech"]
    assert reply["emotion"] == "calm" and reply["gesture"] == "nod"


async def test_japanese_voice_turn_is_short_and_spoken_friendly(client):
    ch = await onboard(client, "tone_ja", locale="ja", country="JP")
    reply = await _say(client, "tone_ja", ch, "やっほー！こんにちは😊😊", "ja", "voice")
    assert reply["tone"]["modality"] == "voice" and reply["tone"]["length"] == "short"
    assert "こんにちは" in reply["speech"] and "😊" not in reply["speech"] and "🏠" not in reply["speech"]
    assert reply["tone"]["voice"]["rate"] >= 1.0
    msgs = (await client.get(f"/v1/characters/{ch['id']}/messages", headers=H("tone_ja", "ja"))).json()
    assert msgs["items"][-2]["meta"]["modality"] == "voice"
    assert msgs["items"][-1]["meta"]["tone"]["modality"] == "voice"


async def test_the_world_the_character_is_in_flavours_the_reply(client):
    ch = await onboard(client, "tone_world")
    room = (await client.get(f"/v1/characters/{ch['id']}/room", headers=H("tone_world"))).json()
    co = (
        await client.post(
            "/v1/checkout",
            headers=H("tone_world"),
            json={"sku": "env_candy_kingdom", "idempotency_key": key()},
        )
    ).json()
    await client.post(f"/v1/dev/payments/fake/{co['order']['id']}/pay", headers=H("tone_world"))
    r = await client.put(
        f"/v1/rooms/{room['id']}/environment", headers=H("tone_world"), json={"sku": "env_candy_kingdom"}
    )
    assert r.status_code == 200
    reply = await _say(client, "tone_world", ch, "hello")
    assert reply["tone"]["vibe"] == "sweet" and reply["tone"]["energy"] == "high"
    assert "candy" in reply["speech"]
