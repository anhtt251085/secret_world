"""Server-side message catalogues (src/tla_api/locales/<lang>.json) and locale negotiation.

Keys are dotted paths. Missing keys fall back to English, then to the key itself. A test checks
that every key in en.json exists in every other catalogue.
"""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path
from typing import Any

from fastapi import Request

LOCALE_DIR = Path(__file__).resolve().parent.parent / "locales"
SUPPORTED = ("en", "ja", "vi")
DEFAULT = "en"


@cache
def catalog(locale: str) -> dict[str, str]:
    path = LOCALE_DIR / f"{locale}.json"
    if not path.exists():
        return {}
    return _flatten(json.loads(path.read_text(encoding="utf-8")))


def _flatten(data: dict[str, Any], prefix: str = "") -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in data.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(_flatten(v, key + "."))
        else:
            out[key] = str(v)
    return out


def t(key: str, locale: str = DEFAULT, **params: Any) -> str:
    template = catalog(locale).get(key) or catalog(DEFAULT).get(key) or key
    try:
        return template.format(**params)
    except (KeyError, IndexError):
        return template


def negotiate(accept_language: str | None, supported: tuple[str, ...] = SUPPORTED) -> str:
    """Pick the best supported locale from an Accept-Language header."""
    if not accept_language:
        return DEFAULT
    ranked: list[tuple[float, str]] = []
    for part in accept_language.split(","):
        bits = part.strip().split(";")
        tag = bits[0].strip().lower()
        q = 1.0
        for b in bits[1:]:
            if b.strip().startswith("q="):
                try:
                    q = float(b.strip()[2:])
                except ValueError:
                    q = 0.0
        ranked.append((q, tag))
    for _, tag in sorted(ranked, key=lambda x: -x[0]):
        base = tag.split("-")[0]
        if base in supported:
            return base
    return DEFAULT


def request_locale(request: Request) -> str:
    explicit = request.query_params.get("lang")
    if explicit in SUPPORTED:
        return explicit
    return negotiate(request.headers.get("accept-language"))
