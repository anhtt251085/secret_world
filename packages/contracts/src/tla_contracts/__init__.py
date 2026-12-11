"""Shared wire contracts for the TLA Living World."""

from .actions import ActionProposal, ActionType, Emotion, Gesture, ProposedAction
from .assets import (
    PLACEABLE_SLOTS,
    WEARABLE_SLOTS,
    AvatarManifest,
    FamilyId,
    ItemManifest,
    Layer,
    LocalizedText,
    Slot,
    Socket,
)
from .common import CONTRACT_VERSION, SUPPORTED_LOCALES, Locale
from .events import EventType, ServerEvent
from .scene import (
    Anchor,
    AnchorKind,
    AssetKind,
    AssetLicense,
    AssetManifest,
    AssetState,
    Box,
    EnvironmentDNA,
    EnvironmentMode,
    Rights,
    RoomTemplate,
    ScenePlacement,
)

__all__ = [
    "ScenePlacement",
    "RoomTemplate",
    "Rights",
    "EnvironmentMode",
    "EnvironmentDNA",
    "Box",
    "AssetState",
    "AssetManifest",
    "AssetLicense",
    "AssetKind",
    "AnchorKind",
    "Anchor",
    "CONTRACT_VERSION",
    "PLACEABLE_SLOTS",
    "SUPPORTED_LOCALES",
    "WEARABLE_SLOTS",
    "ActionProposal",
    "ActionType",
    "AvatarManifest",
    "Emotion",
    "EventType",
    "FamilyId",
    "Gesture",
    "ItemManifest",
    "Layer",
    "Locale",
    "LocalizedText",
    "ProposedAction",
    "ServerEvent",
    "Slot",
    "Socket",
]
