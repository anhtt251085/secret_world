from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator
from tla_behavior.model import TRAIT_KEYS
from tla_contracts import CharacterDNA, FamilyId, Locale, StyleHints

HEX = r"^#[0-9a-fA-F]{6}$"


class Appearance(BaseModel):
    presets: dict[str, str] = Field(
        default_factory=lambda: {"hair": "bob", "eyes": "round", "skin": "medium"}
    )
    colors: dict[str, str] = Field(default_factory=dict)
    morphs: dict[str, float] = Field(default_factory=dict)
    # Look generated from the owner's photo by the Character Factory (GET /v1/factory/jobs/{id}).
    factory_job_id: uuid.UUID | None = None
    # Assembled look (spec v0.4 §19): approved parts, morphs and palette. Checked by the server on save.
    dna: CharacterDNA | None = None

    @field_validator("colors")
    @classmethod
    def _hex(cls, v: dict[str, str]) -> dict[str, str]:
        import re

        for k, c in v.items():
            if not re.match(HEX, c):
                raise ValueError(f"color {k} must be #RRGGBB")
        return v

    @field_validator("morphs")
    @classmethod
    def _bounded(cls, v: dict[str, float]) -> dict[str, float]:
        if any(not -1.0 <= x <= 1.0 for x in v.values()):
            raise ValueError("morph weights must be within [-1, 1]")
        return v


VoicePreset = Literal["sweet", "bright", "soft"]
# The voice a personality sounds like when the user has not picked one.
PRESET_VOICE: dict[str, VoicePreset] = {
    "cheerful": "bright",
    "playful": "bright",
    "curious": "sweet",
    "calm": "soft",
}


class Personality(BaseModel):
    preset: Literal["cheerful", "calm", "curious", "playful"] = "cheerful"
    traits: dict[str, float] = Field(default_factory=dict)
    voice: VoicePreset | None = Field(
        default=None, description="The character's speaking voice; unset means the personality's default"
    )

    @field_validator("traits")
    @classmethod
    def _traits(cls, v: dict[str, float]) -> dict[str, float]:
        for k, x in v.items():
            if k not in TRAIT_KEYS or not 0.0 <= x <= 1.0:
                raise ValueError(f"trait {k} must be one of {TRAIT_KEYS} within [0, 1]")
        return v


class EnAddress(BaseModel):
    user_name: str | None = Field(default=None, max_length=32)
    user_pronouns: str | None = Field(default=None, max_length=16)


class JaAddress(BaseModel):
    first_person: Literal["私", "わたし", "僕", "ぼく", "あたし", "俺", "うち"] = "わたし"
    user_suffix: Literal["さん", "ちゃん", "くん", "様", ""] = "さん"
    politeness: Literal["polite", "casual"] = "casual"


VI_SELF = ("mình", "tớ", "tôi", "em", "anh", "chị")
VI_USER = ("bạn", "cậu", "anh", "chị", "em")
VI_PAIRS = {
    "mình": {"bạn", "cậu"},
    "tớ": {"cậu", "bạn"},
    "tôi": {"bạn"},
    "em": {"anh", "chị"},
    "anh": {"em"},
    "chị": {"em"},
}


class ViAddress(BaseModel):
    """Kinship pronoun pair. It must be coherent (e.g. em <-> anh/chị, mình <-> bạn)."""

    self_pronoun: Literal["mình", "tớ", "tôi", "em", "anh", "chị"] = "mình"
    user_pronoun: Literal["bạn", "cậu", "anh", "chị", "em"] = "bạn"

    @model_validator(mode="after")
    def _coherent(self) -> ViAddress:
        if self.user_pronoun not in VI_PAIRS[self.self_pronoun]:
            raise ValueError(f"'{self.self_pronoun}' does not pair with '{self.user_pronoun}'")
        return self


class AddressForms(BaseModel):
    en: EnAddress = Field(default_factory=EnAddress)
    ja: JaAddress = Field(default_factory=JaAddress)
    vi: ViAddress = Field(default_factory=ViAddress)


class CharacterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=24)
    family_id: FamilyId = FamilyId.chibi_human_v1
    appearance: Appearance = Field(default_factory=Appearance)
    personality: Personality = Field(default_factory=Personality)
    dialogue_locale: Locale = Locale.en
    address_forms: AddressForms = Field(default_factory=AddressForms)
    avatar_asset_version: str | None = Field(default=None, max_length=64)


class CharacterPatch(BaseModel):
    version: int
    name: str | None = Field(default=None, min_length=1, max_length=24)
    appearance: Appearance | None = None
    personality: Personality | None = None
    dialogue_locale: Locale | None = None
    address_forms: AddressForms | None = None


class CharacterOut(BaseModel):
    id: str
    name: str
    family_id: str
    asset_version: str | None
    appearance: Appearance
    personality: Personality
    dialogue_locale: str
    address_forms: AddressForms
    version: int
    created_at: str


class AssembleIn(BaseModel):
    family_id: FamilyId = FamilyId.chibi_biped_v1
    hints: StyleHints = Field(default_factory=StyleHints)
    count: int = Field(3, ge=1, le=6)


class AssembleOut(BaseModel):
    looks: list[CharacterDNA]


def voice_of(personality: dict | None) -> VoicePreset:
    """The voice preset a character speaks with: the user's pick, else the personality's default."""
    p = personality or {}
    return p.get("voice") or PRESET_VOICE.get(p.get("preset", "cheerful"), "sweet")
