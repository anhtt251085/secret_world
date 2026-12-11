"""fal.ai-backed character generator: Qwen-Image-Edit-2511 for concepts and faces, plus a
selectable image-to-3D model (TRELLIS.2, Meshy 7.1, Tripo H3.1, Hunyuan3D 3.1).

Options (``TLA_ADAPTER_OPTIONS__CHARACTER_GEN_FAL__*``):
  api_key_env   env var holding the key (default FAL_KEY); the key is only sent to queue_url
  mesh_model    trellis2 | meshy | tripo | hunyuan (default trellis2)
  queue_url     default https://queue.fal.run
  timeout_s     per job, default 900
  estimate_usd_micros  override the per-call cost estimates used for budget checks
"""

from __future__ import annotations

import asyncio
import base64
import os
import time
from collections.abc import Callable
from typing import Any

import httpx

from ...core.plugins import AdapterContext, AdapterError, AdapterRegistry
from ...ports.character_gen import GenAsset, Subject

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
    "faithful": "Keep it close to the real look.",
    "bolder": "Push the proportions: a bigger head, a rounder body and a more expressive face.",
    "wild": "Make it playful: brighter saturated colours and one fantasy touch, such as tiny wings.",
}
SUBJECT_WORD = {"pet": "animal", "self": "person, as a cute animal-like mascot inspired by their colours"}
FACES = {
    "joy": "big happy smile with open mouth, eyes curved like upside-down U shapes",
    "sad": "sad face, droopy eyes with a small tear, mouth turned down",
    "surprise": "very surprised, eyes wide open and round, small round open mouth",
    "angry": "grumpy pouting face, furrowed brows, puffed cheeks",
    "sleepy": "sleepy face, eyes closed as gentle arcs, small yawn",
    "wink": "playful wink, one eye closed, tongue slightly out",
    "blink": "both eyes gently closed as soft curved lines, mouth exactly as before",
    "talk": "mouth open mid-word in a small rounded shape, eyes exactly as before",
}

MeshSpec = tuple[str, Callable[[str], dict[str, Any]], Callable[[dict[str, Any]], str]]
MESH_MODELS: dict[str, MeshSpec] = {
    "trellis2": (
        "fal-ai/trellis-2",
        lambda img: {
            "image_url": img,
            "resolution": "1024",
            "decimation_target": 40000,
            "texture_size": "2048",
        },
        lambda r: r["model_glb"]["url"],
    ),
    "meshy": (
        "meshy/v7.1/image-to-3d",
        lambda img: {
            "image_url": img,
            "should_texture": True,
            "target_polycount": 30000,
            "symmetry_mode": "on",
        },
        lambda r: r["model_glb"]["url"],
    ),
    "tripo": (
        "tripo3d/h3.1/image-to-3d",
        lambda img: {"image_url": img, "texture": True, "pbr": False, "face_limit": 30000},
        lambda r: r["model_urls"]["glb"],
    ),
    "hunyuan": (
        "fal-ai/hunyuan-3d/v3.1/pro/image-to-3d",
        lambda img: {"input_image_url": img, "generate_type": "Normal", "face_count": 40000},
        lambda r: r["model_glb"]["url"],
    ),
}
# Upper-bound guesses; Meshy lists $1.20 textured on fal. Override per deployment.
DEFAULT_ESTIMATES = {"concept": 50_000, "expression": 50_000, "mesh": 1_500_000}


def _data_uri(data: bytes, content_type: str = "image/png") -> str:
    return f"data:{content_type};base64,{base64.b64encode(data).decode()}"


def _sniff(data: bytes) -> str:
    return (
        "image/jpeg"
        if data[:3] == b"\xff\xd8\xff"
        else "image/webp"
        if data[8:12] == b"WEBP"
        else "image/png"
    )


class FalError(RuntimeError):
    pass


