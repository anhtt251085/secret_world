"""Deterministic offline "LLM" for development and tests (no network, no keys).

It recognises a few intents in English, Japanese and Vietnamese and answers with a valid
ActionProposal, so the whole dialogue -> validation -> simulation path runs end to end.
"""

from __future__ import annotations

import json
import re
import unicodedata

from ...core.plugins import AdapterRegistry
from ...ports.llm import LLMRequest, LLMResult, LLMUsage

INTENTS: list[tuple[str, tuple[str, ...]]] = [
    ("read", ("read", "book", "読", "本", "đọc", "sách", "doc sach")),
    ("dance", ("dance", "踊", "ダンス", "nhảy", "múa", "nhay")),
    ("sleep", ("sleep", "nap", "寝", "眠", "ngủ", "ngu di")),
    ("sit", ("sit", "座", "ngồi", "ngoi")),
    ("play", ("play", "ball", "遊", "ボール", "chơi", "bóng", "choi")),
]
# Little reactions: words that make the character play a gesture with a matching line.
REACTIONS: list[tuple[str, tuple[str, ...]]] = [
    ("bow", ("thank", "ありがとう", "cảm ơn", "cam on")),
    ("shy", ("cute", "kawaii", "かわいい", "可愛い", "dễ thương", "de thuong")),
    ("cheer", ("yay", "congrat", "やった", "すごい", "tuyệt", "tuyet", "hoan hô", "hoan ho")),
    ("twirl", ("spin", "twirl", "turn around", "回って", "くるっと", "xoay")),
]
GREETINGS = ("hello", "hi", "hey", "こんにちは", "おはよう", "こんばんは", "xin chào", "chào", "chao")
NAME_PATTERNS = (
    re.compile(r"my name is\s+([^\s.,!?]{1,32})", re.I),
    re.compile(r"(?:私|わたし|僕|ぼく)の名前は\s*([^\s。、！？]{1,16})"),
    re.compile(r"tên (?:mình|tôi|tớ|em|anh|chị) là\s+([^\s.,!?]{1,32})", re.I),
)

VERBS = {
    "en": {"read": "read a book", "dance": "dance", "sleep": "take a nap", "sit": "sit down", "play": "play"},
    "ja": {"read": "本を読む", "dance": "踊る", "sleep": "ちょっと寝る", "sit": "座る", "play": "遊ぶ"},
    "vi": {"read": "đọc sách", "dance": "nhảy", "sleep": "ngủ một chút", "sit": "ngồi xuống", "play": "chơi"},
}
LINES = {
    "en": {
        "action": "Okay! I'll {verb} now.",
        "greet": "Hi! It's nice to see you.",
        "default": "I'm listening. Tell me more?",
        "name": "Nice to meet you, {name}!",
        "bow": "You're welcome! Thank you too.",
        "shy": "Ehehe... thank you!",
        "cheer": "Yay! That's great!",
        "twirl": "Like this? Ta-da!",
    },
    "ja": {
        "action": "うん、{verb}ね！",
        "greet": "こんにちは！会えてうれしいな。",
        "default": "うんうん、もっと聞かせて？",
        "name": "よろしくね、{name}！",
        "bow": "どういたしまして！こちらこそありがとう。",
        "shy": "えへへ…ありがとう！",
        "cheer": "やったー！すごいね！",
        "twirl": "こうかな？じゃーん！",
    },
    "vi": {
        "action": "Được nè, mình {verb} nha!",
        "greet": "Chào bạn! Gặp bạn vui quá.",
        "default": "Mình đang nghe nè, kể thêm đi?",
        "name": "Rất vui được làm quen, {name}!",
        "bow": "Không có gì nè! Cảm ơn bạn nha.",
        "shy": "Hihi... cảm ơn bạn!",
        "cheer": "Yeah! Tuyệt quá!",
        "twirl": "Như vầy hả? Ta-da!",
    },
}


