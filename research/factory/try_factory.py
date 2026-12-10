# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow>=10", "huggingface_hub>=0.34"]
# ///
"""Character Factory experiment runner (spec v0.3 section 6, docs/character_factory.md).

One input (a photo, or a short description) becomes THREE character concepts, each with a
Character DNA. Two modes:

- local (default): feature extraction from pixel colours, a seeded brief composer and DNA
  writer. Concepts are previewed on our procedural 3D template (approach B) via the dev
  gallery. No model calls, no cost.
- hosted (--hosted): a VLM extracts visual features and Qwen-Image-Edit-2511 draws a 2D
  concept per brief, through Hugging Face Inference Providers. Needs a token with credits
  (env var named by --api-key-env, default HF_TOKEN) and costs money per image.

Personality is generated, never inferred from the picture.

  uv run research/factory/try_factory.py --species cat --colors "#e8893a,#f6efe6" --seed 7
  uv run research/factory/try_factory.py --photo my_cat.jpg --hosted
"""

from __future__ import annotations

import argparse
import base64
import colorsys
import json
import os
import random
import re
import sys
from pathlib import Path

SPECIES = ["cat", "dog", "bunny", "bear"]
WEARABLES = ["tee_white", "hoodie_mint", "skirt_pleated", "hat_straw", "glasses_round", "sneakers_canvas"]

