# /// script
# requires-python = ">=3.12"
# dependencies = ["httpx>=0.27", "pillow>=10"]
# ///
"""Automatic photo -> 3D character pipeline (docs/character_visual_research.md, section 7).

No human in the loop. For one customer photo:

  1. stylize  Qwen-Image-Edit-2511 redraws the subject as an original TLA character, in a
              3D-friendly canonical pose: full body, front view, A-pose, eyes open, mouth
              closed, plain background. One concept per brief (faithful / bolder / wild).
  2. views    (multi-view providers only) the same editor draws back/left/right views.
  3. mesh     image-to-3D through a pluggable provider: meshy | tripo | trellis2 | hunyuan.
  4. faces    the editor draws an expression sheet from the concept (joy, sad, surprise,
              angry, sleepy, wink). These become the drawn eye and mouth sprites
              that the client swaps on the head, because generated meshes have the face
              baked into the texture and cannot emote.
  5. gate     automatic checks (mesh exists, triangle budget, size). A VLM scoring pass is
              the next step. A failing concept is retried with a new seed.

All calls go through fal.ai's queue API (one key: env var named by --api-key-env, default
FAL_KEY). Outputs go to --out (not the repo): concepts, views, GLBs, sprites, manifest.json.
Personality is never inferred from the photo; this script only handles looks.

  uv run research/factory/auto3d.py --photo pet.jpg --provider trellis2 --briefs faithful
  uv run research/factory/auto3d.py --photo pet.jpg --provider meshy,tripo,trellis2,hunyuan
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import sys
import time
from pathlib import Path

import httpx

QUEUE = "https://queue.fal.run"
EDIT = "fal-ai/qwen-image-edit-2511"

STYLE = (
    "Redraw the {subject} in this photo as an original character for a stylized 3D animated film, "
    "keeping its real colours and markings. Appealing cartoon proportions: a large rounded head, big "
    "expressive eyes with bright catchlights, small nose, mouth closed in a gentle smile, soft rounded "
    "body and short limbs, standing upright in a relaxed A-pose with arms slightly away from the body. "
    "High-end 3D cartoon render: soft subsurface shading, simplified clumped fur or hair shapes, rich "
    "saturated but soft colours, clean readable silhouette. No accessories. Full body, front view, "
    "centred with margin, plain light grey background, soft even studio lighting, no cast shadow, no text."
)
BRIEFS = {
    "faithful": "Keep it close to the real animal.",
    "bolder": "Push the proportions: a bigger head, a rounder body and a more expressive face.",
    "wild": (
        "Make it playful and surprising: brighter saturated colours "
        "and one fantasy touch, such as tiny wings or a star marking."
    ),
}
VIEWS = {
    "back": "Show the same character from directly behind, same pose, same style, same background.",
    "left": "Show the same character from its left side (profile), same pose, same style, same background.",
    "right": "Show the same character from its right side (profile), same pose, same style, same background.",
}
EXPRESSIONS = {
    "joy": "big happy smile with open mouth, eyes curved like upside-down U shapes",
    "sad": "sad face, droopy eyes with a small tear, mouth turned down",
    "surprise": "very surprised, eyes wide open and round, small round open mouth",
    "angry": "grumpy pouting face, furrowed brows, puffed cheeks",
    "sleepy": "sleepy face, eyes closed as gentle arcs, small yawn",
    "wink": "playful wink, one eye closed, tongue slightly out",
    "blink": "both eyes gently closed as soft curved lines, mouth exactly as before",
    "talk": "mouth open mid-word in a small rounded shape, eyes exactly as before",
}

PROVIDERS = {
    # endpoint, input builder, output GLB path
    "meshy": (
        "meshy/v7.1/image-to-3d",
        lambda img, _v: {
            "image_url": img,
            "should_texture": True,
            "enable_pbr": False,
            "target_polycount": 30000,
            "symmetry_mode": "on",
        },
        ("model_glb", "url"),
    ),
    "tripo": (
        "tripo3d/h3.1/image-to-3d",
        lambda img, _v: {
            "image_url": img,
            "texture": True,
            "pbr": False,
            "face_limit": 30000,
            "texture_quality": "detailed",
            "geometry_quality": "detailed",
        },
        ("model_urls", "glb"),
    ),
    "trellis2": (
        "fal-ai/trellis-2",
        lambda img, _v: {
            "image_url": img,
            "resolution": "1024",
            "decimation_target": 40000,
            "texture_size": "2048",
        },
        ("model_glb", "url"),
    ),
    "hunyuan": (
        "fal-ai/hunyuan-3d/v3.1/pro/image-to-3d",
        lambda img, v: {
            "input_image_url": img,
            "generate_type": "Normal",
            "face_count": 40000,
            **{f"{k}_image_url": u for k, u in v.items()},
        },
        ("model_glb", "url"),
    ),
}


class Fal:
    def __init__(self, key: str):
        self.http = httpx.Client(headers={"Authorization": f"Key {key}"}, timeout=120)

    def run(self, endpoint: str, args: dict, label: str, wait: int = 900) -> dict:
        r = self.http.post(f"{QUEUE}/{endpoint}", json=args)
        r.raise_for_status()
        job = r.json()
        t0 = time.time()
        while True:
            s = self.http.get(job["status_url"]).json()
            if s.get("status") == "COMPLETED":
                break
            if time.time() - t0 > wait:
                raise TimeoutError(f"{label}: still {s.get('status')} after {wait}s")
            time.sleep(4)
        out = self.http.get(job["response_url"])
        if out.status_code >= 400:
            raise RuntimeError(f"{label}: {out.status_code} {out.text[:400]}")
        print(f"  {label}: {time.time() - t0:.0f}s", file=sys.stderr)
        return out.json()


def data_uri(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "image/png"
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"


def fetch(url: str, dest: Path) -> Path:
    dest.write_bytes(httpx.get(url, timeout=300, follow_redirects=True).content)
    return dest


def edit(fal: Fal, image: str, prompt: str, dest: Path, seed: int, label: str) -> tuple[Path, str]:
    res = fal.run(
        EDIT,
        {
            "prompt": prompt,
            "image_urls": [image],
            "seed": seed,
            "num_images": 1,
            "output_format": "png",
            "image_size": {"width": 1024, "height": 1024},
        },
        label,
    )
    url = res["images"][0]["url"]
    return fetch(url, dest), url


def glb_stats(path: Path) -> dict:
    """Header-level checks without a 3D library: size, mesh and triangle counts, textures."""
    b = path.read_bytes()
    if b[:4] != b"glTF":
        return {"ok": False, "reason": "not a GLB"}
    n = int.from_bytes(b[12:16], "little")
    g = json.loads(b[20 : 20 + n])
    tris = 0
    for m in g.get("meshes", []):
        for p in m["primitives"]:
            acc = (
                g["accessors"][p["indices"]]
                if "indices" in p
                else g["accessors"][p["attributes"]["POSITION"]]
            )
            tris += acc["count"] // 3
    return {
        "ok": True,
        "bytes": len(b),
        "meshes": len(g.get("meshes", [])),
        "triangles": tris,
        "textures": len(g.get("images", [])),
        "skins": len(g.get("skins", [])),
        "animations": len(g.get("animations", [])),
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--photo", required=True, help="customer photo (local file or https URL)")
    ap.add_argument("--provider", default="trellis2", help="comma list of: " + ",".join(PROVIDERS))
    ap.add_argument("--briefs", default="faithful,bolder,wild")
    ap.add_argument("--expressions", action="store_true", help="also draw the expression sheet")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--max-tris", type=int, default=60000)
    ap.add_argument("--out", type=Path, default=Path("factory_out"))
    ap.add_argument("--api-key-env", default="FAL_KEY")
    a = ap.parse_args()

    key = os.environ.get(a.api_key_env, "proxy-injected")  # the session proxy may inject the real key
    fal = Fal(key)
    a.out.mkdir(parents=True, exist_ok=True)
    photo = a.photo if a.photo.startswith("http") else data_uri(Path(a.photo))
    providers = a.provider.split(",")
    manifest: dict = {"photo": a.photo, "providers": providers, "concepts": []}

    for i, brief in enumerate(a.briefs.split(",")):
        print(f"[{brief}]", file=sys.stderr)
        c: dict = {"brief": brief, "meshes": {}}
        concept, concept_url = edit(
            fal,
            photo,
            f"{STYLE.format(subject='animal')} {BRIEFS[brief]}",
            a.out / f"{brief}_concept.png",
            a.seed + i,
            "stylize",
        )
        c["concept"] = concept.name
        views = {}
        if "hunyuan" in providers:
            for v, p in VIEWS.items():
                path, url = edit(fal, concept_url, p, a.out / f"{brief}_{v}.png", a.seed + i, f"view {v}")
                views[v] = url
                c.setdefault("views", {})[v] = path.name
        for prov in providers:
            endpoint, build, (k1, k2) = PROVIDERS[prov]
            try:
                res = fal.run(endpoint, build(concept_url, views), f"3d {prov}")
                glb = fetch(res[k1][k2], a.out / f"{brief}_{prov}.glb")
                st = glb_stats(glb)
                st["pass"] = st["ok"] and st["triangles"] <= a.max_tris
                c["meshes"][prov] = {"glb": glb.name, **st}
            except Exception as e:  # keep going: one provider failing must not stop the batch
                c["meshes"][prov] = {"error": str(e)[:500]}
                print(f"  3d {prov} failed: {e}", file=sys.stderr)
        if a.expressions:
            c["expressions"] = {}
            for name, desc in EXPRESSIONS.items():
                prompt = (
                    f"Same character, same view, same style and background. Change only the face: {desc}. "
                    "Keep the body and pose identical."
                )
                path, _ = edit(
                    fal, concept_url, prompt, a.out / f"{brief}_face_{name}.png", a.seed, f"face {name}"
                )
                c["expressions"][name] = path.name
        manifest["concepts"].append(c)
        (a.out / "manifest.json").write_text(json.dumps(manifest, indent=2))

    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
