"""Download the pinned dev models into apps/web/public/models and write the client manifest.

Usage: python scripts/fetch_models.py [--check]
Every file is verified against its SHA-256 in assets/models/models.lock.json. The web client
reads public/models/manifest.json and falls back to placeholders when a model is missing.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCK = ROOT / "assets/models/models.lock.json"
OUT = ROOT / "apps/web/public/models"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="only verify files already present")
    args = ap.parse_args()
    lock = json.loads(LOCK.read_text())
    ok = True
    for entry in lock["files"]:
        dest = OUT / entry["path"]
        if dest.exists() and sha256(dest) == entry["sha256"]:
            print(f"ok       {entry['path']}")
            continue
        if args.check:
            print(f"missing  {entry['path']}")
            ok = False
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        print(f"fetch    {entry['path']}  <- {entry['url']}")
        with urllib.request.urlopen(entry["url"], timeout=120) as r, tmp.open("wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        digest = sha256(tmp)
        if digest != entry["sha256"]:
            tmp.unlink()
            print(f"MISMATCH {entry['path']}: got {digest}", file=sys.stderr)
            ok = False
            continue
        tmp.replace(dest)

    m = lock["manifest"]
    shown = {a["model"] for a in m.get("avatars", {}).values()}
    shown |= {g for a in m.get("avatars", {}).values() for g in a.get("gestures", {}).values()}
    shown |= {i["model"] for i in m.get("items", {}).values()}
    credits = [  # only what the app displays; test fixtures are credited in the lock file
        {k: e[k] for k in ("path", "title", "author", "license", "license_url", "url")}
        for e in lock["files"]
        if e["path"] in shown
    ]
    manifest = {"base": "/models/", **lock["manifest"], "credits": credits}
    if not args.check:
        (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
