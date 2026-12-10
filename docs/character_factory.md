# TLA Character Factory

**Status:** Proposed design, 2026-12-10. Part of spec v0.3 (`TLA_Living_World_Technical_Spec_v0.3.md`, §6). Nothing in it is benchmarked yet; every number is a hypothesis to test.

The Character Factory turns an uploaded picture into a **TLA character**: a distinctive look, personality, expressions, movement and quirks, all in one house style.

> **The goal is not perfect resemblance.** It is to make users think: *"That's my character, but much more interesting."*

This changes the success metric from v0.2. v0.2 asked "do you recognise this as you/your pet?". v0.3 asks "is this recognisably *from* your picture, and do you like it more than a filter?" (E1′, §10).

---

> Visual quality plan (artist templates + texture-swap faces + AI as parameters): see `character_visual_research.md`.

## 1. Our own character universe

We do not offer generic anime filters. We build a recognisable **design language**, the way Pokémon, Animal Crossing and LINE Friends each have one. These are references for *having* a consistent language, never sources to copy. No names, characters or art of theirs go into prompts, datasets or marketing.

### Four families
| Family | What it is | Example input | Body archetype (§7) |
|---|---|---|---|
| **Chibi humans** | Exaggerated faces, expressive eyes, funny movement | Selfie (adult, user's own) | Humanoid |
| **Animal characters** | Pets turned into characters that walk upright, dress up and do human activities | Dog or cat photo | Anthro animal |
| **Fantasy creatures** | Unusual little creatures *inspired by* the picture (its colours, shapes, mood) | Any photo: a pet, a landscape, a toy | Round creature |
| **Object characters** | A coffee cup, a plant or a child's drawing comes alive | Object photo, drawing | Round creature (object variant) |

Long term we support all four. Each family is a reason to create another character, and the act of creating becomes part of the fun.

### Design language (the "TLA look"): first draft, owned by the art director
Taken from the reference board the founder chose (goofy 3D cartoon creatures in outfits):
- **Head-heavy proportions:** head about 45–55% of standing height; short legs, big feet or shoes.
- **Big googly eyes:** often slightly mismatched in size; pupils that wander and react; thick eyebrows; heavy lids for attitude (unimpressed, sleepy, smug).
- **Big mouths:** toothy grins, open "O", wobbly frowns, a single fang or buck teeth.
- **Bold, saturated colours** with simple markings: stripes, socks, patches, spots.
- **Outfits as personality:** hoodies, tracksuits, hats, crowns, costumes, sneakers.
- **Toon shading** with ink outlines. Readable at phone size.
- **Goofy, not cute-soft:** exaggerated reactions, X-eyes when dizzy, physical comedy.

The playable prototype in `apps/web/src/render/animal.ts` already follows this language for the animal family. Open `/gallery.html` on the dev server to see it.

---

## 2. Generation as entertainment: three interpretations

Each upload produces **three creative interpretations**, not one result. The user picks a favourite, tweaks it, and brings it to life.

```
Original input ──► feature extraction (VLM)
                    "orange fur, round face, white chest, big curious eyes"
                         │
          ┌──────────────┼──────────────┐
          ▼              ▼              ▼
       "Mochi"         "Tora"         "Miso"
   sleepy, playful,  curious,       mischievous,
   loves food        adventurous,   magical,
                     energetic      unpredictable
          └──────── user picks one, customises, "bring to life" ────────┘
```

The three are produced by **varying a creative brief**, not by re-rolling the same prompt. Each brief combines one archetype personality (§4), one family or variant, and a different exaggeration of the extracted features. The reveal itself is a moment: each concept arrives with its name, a one-line bio, and a tiny animated "hello" in its signature move.

**Cost control.** Only the 2D concepts are generated three times. The 3D character is built once, for the chosen concept (§5). In approach B that build is cheap, because it only sets template parameters.

### What is extracted, and what is never inferred
- **Extracted (visual only):** colours, markings, shapes, fur or hair type, accessories, notable features (a white chest, a floppy ear), object type and material.
- **Never inferred from a photo:** personality, age, race or ethnicity, health, gender, emotional state. **Personality is creatively generated or chosen by the user.** It is not an assessment of the person or animal in the picture, and the UI says so ("We made up three personalities. Pick one or write your own.").

---

## 3. Character DNA

Every character has a versioned **Character DNA** document: the single source of truth from which the renderer, behaviour engine, dialogue and shop all read.

| Dimension | Generated attributes | Who decides | Used by |
|---|---|---|---|
| Appearance | family, archetype, species/variant, body parameters, colours, eyes, hair/fur, markings | AI proposal → user edit | Renderer, item compatibility |
| Personality | archetype and traits (curious, playful, shy, adventurous…), on [0,1] | Generated or user-chosen | Behaviour engine, dialogue |
| Signature behaviour | walk style, idle quirk, signature dance, sleeping pose, reaction intensity | Generated from personality, user can swap | Animation layer |
| Voice | tone, pitch, speed, speaking style (a **preset synthetic voice**, never a clone) | Generated, user can change | TTS (when voice is enabled) |
| Interests | music, cooking, reading, exploration… | Generated or chosen | Action utilities, journal |
| Special ability | dancing, drawing, collecting, performing… | Generated | Unlockable activities |
| Background story | origin and fictional identity (2–3 sentences) | Generated, user-editable | Dialogue grounding, profile |

Rules:
- The DNA is **schema-validated**: enumerations and bounded numbers only, plus short free text. It goes into `packages/contracts` as `character_dna.schema.json`, with `dna_version`.
- **Generated by a small LLM** from the creative brief and a seed, so it is reproducible and cheap. The LLM picks from enumerations and writes the name, bio and story.
- **Stable identity:** later edits create a new DNA version, while memory, inventory and the character ID are kept.
- The background story is fiction and is labelled as such. It never claims real events about the user.
- Mapping onto today's code: `appearance.{presets,colors}` holds the appearance block (for example `presets.pattern`, `colors.fur`). `personality.preset` and `personality.traits` hold personality. The other dimensions are new fields.

Example (abridged):
```json
{
  "dna_version": 1,
  "family": "animal", "archetype": "anthro_animal_v1", "species": "cat",
  "appearance": {"colors": {"fur": "#ff8a2b", "accent": "#fff1de"}, "pattern": "stripes",
                 "eyes": {"size": 1.2, "mismatch": 0.15}, "body": {"head_ratio": 0.5}},
  "personality": {"archetype": "curious_explorer", "traits": {"curiosity": 0.9, "playfulness": 0.7, "shyness": 0.2}},
  "signature": {"walk": "bouncy", "idle_quirk": "tail_chase", "dance": "noodle_wiggle", "sleep_pose": "loaf", "reaction_scale": 1.3},
  "voice": {"preset": "bright_small", "pitch": 0.3, "speed": 1.1, "style": "excitable"},
  "interests": ["exploration", "snacks"], "ability": "collecting",
  "name": "Tora", "story": "Tora arrived in a cardboard box labelled FRAGILE and has been exploring ever since."
}
```

---

## 4. Signature behaviour

Visual design attracts users. **Behaviour makes characters memorable.**

| Kind | Examples | How it is built |
|---|---|---|
| Funny habits | chases own tail, sniffs every book, sits in boxes | Idle-quirk clips plus utility bonuses in the behaviour engine |
| Signature dance | noodle wiggle, robot, spin-and-fall | One dance clip per character, chosen from the library |
| Exaggerated reactions | X-eyes when poked too much, jaw drop, flop over | Procedural layers: eyes, brows, squash and stretch |
| Unexpected actions | falls asleep mid-sentence, sneezes and startles itself | Low-probability events in `advance()`, seeded and replayable |
| Playful interaction | high-five, peek-a-boo, wants to be chased | Touch handlers plus short interaction clips |
| Personal hobbies | cooks, paints, collects stickers, plays guitar | Activity items and interests in the utility planner |

**8 personality archetypes (prototype):** Sleepy Foodie, Curious Explorer, Mischief Maker, Shy Artist, Cheerful Performer, Calm Bookworm, Brave Adventurer, Little Collector. Each archetype is a default bundle of traits, walk style, quirk, dance, voice preset and interests. It is a starting point, not a box.

**10 expressions (prototype):** neutral, joy, sadness, surprise, curious, unimpressed (calm), grumpy, sleepy, smug, dizzy. They extend the v0.2 emotion set. The LLM still returns semantic emotions only.

### Business model fit
Besides clothes and furniture we can sell **behaviour content**: dances, expression packs, movement styles, musical instruments and activity packs. The rules from spec §11 still apply:
- Behaviour items are cosmetic or activity content, and the character is equally happy without them.
- No paid affection and no paid "personality fixes".
- Direct prices, preview before buying, durable ownership.
- A purchased dance works on every family whose rig supports it (compatibility metadata, §7).

---

## 5. Generation pipeline

```mermaid
flowchart TD
  IN[Upload: photo or drawing] --> V[Validate: type, size, CSAM hash, minor check, rights ack, strip EXIF]
  V --> X[Feature extraction: VLM to bounded visual JSON]
  X --> B[Brief composer: 3 creative briefs, family + archetype + exaggeration]
  B --> C[Concept art x3: image edit model + TLA style LoRA]
  B --> D[DNA draft x3: small LLM, schema-validated]
  C --> P[Pick + customise UI]
  D --> P
  P --> A{Approach}
  A -->|B: hybrid, default| T[Template fitter: archetype rig + params + textures]
  A -->|A: experimental| G[Image-to-3D + auto-rig: Tripo / Meshy]
  T --> Q[Asset validator + preview renders]
  G --> Q
  Q --> L[Bring to life: character + DNA + starter items]

  classDef own fill:#ffe1ec,stroke:#e0709a
  class B,T,Q,D own
```
Pink nodes are **core proprietary TLA components**: the brief composer, DNA generator, template fitter and validator. The behaviour engine that brings the character to life is proprietary too.

**Approaches to compare (experiment E8):**
- **A, fully generative:** image generation → 3D generation → automatic rigging. Most creative freedom. Risks: rig quality, clothing compatibility, animation retargeting, and per-user cost. Tripo rigs biped, quadruped, hexapod, octopod and (v3) more types. Meshy rigs biped and quadruped, with fewer ready-made quadruped animations.
- **B, hybrid (default):** image generation → standardised 3D template → AI personalisation (parameters, colours, markings, textures, shape variants). Reliable animation and item compatibility. Risk: less variety, so the template must be expressive (the prototype animals show how far parameters go).
- **Neither has been benchmarked in our art style.** Run both on the same inputs before choosing. Until E8 passes, B is the production path and A is research.

---

## 6. Models and technology

| Task | Recommended technology | Notes |
|---|---|---|
| Understand uploaded images | Qwen-VL family or another VLM | Output is bounded JSON (visual features only). Check the licence per model size. |
| Generate character concepts | Qwen-Image-Edit-2511 | Apache-2.0. Improved character consistency, and popular LoRAs built in [F1]. |
| Keep a consistent art style | Custom TLA style LoRA | §8 |
| Experimental 3D | Tripo / Meshy | Approach A only; rigging and animation APIs [F2, F3] |
| Production characters | Blender + Python + standardised templates | Batch-built archetype rigs, validators, export to GLB/VRM |
| Facial expressions | Blendshapes / VRM expressions | Plus procedural eyes, lids and brows (as in the prototype) |
| Body animation | Skeletal animation library | Shared per archetype, with retarget tables between archetypes |
| Real-time rendering | Three.js | Existing client |
| Personality / DNA | Small LLM, structured output | Same provider-neutral gateway as dialogue |
| Autonomous behaviour | TLA Character Engine (`packages/behavior`) | Existing deterministic `advance()` |

---

## 7. Unique characters, universal shop

Appearance is split into layers:

| Layer | Contents | Who makes it |
|---|---|---|
| **Standardised structure** | Body proportions within limits, skeleton, facial rig, clothing slots and sockets, animation compatibility | TLA (templates) |
| **AI-generated individuality** | Facial details, colours, fur patterns, textures, hair, compatible shape variations | AI + user |
| **Commercial items** | Reusable clothing, accessories, furniture, animation and behaviour packs | TLA (catalog) |

### Three body archetypes cover four families
| Archetype | Families | Skeleton | Clothing |
|---|---|---|---|
| `humanoid_v1` | Chibi humans | VRM humanoid bones | Full wardrobe |
| `anthro_animal_v1` | Animal characters | **VRM humanoid bones + extras** (ears, tail, snout) | Full wardrobe with tail/ear cut-outs (item flag) |
| `round_creature_v1` | Fantasy creatures, object characters | Owned simple rig: root, body squash, stubby limbs, face plane | Hats, glasses, accessories, small outfits |

Sharing the humanoid bone set between humans and anthro animals is the key decision. Animations and most skinned clothing then work on both, which roughly doubles the catalog's reach for the same art cost. Round creatures get their own smaller catalog plus everything socket-based (hats, glasses, held items).

**Compatibility rules:** each item lists `compatible_archetypes` (furniture and room items: all). The current code still uses `compatible_family_ids`. The migration is to add the archetype field and derive family compatibility from it. Validation runs every item × archetype × animation in CI (E2).

---

## 8. TLA Character Style Model

**Yes, fine-tune; do not train a foundation model.**

1. Define the art direction and proportions (§1) in a style guide with do and don't sheets.
2. Produce **20–50 original reference designs** across all four families, made by contracted artists with an IP assignment.
3. Expand to a **curated, commercially usable dataset of about 300–1,000 images**: artist variations, renders of our own 3D templates, and AI-assisted variants that humans approve. Track provenance for every image. No scraped art, and nothing in another franchise's style.
4. **Fine-tune a style LoRA** on the image-edit model.
5. **Test against unseen photos** (the E1 set plus drawings and objects).
6. Iterate on style consistency, appeal, and compatibility with our 3D templates (can the template fitter reproduce the concept?).

**Hardware:** an RTX 3090 (24 GB) is at the lower edge for Qwen-Image-class LoRAs. It works with fp8, block swapping and cached text embeddings at about 1024 px [F4], and is slow. Rent 48–80 GB GPUs for rank and resolution sweeps. Track LoRA versions like model versions: a dataset hash, config, eval scores, and the approver.

**IP safety check:** before release, run a similarity search of generated concepts against known franchise characters and our own catalog, and block close matches.

---

## 9. First prototype scope

| Component | Initial scope |
|---|---|
| Input | Human and pet photographs (adults only; user-owned) |
| Output | Three character concepts per photo |
| Visual style | One proprietary art style |
| Body templates | Three (`humanoid_v1`, `anthro_animal_v1`, `round_creature_v1`) |
| Facial expressions | 10 |
| Body animations | 30 |
| Personality archetypes | 8 |
| Purchasable items | 30 (including behaviour items) |
| Environment | One customisable room |
| Interaction | Text, voice (flagged), touch |

This is the **Factory prototype** (a research track). It is larger than the v0.2 P0 alpha in some dimensions (templates, expressions, animations). Spec v0.3 §3 phases it in.

### Already in the repo (2026-12-10)
- `anthro_animal` prototype, procedural and in the TLA look: cat, dog, bunny and bear; googly eyes with darting pupils, lids and brows; toothy mouths; X-eyes and stars after repeated taps; stripes, socks and eye-patch markings; bold palettes; walk, wave, hop, nod, think, laugh and head shake.
- Catalog wearables (tee, hoodie, skirt, straw hat, glasses, sneakers) drawn on animals, which shows the "universal shop" idea across families.
- Pet families in contracts (`pet_cat_v1`, `pet_dog_v1`, `pet_bunny_v1`, `pet_bear_v1`); starter items are equipped by compatibility.
- Dev gallery: `/gallery.html?mode=species|expressions|outfits`.
- **Factory runner** `research/factory/try_factory.py`: input (photo or species plus colours) → features → three briefs → three Character DNA drafts (8 archetypes, names, signature moves, voice presets, stories) → 3D previews on the animal template (`/gallery.html?mode=concepts`). `--hosted` adds VLM extraction (Qwen3-VL-8B) and three Qwen-Image-Edit-2511 concept images through Hugging Face Inference Providers. That mode is untested so far: it needs an account with Inference credits.

- **Parts-GLB avatars** (`apps/web/src/render/partsAvatar.ts`). They load generator output that is built from named primitives and has no skeleton (the Piko dragon and Mochi tabby prototypes, made with trimesh, vertex colours only). The parts are rigged from their names:
  - `head`/`eyeN`/`glintN`/`smileN`/`cheekN`/`earN`/`hornN`/`snout`/`muzzleN` → head with a neck pivot;
  - `armN`+`handN` → shoulder pivots;
  - `legN`+`footN` → hip pivots;
  - `wingN`+`wingmembraneN` → wing pivots;
  - `tailN` → a nested tail chain.

  Index 0/1 is resolved by side (+x/−x). The parts get toon shading and ink outlines, the mood faces, blink, walk, hop squash, wave/nod/think/laugh/shake and dizzy. Preview: `/gallery.html?mode=glb&src=/models/local/a.glb,...`; the GLBs stay local (not committed).

  Generator asks:
  - **Keep this naming.** It is the contract.
  - Export Y-up, +Z front, metres (≈0.6–1.0 m tall).
  - Optionally add an armature or empties at the shoulders, hips, neck and tail root, so the pivots don't have to be guessed.
  - Make the mouth a separate `mouthN` part that can be swapped per expression; a flipped smile reads poorly as a frown.

### Not yet
Photo upload in the app, the hosted concept images (blocked on credits), the DNA schema in contracts, the three-concept reveal, the onboarding picker, round-creature and object templates, signature-behaviour clips, behaviour items, and the LoRA.

---

## 10. Experiments (added to spec §15)
| ID | Question | Gate |
|---|---|---|
| **E1′** "My character, but more interesting" | 60 photos (humans, dogs, cats) plus 20 objects and drawings; 3 concepts each | ≥80% of users pick a concept they rate ≥4/5 for "clearly from my picture" **and** ≥4/5 for "more fun than a filter"; ≥60% create a second character within 7 days (beta) |
| **E8** Approach A vs B | Same 30 inputs through both paths, in our style | Animation pass rate, item compatibility, art-director style score, cost and time per accepted character. B is the default unless A wins on style without losing ≥10% on compatibility. |
| **E9** Style LoRA | Unseen photos, LoRA vs prompt-only | Style consistency ≥4/5 (art-director panel) on ≥85%; the template fitter reproduces ≥80% of concepts acceptably; zero franchise-similarity hits |

---

## Sources (checked 2026-12-10)
- F1 — Qwen-Image-Edit-2511 model card: https://huggingface.co/Qwen/Qwen-Image-Edit-2511 ; https://www.alibabacloud.com/blog/qwen-image-edit-2511-improve-consistency_602762
- F2 — Tripo rigging: https://developers.tripo3d.com/en/models/rig ; https://developers.tripo3d.com/en/docs/animations-rig
- F3 — Meshy rigging: https://docs.meshy.ai/en/api/v2/rigging ; https://www.meshy.ai/tutorials/character-auto-rigging-workflow
- F4 — Qwen-Image LoRA on 24 GB: https://github.com/kohya-ss/musubi-tuner ; https://www.kombitz.com/2025/09/15/how-to-train-a-qwen-image-lora-with-ai-toolkit-with-ai-toolkit/ ; https://www.runcomfy.com/trainer/ai-toolkit/qwen-image-edit-2509-lora-training
