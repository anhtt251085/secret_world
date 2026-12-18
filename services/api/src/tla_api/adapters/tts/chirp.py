"""A procedural cute voice: little sung syllables that follow the text, no model needed.

Each syllable of the reply (a kana in Japanese, a word in Vietnamese, a vowel group in English) becomes a
short, soft note. The note's pitch comes from the syllable itself (the same word always sounds the same),
its timbre from the syllable's vowel, and the phrase rises for a question and lifts for an exclamation.
It is the always-available voice: for development, tests, and whenever the neural voice is not installed.
"""

from __future__ import annotations

import hashlib
import math
import re

from ...core.plugins import AdapterRegistry
from ...ports.tts import TTSRequest, TTSResult
from .wav import to_wav

SR = 22_050
# Base pitch (Hz) and brightness per voice preset: all small-and-cute, from bright to soft.
PRESET = {"sweet": (520.0, 0.55), "bright": (610.0, 0.7), "soft": (450.0, 0.4)}
# Harmonic weights that colour each vowel (a rough, cute imitation of formants).
VOWEL = {
    "a": (1.0, 0.65, 0.45, 0.2),
    "i": (1.0, 0.25, 0.1, 0.35),
    "u": (1.0, 0.45, 0.12, 0.05),
    "e": (1.0, 0.5, 0.3, 0.3),
    "o": (1.0, 0.6, 0.2, 0.08),
}
KANA_VOWEL = {
    **dict.fromkeys("あかさたなはまやらわがざだばぱゃアカサタナハマヤラワガザダバパャ", "a"),
    **dict.fromkeys("いきしちにひみりぎじぢびぴイキシチニヒミリギジヂビピ", "i"),
    **dict.fromkeys("うくすつぬふむゆるぐずづぶぷゅんウクスツヌフムユルグズヅブプュン", "u"),
    **dict.fromkeys("えけせてねへめれげぜでべぺエケセテネヘメレゲゼデベペ", "e"),
    **dict.fromkeys("おこそとのほもよろをごぞどぼぽょオコソトノホモヨロヲゴゾドボポョ", "o"),
}
SMALL = set("ゃゅょぁぃぅぇぉャュョァィゥェォっッ")
PAUSE = {",": 0.12, "、": 0.12, ".": 0.24, "。": 0.24, "!": 0.22, "！": 0.22, "?": 0.24, "？": 0.24, "…": 0.3}
_LATIN_VOWELS = re.compile(
    r"[aeiouyàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]+", re.I
)
_PLAIN = str.maketrans(
    "àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵy",
    "a" * 17 + "e" * 11 + "i" * 5 + "o" * 17 + "u" * 11 + "i" * 6,
)


def syllables(text: str, lang: str) -> list[tuple[str, str]]:
    """(syllable, vowel) units and pause marks ("", punctuation) in reading order."""
    out: list[tuple[str, str]] = []
    if lang == "ja":
        for ch in text:
            if ch in PAUSE:
                out.append(("", ch))
            elif ch in SMALL or ch == "ー":
                if out and out[-1][0]:
                    out[-1] = (out[-1][0] + ch, out[-1][1])  # lengthen / glide the previous mora
            elif ch in KANA_VOWEL:
                out.append((ch, KANA_VOWEL[ch]))
            elif "\u4e00" <= ch <= "\u9fff":
                # A kanji is usually read with one or two morae: two notes, vowels from its code point.
                out += [(ch, "aiueo"[ord(ch) % 5]), (ch + "'", "aiueo"[(ord(ch) // 5) % 5])]
        return out
    for token in re.findall(r"[\w']+|[,.!?…]", text.lower()):
        if token in PAUSE:
            out.append(("", token))
            continue
        groups = _LATIN_VOWELS.findall(token) or [token]
        if lang == "vi":
            groups = groups[:1]  # a Vietnamese word is one syllable
        for g in groups:
            v = g.translate(_PLAIN)[:1]
            out.append((token if lang == "vi" else token + g, v if v in VOWEL else "a"))
        out.append(("", " "))
    return out


def _seed(s: str) -> float:
    return int(hashlib.blake2s(s.encode(), digest_size=4).hexdigest(), 16) / 0xFFFFFFFF


def render(text: str, lang: str, voice: str = "sweet", speed: float = 1.0, pitch: float = 0.0) -> list[float]:
    base, bright = PRESET.get(voice, PRESET["sweet"])
    base *= 2 ** (pitch / 12)
    units = syllables(text[:600], lang)
    notes = [i for i, (s, _) in enumerate(units) if s]
    ending = next((p for s, p in reversed(units) if not s and p.strip()), ".")
    note_s = (0.085 if lang == "ja" else 0.11) / max(0.5, speed)
    out: list[float] = []
    for i, (syl, mark) in enumerate(units):
        if not syl:
            out += [0.0] * int(SR * (PAUSE.get(mark, 0.03) / max(0.5, speed)))
            continue
        k = notes.index(i)
        # Phrase shape: a gentle arc, a rise at the end of a question, a lift for an exclamation.
        from_end = len(notes) - 1 - k
        semis = (_seed(syl) - 0.5) * 5 + math.sin(math.pi * k / max(1, len(notes) - 1)) * 1.5
        if from_end < 3:
            semis += {"?": 3 - from_end, "？": 3 - from_end, "!": 1.5, "！": 1.5}.get(ending, -from_end * 0.7)
        f0 = base * 2 ** (semis / 12)
        dur = note_s * (1.6 if len(syl) > 1 and lang == "ja" else 1.0)
        n = int(SR * dur)
        weights = VOWEL[mark] if mark in VOWEL else VOWEL["a"]
        attack, release = int(SR * 0.008), int(SR * 0.03)
        noise = _seed(syl + "n")
        for j in range(n):
            t = j / SR
            env = min(1.0, j / attack, (n - j) / release) if release < n else min(1.0, j / attack)
            vib = 1 + 0.012 * math.sin(2 * math.pi * 6 * t)
            ph = 2 * math.pi * f0 * vib * t
            s = sum(w * math.sin((h + 1) * ph) * (bright if h > 1 else 1.0) for h, w in enumerate(weights))
            # A soft consonant "tick" at the start of the syllable.
            if j < attack * 2:
                s += 0.25 * math.sin(j * (7.0 + noise * 9))
            out.append(0.22 * env * s)
        out += [0.0] * int(SR * 0.012)
    return out or [0.0] * int(SR * 0.1)


class ChirpVoice:
    name = "chirp"

    def supports(self, lang: str) -> bool:
        return True

    async def synthesize(self, request: TTSRequest) -> TTSResult:
        samples = render(request.text, request.lang, request.voice, request.speed, request.pitch)
        return TTSResult(to_wav(samples, SR), SR, len(samples) / SR, self.name)


def register(registry: AdapterRegistry) -> None:
    registry.register("tts", "chirp", lambda ctx: ChirpVoice())
