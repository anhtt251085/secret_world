from __future__ import annotations

from enum import StrEnum

CONTRACT_VERSION = "1.0.0"


class Locale(StrEnum):
    en = "en"
    ja = "ja"
    vi = "vi"


SUPPORTED_LOCALES: tuple[str, ...] = tuple(loc.value for loc in Locale)