# 8 personality archetypes (docs/character_factory.md section 4). Each is a default bundle.
ARCHETYPES = {
    "sleepy_foodie": dict(
        traits=dict(curiosity=0.4, playfulness=0.6, calmness=0.9, sociability=0.6),
        walk="waddle",
        idle_quirk="dozes_off_standing",
        dance="sleepy_sway",
        sleep_pose="loaf",
        voice=dict(preset="soft_low", pitch=-0.2, speed=0.85, style="drowsy"),
        interests=["cooking", "snacks", "naps"],
        ability="cooking",
        emotion="calm",
        outfit=["hoodie_mint"],
        names=["Mochi", "Dango", "Pudding", "Nugget", "Bao"],
        blurb="Sleepy, playful and loves food.",
        look="half-closed sleepy eyes, chubby round body, a crumb on the cheek",
    ),
    "curious_explorer": dict(
        traits=dict(curiosity=0.95, playfulness=0.7, calmness=0.3, sociability=0.6),
        walk="bouncy",
        idle_quirk="sniffs_everything",
        dance="noodle_wiggle",
        sleep_pose="sprawl",
        voice=dict(preset="bright_small", pitch=0.3, speed=1.1, style="excitable"),
        interests=["exploration", "maps", "bugs"],
        ability="collecting",
        emotion="curious",
        outfit=["hat_straw", "sneakers_canvas"],
        names=["Tora", "Pip", "Scout", "Kiwi", "Zuzu"],
        blurb="Curious, adventurous and energetic.",
        look="huge wide googly eyes, one ear perked, explorer straw hat",
    ),
    "mischief_maker": dict(
        traits=dict(curiosity=0.8, playfulness=0.95, calmness=0.2, sociability=0.7),
        walk="sneaky_tiptoe",
        idle_quirk="knocks_things_over",
        dance="spin_and_fall",
        sleep_pose="upside_down",
        voice=dict(preset="raspy_small", pitch=0.1, speed=1.15, style="cheeky"),
        interests=["pranks", "magic tricks", "music"],
        ability="performing",
        emotion="joy",
        outfit=["hoodie_mint", "sneakers_canvas"],
        names=["Miso", "Gremlin", "Taco", "Bixby", "Pepper"],
        blurb="Mischievous, magical and unpredictable.",
        look="lopsided grin with one fang, mismatched eyes, sparkles of mischief",
    ),
    "shy_artist": dict(
        traits=dict(curiosity=0.6, playfulness=0.4, calmness=0.7, sociability=0.2),
        walk="shuffle",
        idle_quirk="hides_behind_paws",
        dance="tiny_shuffle",
        sleep_pose="curled",
        voice=dict(preset="whisper_soft", pitch=0.2, speed=0.9, style="hesitant"),
        interests=["drawing", "reading", "flowers"],
        ability="drawing",
        emotion="sadness",
        outfit=["glasses_round", "tee_white"],
        names=["Lulu", "Fern", "Mimi", "Pom", "Ink"],
        blurb="Shy, dreamy and secretly very talented.",
        look="big round glasses, paint smudge on the nose, shy sideways glance",
    ),
    "cheerful_performer": dict(
        traits=dict(curiosity=0.6, playfulness=0.9, calmness=0.3, sociability=0.95),
        walk="strut",
        idle_quirk="poses_for_camera",
        dance="disco_point",
        sleep_pose="starfish",
        voice=dict(preset="bright_big", pitch=0.4, speed=1.1, style="theatrical"),
        interests=["music", "dancing", "costumes"],
        ability="dancing",
        emotion="joy",
        outfit=["skirt_pleated", "sneakers_canvas", "tee_white"],
        names=["Bongo", "Disco", "Tutu", "Ziggy", "Jazz"],
        blurb="Loud, sparkly and always on stage.",
        look="huge toothy grin, jazz hands, dancing pose",
    ),
    "calm_bookworm": dict(
        traits=dict(curiosity=0.8, playfulness=0.3, calmness=0.9, sociability=0.4),
        walk="steady",
        idle_quirk="reads_upside_down",
        dance="polite_nod",
        sleep_pose="book_on_face",
        voice=dict(preset="warm_low", pitch=-0.3, speed=0.9, style="thoughtful"),
        interests=["reading", "tea", "stars"],
        ability="storytelling",
        emotion="calm",
        outfit=["glasses_round", "hoodie_mint"],
        names=["Professor", "Earl", "Sage", "Biscuit", "Momo"],
        blurb="Unimpressed by everything except a good book.",
        look="unimpressed half-lidded eyes, tiny glasses, holding a book",
    ),
    "brave_adventurer": dict(
        traits=dict(curiosity=0.8, playfulness=0.6, calmness=0.5, sociability=0.6),
        walk="march",
        idle_quirk="heroic_pose",
        dance="victory_stomp",
        sleep_pose="on_guard",
        voice=dict(preset="bold_mid", pitch=0.0, speed=1.0, style="dramatic"),
        interests=["exploration", "sports", "climbing"],
        ability="climbing",
        emotion="joy",
        outfit=["sneakers_canvas", "tee_white"],
        names=["Rex", "Blaze", "Comet", "Nova", "Buster"],
        blurb="Fearless (mostly) and ready for anything.",
        look="determined thick eyebrows, heroic pose, scarf blowing",
    ),
    "little_collector": dict(
        traits=dict(curiosity=0.9, playfulness=0.5, calmness=0.6, sociability=0.4),
        walk="hurried_scurry",
        idle_quirk="counts_treasures",
        dance="shiny_shimmy",
        sleep_pose="on_treasure_pile",
        voice=dict(preset="squeaky", pitch=0.5, speed=1.05, style="excited_whisper"),
        interests=["collecting", "stickers", "shiny things"],
        ability="collecting",
        emotion="surprise",
        outfit=["hat_straw", "skirt_pleated"],
        names=["Button", "Penny", "Trinket", "Marble", "Acorn"],
        blurb="Has a pocket full of treasures and wants more.",
        look="sparkling surprised eyes, cheeks stuffed, carrying a bag of trinkets",
    ),
}

STORY = [
    "{name} arrived in a cardboard box labelled FRAGILE and has been {verb} ever since.",
    "Nobody knows where {name} came from, only that it smells faintly of {thing}.",
    "{name} once tried {thing} and has never fully recovered.",
]
VERBS = {
    "sleepy_foodie": "napping",
    "curious_explorer": "exploring",
    "mischief_maker": "causing trouble",
    "shy_artist": "doodling",
    "cheerful_performer": "performing",
    "calm_bookworm": "reading",
    "brave_adventurer": "on a quest",
    "little_collector": "collecting",
}
THINGS = ["toast", "glitter", "rain", "old books", "pancakes", "moon dust", "bubble gum"]

TLA_STYLE = (
    "Turn the subject into a goofy 3D cartoon character in the TLA style: upright two-legged "
    "{species} with a big round head, huge slightly mismatched googly eyes with thick eyebrows, "
    "a big expressive mouth, bold saturated colours, toon shading with dark outlines, short legs and "
    "big feet, full body, plain pastel background. Keep the subject's colours and markings: {markings}. "
    "Personality: {blurb} Details: {look}. Wearing: {outfit}. Original character, not any existing franchise."
)


