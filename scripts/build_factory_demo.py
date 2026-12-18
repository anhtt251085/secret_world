"""Data for the static Character Factory demo (apps/web/factory.html), recorded from the real API.

Runs the API in-process (SQLite in a temp folder, offline adapters), then saves:
- looks.json: for every species x style word, batches of three assembled looks (the first batch with no
  seed, the rest with fixed seeds, so "Shuffle" walks through them), as POST /v1/characters/assemble returns.
- catalog.<lang>.json: the clothes catalogue in each language, as GET /v1/catalog returns it.

Usage: uv run python scripts/build_factory_demo.py [OUT_DIR]   (default var/factory-demo/public/demo)
"""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
from pathlib import Path

import httpx
from tla_api.core.config import AdapterSelection, Settings
from tla_api.main import create_app, default_registry

ROOT = Path(__file__).resolve().parent.parent
SPECIES = ("cat", "dog", "bunny", "bear")
STYLES = ("cute", "sleepy", "sporty", "elegant", "cheeky", "fluffy")  # LookPicker STYLE_WORDS
SEEDS = (None, *(7919 * k + 13 for k in range(1, 12)))  # 12 batches per species and style


async def record() -> dict[str, object]:
    """File name -> JSON content."""
    files: dict[str, object] = {}
    with tempfile.TemporaryDirectory() as tmp:
        settings = Settings(
            env="test",
            database_url=f"sqlite+aiosqlite:///{tmp}/demo.db",
            adapter_options={"storage_local": {"root": f"{tmp}/storage"}},
            adapters=AdapterSelection(tts="chirp"),
        )
        app = create_app(settings, registry=default_registry(load_plugins=False))
        async with app.router.lifespan_context(app):
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://demo") as client:
                h = {"x-dev-user": "factory-demo"}
                r = await client.put(
                    "/v1/account/settings", headers=h, json={"country": "US", "age_confirmed": True}
                )
                r.raise_for_status()
                for lang in ("en", "ja", "vi"):
                    r = await client.get("/v1/catalog", headers={**h, "accept-language": lang})
                    r.raise_for_status()
                    files[f"catalog.{lang}.json"] = r.json()
                looks: dict[str, list[list[dict]]] = {}
                for species in SPECIES:
                    for style in STYLES:
                        batches = []
                        for seed in SEEDS:
                            hints = {"species": species, "tags": [style], **({"seed": seed} if seed else {})}
                            body = {"family_id": "chibi_biped_v1", "hints": hints, "count": 3}
                            r = await client.post("/v1/characters/assemble", headers=h, json=body)
                            r.raise_for_status()
                            batches.append(r.json()["looks"])
                        looks[f"{species}:{style}"] = batches
                files["looks.json"] = looks
    return files


def main(out: Path) -> None:
    files = asyncio.run(record())
    out.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = sum(p.stat().st_size for p in out.iterdir()) // 1024
    print(
        f"wrote {len(files)} files ({len(SEEDS)} shuffle batches per species and style) to {out} ({size} KB)"
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "var/factory-demo/public/demo")
