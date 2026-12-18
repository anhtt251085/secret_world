# v2.0 — The character's voice

Characters speak their replies in their own small, cute voice instead of the device's text-to-speech voice.
The voice is the same on every phone and browser, in English, Japanese and Vietnamese, and follows the
reply's tone (calm replies are slower, lively ones quicker and a little brighter).

## How it sounds

Each character has one of three voices. The user picks one at onboarding (with a ▶ sample), or it follows the
personality: cheerful and playful → **bright**, curious → **sweet**, calm → **soft**.
`personality.voice` stores the pick; it is unset when the voice follows the personality.

| Voice | English | Japanese | Vietnamese |
| --- | --- | --- | --- |
| sweet | Kokoro `af_heart`, +5.5 semitones | Kokoro `jf_alpha`, +1.5 | Piper vais1000, +3 |
| bright | Kokoro `af_bella`, +6 | Kokoro `jf_tebukuro`, +0.5 | Piper vais1000, +4 |
| soft | Kokoro `af_sky`, +5.5 | Kokoro `jf_nezumi`, +2.5 | Piper vais1000, +2 |

The "cute" pass (`adapters/tts/neural.py: cute`) raises pitch and formants together by resampling, which
gives a smaller-sounding speaker, like a chibi character. WSOLA then stretches the clip back to its original
length, so the speaking rate is unchanged. Reply energy adds 0 / +0.5 / +1.5 semitones (low / mid / high), and
the tone's voice rate sets the speed.

These presets are a first tuning by measurement (pitch of about 260–350 Hz after the shift). They have **not**
been judged by ear yet; they need a listening pass with native speakers of each language.

## Engines (`tts` port)

| Adapter | What it is | When |
| --- | --- | --- |
| `neural` | Kokoro-82M (ONNX, int8) for EN/JA + Piper `vi_VN-vais1000-medium` (ONNX) for VI, then the cute pass. Runs on the API server's CPU: about 1–2 s per line for EN/JA, 0.1–0.2 s for VI | Models installed (`make voice-models`) |
| `chirp` | A procedural "animal-crossing-style" babble, one soft note per syllable, pure Python, no models | Tests, and a fallback |
| `auto` (default) | `neural` if its models and packages are present, else `chirp`; a failing line also falls back to `chirp` | Everywhere |

Choose with `TLA_ADAPTERS__TTS=neural|chirp|auto`. The models folder can be changed with `models_dir` in
`adapter_options.tts_auto` (or `tts_neural`). A new engine (a cloud TTS, a custom-trained character voice) is a new
adapter for the `tts` port; nothing else changes.

Text front-ends:
- **English**: Kokoro's own phonemizer (espeak-ng).
- **Japanese**: misaki with pyopenjtalk, which reads kanji correctly; espeak-ng's Japanese does not. The Open JTalk
  dictionary is pinned in `var/models/voice` and never downloaded at runtime.
- **Vietnamese**: espeak-ng is called directly (through the library kokoro-onnx already ships) and Piper's
  phoneme-id rules are reproduced exactly, tones included. A test checked that the ids are identical to the
  Piper package's output.

`make voice-models` installs the `voice` dependency group and downloads the models into `var/models/voice`
(gitignored), each checked against a pinned SHA-256. `python3 scripts/fetch_voice_models.py --check` lists
what is missing.

## API

- `GET /v1/characters/{id}/messages/{turn_id}/voice` → `audio/wav`: the character's reply for that turn, in its voice.
  - Only stored **character** lines can be voiced, so this is not a general TTS service.
  - Each new clip counts its characters against `tts_daily_char_limit` (default 20,000 per account per day).
    Over the limit the API returns `429 voice_daily_limit`.
  - Recent clips are kept in a small in-process cache, so a replay costs nothing.
  - Clips are never written to storage, so there is nothing personal left to delete.
- `GET /v1/voices/{sweet|bright|soft}/sample?lang=` → `audio/wav`: a fixed greeting, for choosing a voice. Unmetered and cached.
- The response headers `x-voice-engine` and `x-voice-seconds` report which engine was used and the clip length.

## Web

- `ui/voice.ts`:
  - `sayReply` fetches the clip and plays it through one shared `AudioContext`.
  - The context is unlocked on the send / talk / toggle click, because browsers only start audio from a user action.
  - A new reply cuts off the previous one.
  - If the clip can't be had (offline, voice unavailable, daily limit), the device's speech synthesis says the
    line instead, with the tone's prosody as before.
- The mouth moves for the clip's real length (`RoomScene` `talk` prop; `data-talk="character:2.15"` in tests).
  The speech bubble stays up until the line has been said.
- Onboarding has a voice picker with a ▶ sample.

## Licenses and credits

| Piece | License | Notes |
| --- | --- | --- |
| Kokoro-82M weights | Apache-2.0 | |
| kokoro-onnx | MIT | |
| misaki | Apache-2.0 | |
| pyopenjtalk | MIT | |
| Open JTalk dictionary | BSD | |
| Piper vi_VN vais1000 voice | Trained on VAIS-1000 (CC BY 4.0), fine-tuned from Hi-Fi TTS reader 92 (CC BY 4.0) | **Attribution required**. Shown in the app's credits (`VOICE_CREDITS`) |
| espeak-ng (via espeakng-loader) | **GPL-3.0** | Runs only on the server, never shipped to clients. **Needs legal review** before production; a non-GPL phonemizer for EN/VI may replace it |

The `piper-tts` Python package is GPL-3.0 and is deliberately not used; the Piper ONNX model is run directly
with onnxruntime.

## Not yet

- A listening pass on the presets with native speakers. Real per-character voices (a fine-tuned or designed
  voice) could later replace the pitch-shifted presets.
- Streaming playback (start speaking before the whole line is synthesised).
- A GPU or hosted TTS for scale. CPU synthesis is fine for development and small traffic.
- Lip shapes from the audio (visemes). Today the mouth flaps for the clip's length.
