# v2.0 — Conversation tone

Users chat with the character by typing or by talking. Every reply's tone adapts to three things, while the
character stays itself (its personality preset, address forms and every safety rule still apply):

| Input | Read from | Effect |
| --- | --- | --- |
| **The user's style** | The words of the current message (weighted most) and up to four earlier ones: polite or casual markers in EN/JA/VI, exclamation marks, stretched words, laughter, emoji, message length | Register (neutral / casual / polite), energy (low / mid / high), emoji on or off, reply length |
| **How this message feels** | Simple word lists for "down" (tired, sad, つらい, buồn…) and "excited" (yay, やった, tuyệt…) | Down: comfort first: low energy, calm emotion, a nod, no emoji or loud gestures, whatever the scene. Excited: share the joy |
| **The scene** | The room's or world's environment SKU → a vibe (cozy, dreamy, sweet, festive, wintry, seaside, garden, magic, neon) | Nudges energy (sweet and neon livelier, dreamy calmer), a flavour line, a preferred gesture palette |
| **Typing or talking** | `modality: "voice"` on the interaction (speech-to-text on the device) | Short, speakable replies: no emoji or symbols, no scenery aside |

Style is read from how the user writes, never inferred as a personality judgement about them, and it is not
stored as a profile: each turn reads it afresh from the recent messages.

## Where it is applied

- **Server** (`services/api/src/tla_api/modules/dialogue/tone.py`):
  - `read_user_style` + `vibe_for` + `compose` build a `Tone` for the turn.
  - `tone_instructions` adds a tone section to the system prompt in the reply language.
  - `shape` applies light, model-independent touches: emoji are stripped when off, and loud gestures are calmed for a user who sounds down. A lively turn with no gesture gets one from the scene's palette.
  - The tone goes to the model adapter as request metadata; the offline scripted model picks casual or polite lines, comfort lines, energy and flavour from it.
  - The reply carries `tone` (with voice `rate` and `pitch`), and so does the stored message.
- **Web**:
  - **Talking**: a 🎤 button (Web Speech API, hidden where unsupported) sends the transcript with `modality: "voice"`.
  - **Spoken replies**: replies to spoken turns are read aloud (or every reply, with the "Voice replies" toggle) in the character's own cute voice (see `docs/v2_voice.md`). The device's speech synthesis in the dialogue language is the fallback. Rate and pitch follow the tone: calm is slower and lower, lively is quicker and brighter. Emoji are never read.
  - **Motion**: the chibi plays gestures and idle poses quicker for a lively tone and slower for a calm one. In a calm conversation it only strikes the quieter idle poses.
  - **Speech bubble**: soft lilac when calm; it bounces in when lively.

## Not yet

- Reading tone from the voice itself (pitch, pace, volume) rather than the transcript.
- A character voice of our own (a TTS model) instead of the device's voices.
- Native-speaker review of the JA/VI marker lists and lines, like the rest of the dialogue templates.