# Tone variants (see modules/dialogue/tone.py). "neutral" lines are LINES above; these replace some of them.
STYLED = {
    "en": {
        "casual": {
            "greet": "Heyyy! So good to see ya!",
            "default": "Ooh, tell me more!",
            "action": "Ooh okay, I'll {verb}!",
            "bow": "Aww, anytime!",
            "shy": "Hehe, stop it... thank you!",
        },
        "polite": {
            "greet": "Hello! It's lovely to see you.",
            "default": "I'm listening. Please tell me more.",
            "action": "Of course. I'll {verb} now.",
            "bow": "You're very welcome. Thank you as well.",
            "shy": "Oh, thank you very much...",
        },
    },
    "ja": {
        "casual": {
            "greet": "こんにちは〜！やっほー、会えてうれしい！",
            "default": "えー、なになに？もっと聞かせて！",
            "action": "おっけー、{verb}ね！",
            "bow": "いえいえ〜！こっちこそありがと！",
            "shy": "えへへ、てれるなぁ…ありがと！",
        },
        "polite": {
            "greet": "こんにちは！お会いできてうれしいです。",
            "default": "はい、聞いています。もっと教えてください。",
            "action": "はい、{verb}ことにしますね。",
            "bow": "どういたしまして。こちらこそありがとうございます。",
            "shy": "まあ…ありがとうございます。",
        },
    },
    "vi": {
        "casual": {
            "greet": "Hí lô! Gặp bạn vui ghê á!",
            "default": "Ủa gì nữa, kể tiếp đi nè!",
            "action": "Oke luôn, mình {verb} nha!",
            "bow": "Hông có chi nè!",
            "shy": "Hihi, ngại ghê... cảm ơn nha!",
        },
        "polite": {
            "greet": "Dạ, chào bạn ạ! Rất vui được gặp bạn.",
            "default": "Dạ, mình đang lắng nghe. Bạn kể thêm nhé.",
            "action": "Dạ vâng, mình sẽ {verb} ạ.",
            "bow": "Dạ không có gì ạ. Mình cũng cảm ơn bạn.",
            "shy": "Dạ... cảm ơn bạn nhiều ạ.",
        },
    },
}
# When the user sounds down: listen first, gently.
COMFORT = {
    "en": "Oh... that sounds hard. I'm right here. Want to tell me about it?",
    "ja": "そっか…それはつらかったね。ここにいるよ。よかったら話してね。",
    "vi": "Ôi... nghe vất vả quá. Mình ở đây nè. Bạn muốn kể cho mình nghe không?",
}
INTERJECTION = {"en": "Ooh! ", "ja": "わぁ！", "vi": "Ui! "}


def _line(lang: str, key: str, tone: dict[str, str]) -> str:
    return STYLED[lang].get(tone.get("tone.register", "neutral"), {}).get(key) or LINES[lang][key]


def _styled(speech: str, key: str, lang: str, tone: dict[str, str]) -> str:
    """Energy, the scene's flavour line and emoji (from the tone metadata) on top of the chosen line."""
    energy = tone.get("tone.energy", "mid")
    if energy == "low":
        speech = speech.replace("！", "。").replace("!", ".")
    elif energy == "high" and key in ("greet", "default", "action"):
        speech = INTERJECTION[lang] + speech
    flavour = tone.get("tone.flavour")
    if key in ("greet", "default") and energy != "low" and flavour and tone.get("tone.modality") != "voice":
        speech += ("" if lang == "ja" else " ") + flavour
    if tone.get("tone.emoji") == "true" and tone.get("tone.emoji_char"):
        speech += " " + tone["tone.emoji_char"]
    return speech


def _fold(text: str) -> str:
    """Lower-case and strip Vietnamese diacritics so 'doc sach' matches 'đọc sách'."""
    text = unicodedata.normalize("NFC", text.lower())
    stripped = "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")
    return text + " " + stripped.replace("đ", "d")


class ScriptedLLM:
    model = "scripted-v1"

    async def generate(self, request: LLMRequest) -> LLMResult:
        user_text = next((m.content for m in reversed(request.messages) if m.role == "user"), "")
        user_text = user_text.replace("<user_message>", "").replace("</user_message>", "")
        lang = request.locale if request.locale in LINES else "en"
        tone = request.metadata
        folded = _fold(user_text)
        proposal: dict = {
            "lang": lang,
            "emotion": "joy",
            "gesture": "none",
            "action": None,
            "memory_candidates": [],
        }
        key = "default"
        for pattern in NAME_PATTERNS:
            m = pattern.search(user_text)
            if m:
                key = "name"
                proposal["speech"] = LINES[lang]["name"].format(name=m.group(1))
                proposal["memory_candidates"] = [f"The user's name is {m.group(1)}."]
                break
        else:
            intent = next((a for a, words in INTENTS if any(w in folded for w in words)), None)
            reaction = next((g for g, words in REACTIONS if any(w in folded for w in words)), None)
            if intent:
                key = "action"
                proposal["speech"] = _line(lang, "action", tone).format(verb=VERBS[lang][intent])
                proposal["action"] = {"type": intent}
                if intent == "dance":
                    proposal["gesture"] = "dance"
            elif tone.get("tone.feeling") == "down":
                key = "comfort"
                proposal["speech"] = COMFORT[lang]
                proposal["emotion"] = "calm"
                proposal["gesture"] = "nod"
            elif reaction:
                key = reaction
                proposal["speech"] = _line(lang, reaction, tone)
                proposal["gesture"] = reaction
            elif any(re.search(rf"(^|\W){re.escape(g)}(\W|$)", folded) for g in GREETINGS):
                key = "greet"
                proposal["speech"] = _line(lang, "greet", tone)
                proposal["gesture"] = "wave"
            else:
                proposal["speech"] = _line(lang, "default", tone)
                proposal["emotion"] = "curious"
        if key != "comfort":
            proposal["speech"] = _styled(proposal["speech"], key, lang, tone)
        text = json.dumps(proposal, ensure_ascii=False)
        tokens_in = sum(len(m.content) for m in request.messages) // 4
        return LLMResult(
            text=text, parsed=proposal, usage=LLMUsage(tokens_in, len(text) // 4), model=self.model
        )


def register(registry: AdapterRegistry) -> None:
    registry.register("llm", "scripted", lambda ctx: ScriptedLLM())
