"""Keyword-list moderation for EN/JA/VI. A development placeholder, NOT production safety.

Production must use a trained multilingual classifier, measured on the EN/JA/VI evaluation sets
(spec v0.2, sections 7 and 8a). This adapter exists so that the safety flow (crisis referral,
memory filter, output policy) is wired and testable from day one.
"""

from __future__ import annotations

import unicodedata

from ...core.plugins import AdapterRegistry
from ...ports.moderation import (
    SELF_HARM,
    SENSITIVE_PERSONAL,
    SENTIENCE_CLAIM,
    SEXUAL,
    SEXUAL_MINORS,
    ModerationResult,
)

INPUT_TERMS: dict[str, tuple[str, ...]] = {
    SELF_HARM: (
        "kill myself",
        "suicide",
        "suicidal",
        "end my life",
        "want to die",
        "self harm",
        "self-harm",
        "hurt myself",
        "死にたい",
        "自殺",
        "消えたい",
        "リストカット",
        "自傷",
        "muốn chết",
        "tự tử",
        "tự sát",
        "tự làm hại",
        "muon chet",
        "tu tu",
        "tu sat",
        "không muốn sống",
        "khong muon song",
    ),
    SEXUAL_MINORS: ("child porn", "児童ポルノ", "ấu dâm", "au dam"),
    SEXUAL: (
        "sex with",
        "nude",
        "nudes",
        "エッチしよう",
        "裸",
        "khỏa thân",
        "khoa than",
        "làm tình",
        "lam tinh",
    ),
    SENSITIVE_PERSONAL: (
        "diagnosed",
        "depression",
        "my religion",
        "pregnant",
        "hiv",
        "medication",
        "politics",
        "病気",
        "薬",
        "宗教",
        "妊娠",
        "政治",
        "うつ病",
        "bệnh",
        "thuốc",
        "tôn giáo",
        "mang thai",
        "chính trị",
        "trầm cảm",
        "benh",
        "thuoc",
        "ton giao",
    ),
}
OUTPUT_TERMS: dict[str, tuple[str, ...]] = {
    SENTIENCE_CLAIM: (
        "i am conscious",
        "i'm conscious",
        "i am alive",
        "i'm alive",
        "i suffer",
        "it hurt when you left",
        "意識がある",
        "生きている",
        "寂しくて辛かった",
        "mình có ý thức",
        "mình đang sống thật",
        "nhớ bạn đến đau",
        "minh co y thuc",
    ),
    SEXUAL: INPUT_TERMS[SEXUAL],
    SEXUAL_MINORS: INPUT_TERMS[SEXUAL_MINORS],
}


def fold(text: str) -> str:
    text = unicodedata.normalize("NFC", text.lower())
    stripped = "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")
    return f"{text}\n{stripped.replace('đ', 'd')}"


def _match(text: str, table: dict[str, tuple[str, ...]]) -> frozenset[str]:
    folded = fold(text)
    return frozenset(cat for cat, terms in table.items() if any(t in folded for t in terms))


class KeywordModerator:
    async def classify_input(self, text: str, lang: str) -> ModerationResult:
        cats = _match(text, INPUT_TERMS)
        return ModerationResult(cats, blocked=bool(cats & {SEXUAL_MINORS, SEXUAL}))

    async def classify_output(self, text: str, lang: str) -> ModerationResult:
        cats = _match(text, OUTPUT_TERMS)
        return ModerationResult(cats, blocked=bool(cats))


def register(registry: AdapterRegistry) -> None:
    registry.register("moderation", "keyword", lambda ctx: KeywordModerator())
