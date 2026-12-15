"""Export JSON Schemas: `python -m tla_contracts.export [--check]`."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from pydantic import BaseModel

from . import (
    ActionProposal,
    AssetManifest,
    AvatarManifest,
    CharacterDNA,
    EnvironmentDNA,
    ItemManifest,
    PartLibrary,
    RoomTemplate,
    ServerEvent,
)

MODELS: dict[str, type[BaseModel]] = {
    "action_proposal": ActionProposal,
    "server_event": ServerEvent,
    "avatar_manifest": AvatarManifest,
    "item_manifest": ItemManifest,
    "asset_manifest": AssetManifest,
    "environment_dna": EnvironmentDNA,
    "room_template": RoomTemplate,
    "character_dna": CharacterDNA,
    "part_library": PartLibrary,
}
SCHEMA_DIR = Path(__file__).resolve().parents[2] / "schema"


def render() -> dict[str, str]:
    return {
        f"{name}.schema.json": json.dumps(model.model_json_schema(), indent=2, ensure_ascii=False) + "\n"
        for name, model in MODELS.items()
    }


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    check = "--check" in argv
    stale = []
    for filename, content in render().items():
        path = SCHEMA_DIR / filename
        if check:
            if not path.exists() or path.read_text(encoding="utf-8") != content:
                stale.append(filename)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
    if stale:
        print("Stale schemas (run `python -m tla_contracts.export`):", ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