def hexc(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{round(max(0, min(1, c)) * 255):02x}" for c in rgb)


def bolder(hex_color: str, amount: float) -> str:
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    h, lum, s = colorsys.rgb_to_hls(r, g, b)
    return hexc(colorsys.hls_to_rgb(h, lum, min(1.0, s * amount)))


def shift_hue(hex_color: str, turns: float) -> str:
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    h, lum, s = colorsys.rgb_to_hls(r, g, b)
    # Bold and saturated even from black, white or grey fur (TLA look).
    return hexc(colorsys.hls_to_rgb((h + turns) % 1, min(max(lum, 0.5), 0.65), max(s, 0.7)))


def extract_local(photo: Path) -> dict:
    """Dominant colours from the centre of the picture (no model)."""
    from PIL import Image

    im = Image.open(photo).convert("RGB")
    w, h = im.size
    im = im.crop((w * 0.2, h * 0.15, w * 0.8, h * 0.9)).resize((96, 96))
    q = im.quantize(colors=6)
    pal = q.getpalette()[: 6 * 3]
    counts = sorted(q.getcolors(), reverse=True)
    colours = []
    for n, idx in counts:
        rgb = tuple(c / 255 for c in pal[idx * 3 : idx * 3 + 3])
        hh, ll, ss = colorsys.rgb_to_hls(*rgb)
        colours.append((n, hexc(rgb), ll, ss))
    fur = next((c for c in colours if c[3] > 0.25 and 0.2 < c[2] < 0.8), colours[0])[1]
    accent = next((c[1] for c in colours if c[2] > 0.75), "#fff1de")
    return {"species": None, "fur": fur, "accent": accent, "markings": [], "notes": []}


def _client(args):
    from huggingface_hub import InferenceClient

    key = os.environ.get(args.api_key_env)
    if not key:
        sys.exit(f"--hosted needs a token in ${args.api_key_env}")
    return InferenceClient(provider=args.provider, api_key=key)


def extract_hosted(photo: Path, args) -> dict:
    """VLM -> bounded JSON of visual features only."""
    from huggingface_hub import InferenceClient

    client = InferenceClient(api_key=os.environ[args.api_key_env])
    data = base64.b64encode(photo.read_bytes()).decode()
    prompt = (
        "Describe only the VISUAL features of the main subject as JSON with keys: "
        "species (one of cat, dog, bunny, bear, other), fur (hex), accent (hex, lighter secondary colour), "
        'markings (subset of ["stripes","socks","eye_patch","spots","white_chest"]), '
        "notes (max 4 short visual phrases). "
        "Do not guess personality, age, health or anything non-visual. JSON only."
    )
    out = (
        client.chat_completion(
            model=args.vlm,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{data}"}},
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
            max_tokens=300,
        )
        .choices[0]
        .message.content
    )
    m = re.search(r"\{.*\}", out, re.S)
    raw = json.loads(m.group(0)) if m else {}
    hexre = re.compile(r"^#[0-9a-fA-F]{6}$")
    return {
        "species": raw.get("species") if raw.get("species") in SPECIES else None,
        "fur": raw.get("fur") if hexre.match(str(raw.get("fur"))) else "#ff8a2b",
        "accent": raw.get("accent") if hexre.match(str(raw.get("accent"))) else "#fff1de",
        "markings": [
            x
            for x in raw.get("markings", [])
            if x in {"stripes", "socks", "eye_patch", "spots", "white_chest"}
        ],
        "notes": [str(x)[:60] for x in raw.get("notes", [])][:4],
    }


def compose(features: dict, seed: int) -> list[dict]:
    """Three different creative briefs + DNA: faithful, bolder, wild twist."""
    rng = random.Random(seed)
    species = features["species"] or "cat"
    picks = rng.sample(list(ARCHETYPES), 3)
    pattern_from = (
        "stripes"
        if "stripes" in features["markings"]
        else "socks"
        if "socks" in features["markings"]
        else "solid"
    )
    variants = [
        ("faithful", features["fur"], features["accent"], pattern_from),
        (
            "bolder",
            bolder(features["fur"], 1.5),
            features["accent"],
            "stripes" if pattern_from == "solid" else pattern_from,
        ),
        (
            "wild",
            shift_hue(features["fur"], rng.choice([0.33, 0.5, 0.66])),
            features["accent"],
            rng.choice(["eye_patch", "socks", "stripes"]),
        ),
    ]
    concepts = []
    for (variant, fur, accent, pattern), arch_id in zip(variants, picks, strict=True):
        a = ARCHETYPES[arch_id]
        name = rng.choice(a["names"])
        story = rng.choice(STORY).format(name=name, verb=VERBS[arch_id], thing=rng.choice(THINGS))
        dna = {
            "dna_version": 1,
            "family": "animal",
            "archetype": "anthro_animal_v1",
            "species": species,
            "appearance": {"colors": {"fur": fur, "accent": accent}, "pattern": pattern, "variant": variant},
            "personality": {"archetype": arch_id, "traits": a["traits"], "source": "generated"},
            "signature": {k: a[k] for k in ("walk", "idle_quirk", "dance", "sleep_pose")},
            "voice": a["voice"],
            "interests": a["interests"],
            "ability": a["ability"],
            "name": name,
            "blurb": a["blurb"],
            "story": story,
            "starter_outfit": a["outfit"],
            "reveal_emotion": a["emotion"],
        }
        markings = ", ".join(features["markings"] + features["notes"]) or "as in the photo"
        prompt = TLA_STYLE.format(
            species=species,
            markings=markings,
            blurb=a["blurb"],
            look=a["look"],
            outfit=", ".join(o.replace("_", " ") for o in a["outfit"]),
        )
        concepts.append({"dna": dna, "image_prompt": prompt})
    return concepts


def gallery_url(concepts: list[dict], base: str) -> str:
    cells = [
        {
            "label": f"{c['dna']['name']}: {c['dna']['blurb']}",
            "look": {
                "species": c["dna"]["species"],
                **c["dna"]["appearance"]["colors"],
                "pattern": c["dna"]["appearance"]["pattern"],
            },
            "outfit": c["dna"]["starter_outfit"],
            "emotion": c["dna"]["reveal_emotion"],
        }
        for c in concepts
    ]
    blob = base64.urlsafe_b64encode(json.dumps(cells).encode()).decode()
    return f"{base}/gallery.html?mode=concepts&c={blob}"


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--photo", type=Path)
    p.add_argument("--species", choices=SPECIES)
    p.add_argument("--colors", help="fur,accent hex colours (when there is no photo)")
    p.add_argument("--markings", default="", help="comma list: stripes,socks,eye_patch,white_chest")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--out", type=Path, default=Path("var/factory"))
    p.add_argument("--hosted", action="store_true")
    p.add_argument("--provider", default="fal-ai")
    p.add_argument("--vlm", default="Qwen/Qwen3-VL-8B-Instruct")
    p.add_argument("--image-model", default="Qwen/Qwen-Image-Edit-2511")
    p.add_argument("--api-key-env", default="HF_TOKEN")
    p.add_argument("--gallery", default="http://localhost:5173")
    args = p.parse_args()

    if args.photo:
        features = extract_hosted(args.photo, args) if args.hosted else extract_local(args.photo)
    else:
        fur, accent = (args.colors or "#ff8a2b,#fff1de").split(",")
        features = {"species": None, "fur": fur, "accent": accent, "markings": [], "notes": []}
    if args.species:
        features["species"] = args.species
    features["markings"] = sorted(set(features["markings"]) | {m for m in args.markings.split(",") if m})

    concepts = compose(features, args.seed)
    run = args.out / f"seed{args.seed}"
    run.mkdir(parents=True, exist_ok=True)

    if args.hosted and args.photo:
        client = _client(args)
        for i, c in enumerate(concepts):
            img = client.image_to_image(
                args.photo.read_bytes(), prompt=c["image_prompt"], model=args.image_model
            )
            path = run / f"concept_{i + 1}_{c['dna']['name'].lower()}.png"
            img.save(path)
            c["image"] = str(path)

    (run / "concepts.json").write_text(
        json.dumps({"features": features, "concepts": concepts}, indent=2, ensure_ascii=False)
    )
    print(json.dumps({"features": features}, ensure_ascii=False))
    for c in concepts:
        d = c["dna"]
        print(
            f"- {d['name']} ({d['personality']['archetype']}, {d['appearance']['variant']}): {d['blurb']} "
            f"dance={d['signature']['dance']} quirk={d['signature']['idle_quirk']}"
        )
    print("3D preview:", gallery_url(concepts, args.gallery))
    print("wrote", run / "concepts.json")


if __name__ == "__main__":
    main()
