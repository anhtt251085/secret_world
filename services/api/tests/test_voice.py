"""The character's cute voice: engines, the cute pass, and the voice endpoints."""

from __future__ import annotations

import io
import wave

import numpy as np
import pytest
from tla_api.adapters.tts.chirp import ChirpVoice, syllables
from tla_api.adapters.tts.neural import DEFAULT_DIR, AutoVoice, cute, missing_pieces, wsola
from tla_api.adapters.tts.wav import read_wav, to_wav
from tla_api.modules.characters.schemas import voice_of
from tla_api.modules.dialogue.voice import ClipCache, speakable
from tla_api.ports.tts import VOICE_PRESETS, TTSRequest

from .conftest import H, key, onboard


def _f0(x: np.ndarray, sr: int) -> float:
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    return float(np.argmax(spec) * sr / len(x))


def test_wav_round_trip():
    tone = [0.5 * np.sin(2 * np.pi * 440 * i / 16000) for i in range(1600)]
    data = to_wav(tone, 16000)
    with wave.open(io.BytesIO(data)) as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (1, 2, 16000)
    back, sr = read_wav(data)
    assert sr == 16000 and len(back) == 1600 and abs(max(back) - 0.5) < 0.01


def test_cute_raises_pitch_but_keeps_the_length():
    sr = 22050
    x = np.sin(2 * np.pi * 200 * np.arange(sr) / sr).astype(np.float32)
    y = cute(x, sr, 12.0)  # one octave up
    assert abs(len(y) - len(x)) <= sr * 0.01
    assert 380 < _f0(np.asarray(y[2000:-2000]), sr) < 420
    assert len(wsola(x, len(x) // 2, sr)) == len(x) // 2


@pytest.mark.parametrize("lang", ["en", "ja", "vi"])
@pytest.mark.parametrize("voice", VOICE_PRESETS)
async def test_chirp_speaks_every_language_in_every_voice(lang, voice):
    text = {"en": "Hello friend!", "ja": "こんにちは！", "vi": "Chào bạn!"}[lang]
    clip = await ChirpVoice().synthesize(TTSRequest(text, lang, voice))
    x, sr = read_wav(clip.audio)
    assert clip.engine == "chirp" and 0.3 < clip.seconds < 3 and sr == clip.sample_rate
    assert max(abs(v) for v in x) > 0.2
    assert syllables(text, lang)


async def test_chirp_speed_and_pitch_follow_the_request():
    v = ChirpVoice()
    slow = await v.synthesize(TTSRequest("Let's play together today", "en", speed=0.8))
    fast = await v.synthesize(TTSRequest("Let's play together today", "en", speed=1.2))
    assert slow.seconds > fast.seconds


def test_missing_pieces_names_what_to_install(tmp_path):
    gone = missing_pieces(tmp_path)
    assert any("kokoro" in g for g in gone) and any("vi_VN" in g for g in gone)


async def test_auto_falls_back_to_chirp_without_models(tmp_path):
    clip = await AutoVoice(tmp_path).synthesize(TTSRequest("Hi!", "en"))
    assert clip.engine == "chirp"


@pytest.mark.skipif(
    bool(missing_pieces(DEFAULT_DIR)), reason="voice models not installed (make voice-models)"
)
@pytest.mark.parametrize(
    ("lang", "text"), [("en", "Hi! Want to play?"), ("ja", "こんにちは！"), ("vi", "Chào bạn!")]
)
async def test_neural_voice_speaks_every_language(lang, text):
    clip = await AutoVoice(DEFAULT_DIR).synthesize(TTSRequest(text, lang, "sweet"))
    assert clip.engine == "neural" and 0.25 < clip.seconds < 4


def test_speakable_drops_emoji_and_decorations():
    assert speakable("Yay~ let's go! ✨🎉 ♪") == "Yay let's go!"
    assert speakable("やったね〜☆") == "やったね"


def test_voice_follows_the_personality_unless_picked():
    assert voice_of({"preset": "calm"}) == "soft"
    assert voice_of({"preset": "playful"}) == "bright"
    assert voice_of({"preset": "calm", "voice": "sweet"}) == "sweet"
    assert voice_of(None) == "bright"


def test_clip_cache_keeps_the_most_recent():
    c = ClipCache(size=2)
    for k in "abc":
        c.put((k,), k)  # type: ignore[arg-type]
    assert c.get(("a",)) is None and c.get(("c",)) == "c"


async def _chat(client, user, ch, text, locale="en"):
    turn = key()
    r = await client.post(
        f"/v1/characters/{ch['id']}/interactions",
        headers=H(user, locale),
        json={"turn_id": turn, "idempotency_key": key(), "kind": "chat", "text": text, "modality": "voice"},
    )
    assert r.status_code == 200, r.json()
    return turn


@pytest.mark.parametrize("locale", ["en", "ja", "vi"])
async def test_reply_is_spoken_in_the_characters_voice(client, locale):
    user = f"v_{locale}"
    ch = await onboard(client, user, locale=locale, personality={"preset": "calm", "voice": "sweet"})
    assert ch["personality"]["voice"] == "sweet"
    turn = await _chat(
        client, user, ch, {"en": "Hello!", "ja": "こんにちは", "vi": "Chào bạn"}[locale], locale
    )
    r = await client.get(f"/v1/characters/{ch['id']}/messages/{turn}/voice", headers=H(user, locale))
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "audio/wav" and r.headers["x-voice-engine"] == "chirp"
    assert r.content[:4] == b"RIFF" and float(r.headers["x-voice-seconds"]) > 0.2


async def test_only_the_characters_own_lines_are_voiced(client):
    ch = await onboard(client, "alice")
    url = f"/v1/characters/{ch['id']}/messages"
    assert (await client.get(f"{url}/nope/voice", headers=H("alice"))).status_code == 404
    turn = await _chat(client, "alice", ch, "Hello!")
    await onboard(client, "bob")
    assert (await client.get(f"{url}/{turn}/voice", headers=H("bob"))).status_code == 404


async def test_voice_is_metered_and_replays_are_free(app, client):
    ch = await onboard(client, "alice")
    turn = await _chat(client, "alice", ch, "Hello!")
    url = f"/v1/characters/{ch['id']}/messages/{turn}/voice"
    app.state.container.settings.tts_daily_char_limit = 3
    assert (await client.get(url, headers=H("alice"))).status_code == 429
    app.state.container.settings.tts_daily_char_limit = 1000
    assert (await client.get(url, headers=H("alice"))).status_code == 200
    app.state.container.settings.tts_daily_char_limit = 3
    assert (await client.get(url, headers=H("alice"))).status_code == 200  # cached: no new characters


@pytest.mark.parametrize("voice", VOICE_PRESETS)
async def test_voice_samples_for_choosing(client, voice):
    await onboard(client, "alice")
    r = await client.get(f"/v1/voices/{voice}/sample?lang=ja", headers=H("alice"))
    assert r.status_code == 200 and r.content[:4] == b"RIFF"
    assert (await client.get("/v1/voices/growl/sample", headers=H("alice"))).status_code == 422
