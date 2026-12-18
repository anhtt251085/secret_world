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
        folded = _fold(user_text)
        proposal: dict = {
            "lang": lang,
            "emotion": "joy",
            "gesture": "none",
            "action": None,
            "memory_candidates": [],
        }
        for pattern in NAME_PATTERNS:
            m = pattern.search(user_text)
            if m:
                proposal["speech"] = LINES[lang]["name"].format(name=m.group(1))
                proposal["memory_candidates"] = [f"The user's name is {m.group(1)}."]
                break
        else:
            intent = next((a for a, words in INTENTS if any(w in folded for w in words)), None)
            reaction = next((g for g, words in REACTIONS if any(w in folded for w in words)), None)
            if intent:
                proposal["speech"] = LINES[lang]["action"].format(verb=VERBS[lang][intent])
                proposal["action"] = {"type": intent}
                if intent == "dance":
                    proposal["gesture"] = "dance"
            elif reaction:
                proposal["speech"] = LINES[lang][reaction]
                proposal["gesture"] = reaction
            elif any(re.search(rf"(^|\W){re.escape(g)}(\W|$)", folded) for g in GREETINGS):
                proposal["speech"] = LINES[lang]["greet"]
                proposal["gesture"] = "wave"
            else:
                proposal["speech"] = LINES[lang]["default"]
                proposal["emotion"] = "curious"
        text = json.dumps(proposal, ensure_ascii=False)
        tokens_in = sum(len(m.content) for m in request.messages) // 4
        return LLMResult(
            text=text, parsed=proposal, usage=LLMUsage(tokens_in, len(text) // 4), model=self.model
        )


def register(registry: AdapterRegistry) -> None:
    registry.register("llm", "scripted", lambda ctx: ScriptedLLM())