class FalCharacterGenerator:
    def __init__(
        self,
        key: str,
        *,
        mesh_model: str,
        queue_url: str,
        timeout_s: float,
        estimates: dict[str, int],
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if mesh_model not in MESH_MODELS:
            raise AdapterError(f"unknown mesh_model {mesh_model!r}; choose from {sorted(MESH_MODELS)}")
        self.mesh_model = mesh_model
        self.queue_url = queue_url.rstrip("/")
        self.timeout_s = timeout_s
        self.estimate_usd_micros = estimates
        # Two clients: the key goes only to the queue host; result files are fetched without it.
        self._api = httpx.AsyncClient(
            headers={"Authorization": f"Key {key}"}, timeout=120, transport=transport
        )
        self._files = httpx.AsyncClient(timeout=300, follow_redirects=True, transport=transport)

    async def _run(self, endpoint: str, args: dict[str, Any]) -> dict[str, Any]:
        r = await self._api.post(f"{self.queue_url}/{endpoint}", json=args)
        if r.status_code >= 400:
            raise FalError(f"{endpoint}: submit {r.status_code}: {r.text[:300]}")
        job = r.json()
        for url in (job["status_url"], job["response_url"]):
            if not url.startswith(self.queue_url + "/"):
                raise FalError("unexpected job url host")  # never send the key elsewhere
        deadline = time.monotonic() + self.timeout_s
        while True:
            s = (await self._api.get(job["status_url"])).json()
            if s.get("status") == "COMPLETED":
                break
            if time.monotonic() > deadline:
                raise FalError(f"{endpoint}: timed out ({s.get('status')})")
            await asyncio.sleep(3)
        out = await self._api.get(job["response_url"])
        if out.status_code >= 400:
            raise FalError(f"{endpoint}: {out.status_code}: {out.text[:300]}")
        return out.json()

    async def _download(self, url: str) -> bytes:
        if not url.startswith("https://"):
            raise FalError("result url must be https")
        r = await self._files.get(url)
        r.raise_for_status()
        return r.content

    async def _edit(self, image: bytes, prompt: str, seed: int) -> bytes:
        res = await self._run(
            EDIT,
            {
                "prompt": prompt,
                "image_urls": [_data_uri(image, _sniff(image))],
                "seed": seed,
                "num_images": 1,
                "output_format": "png",
                "image_size": {"width": 1024, "height": 1024},
            },
        )
        return await self._download(res["images"][0]["url"])

    async def concept(self, photo: bytes, *, brief: str, subject: Subject, seed: int) -> GenAsset:
        prompt = f"{STYLE.format(subject=SUBJECT_WORD[subject])} {BRIEFS[brief]}"
        data = await self._edit(photo, prompt, seed)
        return GenAsset(data, "image/png", self.estimate_usd_micros["concept"], {"model": EDIT})

    async def mesh(self, concept: bytes, *, seed: int) -> GenAsset:
        endpoint, build, glb_url = MESH_MODELS[self.mesh_model]
        res = await self._run(endpoint, build(_data_uri(concept)))
        data = await self._download(glb_url(res))
        return GenAsset(data, "model/gltf-binary", self.estimate_usd_micros["mesh"], {"model": endpoint})

    async def expression(self, concept: bytes, *, expression: str, seed: int) -> GenAsset:
        prompt = (
            f"Same character, same view, same style and background. Change only the face: "
            f"{FACES[expression]}. Keep the body and pose identical."
        )
        data = await self._edit(concept, prompt, seed)
        return GenAsset(data, "image/png", self.estimate_usd_micros["expression"], {"model": EDIT})


def _factory(ctx: AdapterContext) -> FalCharacterGenerator:
    env = str(ctx.options.get("api_key_env", "FAL_KEY"))
    key = os.environ.get(env)
    if not key:
        raise AdapterError(f"character_gen:fal needs an API key in ${env}")
    return FalCharacterGenerator(
        key,
        mesh_model=str(ctx.options.get("mesh_model", "trellis2")),
        queue_url=str(ctx.options.get("queue_url", "https://queue.fal.run")),
        timeout_s=float(ctx.options.get("timeout_s", 900)),
        estimates={**DEFAULT_ESTIMATES, **ctx.options.get("estimate_usd_micros", {})},
    )


def register(registry: AdapterRegistry) -> None:
    registry.register("character_gen", "fal", _factory)
