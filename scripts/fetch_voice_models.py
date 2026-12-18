"""Download the pinned models for the character's neural voice into var/models/voice (never committed).

Usage: python scripts/fetch_voice_models.py [--check]
Then install the Python side with `uv sync --group voice`. Without these the API uses the procedural voice.

Licences (see docs/v2_voice.md):
  Kokoro-82M weights + voices  Apache-2.0           (hexgrad/Kokoro-82M, ONNX export by kokoro-onnx)
  Piper vi_VN vais1000 medium  CC BY 4.0 data       (rhasspy/piper-voices; credit the VAIS-1000 corpus)
  Open JTalk dictionary         Modified BSD         (r9y9/open_jtalk)
"""

from __future__ import annotations

import argparse
import hashlib
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "var/models/voice"
KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/main/vi/vi_VN/vais1000/medium"
FILES = [
    (f"{KOKORO}/kokoro-v1.0.int8.onnx", "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"),
    (f"{KOKORO}/voices-v1.0.bin", "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
    (
        f"{PIPER}/vi_VN-vais1000-medium.onnx",
        "0567643f67b8329a46b3f0b549befc58e1e7e21ef558677768068d23a41d8471",
    ),
    (
        f"{PIPER}/vi_VN-vais1000-medium.onnx.json",
        "19240ab1eb13e5eb9c7dd00f9d1de5db08ff88d591c5008cbd24f1a25f51e13a",
    ),
]
JTALK = (
    "https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz",
    "fe6ba0e43542cef98339abdffd903e062008ea170b04e7e2a35da805902f382a",
    "open_jtalk_dic_utf_8-1.11",
)


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url: str, dest: Path, digest: str) -> bool:
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"fetch    {dest.name}  <- {url}")
    with urllib.request.urlopen(url, timeout=600) as r, tmp.open("wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    got = sha256(tmp)
    if got != digest:
        tmp.unlink()
        print(f"MISMATCH {dest.name}: got {got}", file=sys.stderr)
        return False
    tmp.rename(dest)
    return True


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="only report what is missing")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    ok = True
    for url, digest in FILES:
        dest = OUT / url.rsplit("/", 1)[1]
        if dest.exists():
            print(f"ok       {dest.name}")
        elif args.check:
            print(f"missing  {dest.name}")
            ok = False
        else:
            ok = download(url, dest, digest) and ok
    url, digest, folder = JTALK
    if (OUT / folder).is_dir():
        print(f"ok       {folder}/")
    elif args.check:
        print(f"missing  {folder}/")
        ok = False
    else:
        with tempfile.TemporaryDirectory() as tmp:
            tar = Path(tmp) / "dic.tar.gz"
            if download(url, tar, digest):
                with tarfile.open(tar) as t:
                    members = [
                        m for m in t.getmembers() if m.name.startswith(folder + "/") and ".." not in m.name
                    ]
                    t.extractall(OUT, members=members, filter="data")
            else:
                ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
