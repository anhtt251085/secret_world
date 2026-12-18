"""What an LLM may propose. Every field is untrusted; the server validates and executes."""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

from .common import Locale


class ActionType(StrEnum):
    """Must stay in sync with tla_behavior.DEFAULT_CATALOG (enforced by a test)."""

    idle = "idle"
    walk = "walk"
    think = "think"
    sit = "sit"
    sleep = "sleep"
    read = "read"
    play = "play"
    dance = "dance"
    wave = "wave"
    laugh = "laugh"
    surprise = "surprise"
    talk = "talk"


class Emotion(StrEnum):
    neutral = "neutral"
    joy = "joy"
    sadness = "sadness"
    surprise = "surprise"
    curious = "curious"
    calm = "calm"


class Gesture(StrEnum):
    none = "none"
    wave = "wave"
    nod = "nod"
    shake_head = "shake_head"
    laugh = "laugh"
    think = "think"
    dance = "dance"
    cheer = "cheer"
    bow = "bow"
    twirl = "twirl"
    shy = "shy"
    clap = "clap"


class ProposedAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: ActionType
    target_id: str | None = Field(default=None, max_length=64)


class ActionProposal(BaseModel):
    """The structured output requested from the dialogue LLM."""

    model_config = ConfigDict(extra="forbid")
    speech: str = Field(max_length=600)
    lang: Locale
    emotion: Emotion = Emotion.neutral
    gesture: Gesture = Gesture.none
    action: ProposedAction | None = None
    memory_candidates: list[str] = Field(default_factory=list, max_length=3)
