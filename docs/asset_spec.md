# 3D asset specification and model choice

> **Superseded in part by spec v0.4 (2026-12-11, founder decisions):** languages EN/JA/VI are all P0;
> the first environment is a **new art-directed room** (`room.cozy.v1`), not the Kenney room and not the
> neon city (the city stays as a later paid district); the character style is **beautiful chibi**
> (`chibi_biped_v1`), assembled automatically from commissioned modular parts rather than per-customer
> image-to-3D. Avatar budget: ≤ 25k triangles, ≤ 8 MB cap (~3 MB goal); starter room + avatar ≤ 20 MB.
> Where this document differs, `TLA_Living_World_Technical_Spec_v0.4.md` wins.

Status: proposal, 2026-12-11. It brings together the product decisions in
`character_factory.md`, `character_visual_research.md` §7 and `art_direction.md`.
It is written to be sent to vendors and artists, and used for AI model bake-offs.

## 1. What the business requires of every asset

| Business fact | Requirement it creates |
|---|---|
| The world runs in a **phone browser** (WebGL, three.js), and the markets are JP, VN and US, with many mid-range Android phones in VN | Strict budgets (§2): small downloads, few draw calls, compressed textures. Every asset ships as glTF 2.0 binary (`.glb`). |
| **Every customer's character is generated automatically** from their photo, with no human in the loop (decision of 2026-12-10) | The character pipeline must be fully API-driven, finish in minutes, and cost **≤ $3 per character**. It also needs a machine quality gate and a fallback. |
| **One shop sells to all characters** (wearables, props, animations) | Every character shares **one skeleton standard** and the same sockets, so items and animation clips fit any character without a person adjusting them. |
| **Environments are sold** (`env_*` SKUs), with new districts and moods as live-ops content | Districts are built from modular, reusable kits with fixed hook points (spawn, walk area, item anchors). A new mood must not need new geometry. |
| **The brand look**: a 3D cartoon, film-like finish, and a neon open world | One style guide for all assets, with fixed material rules (§3.4), plus a style LoRA so AI output stays on-model. |
| **Customers upload personal photos** in JP (APPI), VN (Decree 13/2023) and the US | Providers must allow commercial use of the output, must not train on our inputs, and must retain data for a known, short time. The photo is deleted after the concept step (already in place). |
| **Selling digital goods** | Every asset carries its licence and provenance (`license_provenance` in the catalog). Nothing may resemble another franchise's IP. |

## 2. Performance budgets (reference device: a mid-range 2021 phone, e.g. iPhone 11 or Galaxy A52)

| Budget | Target | Hard limit |
|---|---|---|
| First download before the world shows | ≤ 8 MB | 15 MB |
| One environment (district) download | ≤ 20 MB | 30 MB |
| Triangles in view | ≤ 300k | 500k |
| Draw calls per frame | ≤ 120 | 200 |
| GPU texture memory | ≤ 150 MB | 250 MB |
| Frame rate | 60 fps on the high tier; 30 fps stable on the low tier (`?fx=low`) | — |

## 3. Characters

### 3.1 Two tiers

| Tier | Who makes it | Volume | Quality bar |
|---|---|---|---|
| **Customer characters** | AI pipeline, automatic | One per customer, in the thousands | "Good mobile game" quality, consistent, never broken |
| **Hero / brand characters** (mascots, NPCs, store art) | 3D artist, with AI drafts allowed | 5–20 | Your reference images. Artist-finished faces, hands and hair. |

### 3.2 Geometry and textures (both tiers)

- **Units and pose:** metres, Y up, +Z forward. The origin sits between the feet on the floor.
  Height is 0.9–1.3 m, and the app normalises it.
- **Triangles:** customer characters 15–40k; hero characters ≤ 60k.
  - LOD1 at about 40%, which the generator or a decimation step can produce.
  - Our quality gate already rejects more than 60k.
- **Materials:** 1 body material, plus optional eyes and hair (at most 3).
- **Textures:** PBR metallic-roughness.
  - Maps: base colour, normal, and ORM (occlusion, roughness, metalness).
  - 1024² for customer characters; 2048² for hero characters.
  - Shipped as KTX2 (Basis Universal).
- **No lighting baked into the albedo:** no painted-on shadows or highlights. The app lights everything itself.
- **Size:** about 3 MB per GLB, including textures.

### 3.3 Rig, animation and face

- **Skeleton:** the VRM 1.0 humanoid bone set for every biped (humans and the upright anthro
  animals), plus optional extra bones: `ears_L/R`, `tail_01..04` and `snout`. Round creatures use the
  small `round_creature_v1` rig (`character_factory.md` §7).
  - Auto-riggers output their own bone names. A **retarget table** maps them to this standard in the
    pipeline.
- **Clip library (shared, made once by an animator or bought):**
  - Locomotion: idle ×2, walk, run, sit, sleep.
  - Gestures: wave, nod, head shake, think, laugh, hop.
  - Expressions: dizzy, eat, read, dance ×2.
  - All clips are authored on the standard skeleton.
- **Face:** either of two options.
  - **(a) Face sprites:** 8 expression images projected as a decal. This is already built
    (`generatedAvatar.ts`) and is the right choice for AI characters, whose generated meshes cannot
    emote.
  - **(b) Blendshapes:** joy, sad, surprise, angry, blink L/R, and the aa/ih/ou/ee/oh visemes.
    Required for hero characters.
- **Sockets** (empty nodes, or bones we derive): `head_top`, `eyes`, `neck`, `back`, `hand_L`,
  `hand_R`. Shop items attach to these.

### 3.4 Style and material rules

- Skin and fur: roughness 0.55–0.8, metalness 0.
- Eyes: glossy, roughness 0.1, with a catchlight.
- Neon or emissive parts: colour above 1.0, so they bloom.
- Palette: saturated but soft. Avoid pure black (#000) and pure white (#fff) on large areas.
- Proportions: head 0.35–0.5 of body height for the cartoon look. Large readable silhouettes;
  no detail thinner than 1 cm at 1 m height, because it flickers on phones.

## 4. Shop items

- **Wearables:**
  - Skinned to the standard skeleton, or rigid and attached to a socket.
  - One fit per archetype (`humanoid_v1`, `anthro_animal_v1`, `round_creature_v1`).
  - ≤ 8k triangles; 512² textures.
  - Hide masks (`hides: ["ears", "tail"]`) so items do not clip through bodies.
- **Props and furniture:** ≤ 5k triangles; 512² textures; a footprint radius; affordances
  (sit, sleep, read, play) with an interaction anchor node.
- **Test:** every item × archetype × clip combination is rendered in CI (experiment E2) before it
  goes on sale.

## 5. Environments (districts)

| Layer | Distance from camera | Spec | Source |
|---|---|---|---|
| **Hero street** | 0–30 m | Modular storefront and facade kit on a 1 m grid, with 20–60 detailed props (carts, vending machines, scooters, signs). Each piece ≤ 5k triangles. Shared 2048² trim-sheet and atlas textures. Emissive neon on separate meshes. | Artist or bought kit; AI for props |
| **Mid city** | 30–150 m | Simple building shells, ≤ 500 triangles each, with emissive window atlases. Instanced or merged into ≤ 10 draw calls. | Procedural (current code) or kit |
| **Skyline** | > 150 m | Billboard cards or a looping video backdrop | Image or video model |
| **Mood** | — | Lights, fog, sky, weather and post settings as data (`ENVIRONMENTS[sku].mood`) | Code |

- **Hook points** (named empties in the district GLB): `spawn`, `walk_area` (polygon), `item_anchor_*`
  for the character's furniture, `camera_start`.
- **Lighting:** baked lightmaps or AO for static geometry where possible (cheaper than real-time
  shadows), with real-time shadows only around the character.
- **Delivery:** one GLB per district (Draco or meshopt compression, KTX2 textures), plus a
  thumbnail and a 10-second preview video for the shop.

## 6. Which models can do which job (state at 2026-12; confirm in the bake-off)

| Job | Recommended | Alternatives | Notes |
|---|---|---|---|
| **Photo → on-style concept** (full body, A-pose, plain background) | **Qwen-Image-Edit-2511 + TLA style LoRA** (Apache-2.0, can be self-hosted) | GPT-image or Gemini image editing (closed, per-call fees) | The LoRA is what makes every character on-brand. Quality depends mostly on this step. |
| **Concept → textured, rigged 3D character** | **Meshy 7.x** (textured + rig + animation in one API; supports quadrupeds) and **Tripo P2.0 / H3.x** (clean quad topology, auto-rig, low-poly mode) | Hunyuan3D 3.x (strong geometry, but its licence excludes some territories, so check before use); TRELLIS.2 (MIT, self-host, no rig: lowest cost at volume); Rodin (not evaluated yet) | Run a **bake-off on 20 fixed photos**: score on-model likeness, face cleanliness, limb separation, triangles, texture sharpness, rig quality, cost and latency. Route per family if needed. Price of record: Meshy textured + rig + animation is listed at about $1.52 per model on fal. |
| **Rigging**, if the mesh model doesn't rig | Meshy or Tripo rig endpoints | UniRig (open, self-host) | Always retarget to the standard skeleton (§3.3). |
| **Expression sheet** (face sprites) | The same image-edit model and LoRA | — | Already in the pipeline (8 expressions). |
| **Props and street dressing** | **Tripo** (P2.0 low-poly / smart mesh) or **Meshy**, from concept images | — | Batch 30–60 props per district from one style sheet so they match. An artist spends about 10 minutes per prop on decimation and cleanup. |
| **Buildings, modular facade kits** | **Artist or bought kit** | AI for single landmark pieces only | Current AI makes single objects, not modular, tileable architecture. |
| **Neon sign art, posters, textures** | Image model (Qwen-Image for text, including CJK) | — | Check Vietnamese diacritics and Japanese glyphs by eye. |
| **Skyline backdrop, shop previews, trailers** | **Seedance 2.x** (video) | Other video models | Not for anything interactive. |
| **Quality gate** (turntable frames → score) | A VLM with a fixed rubric | — | Automatic retry, then fall back to a template. |

**What AI cannot yet do to this bar:** hero-quality faces, hands and hair; modular architecture
kits; and animation clips. Plan human work for these three. Everything per customer stays automatic.

## 7. Provider requirements (put these in the contract)

- Commercial use of outputs, with no attribution required. Free plans often exclude this
  (reported for Tripo's free plan).
- Inputs are not used for training. Retention of inputs and outputs is stated and short (≤ 30 days).
  The provider's data-processing region is acceptable under APPI and Decree 13.
- An API with async jobs, webhooks, an SLA, and rate limits that fit launch volume.
- A price per call, stable for 6 months, or a committed-use discount.
- Model versions pinned. A provider changing its model must not silently change our look.

## 8. Next steps

1. **Bake-off (about $50–100):** 20 photos × 2 mesh providers (Meshy, Tripo), plus TRELLIS.2 as the
   self-host baseline. Use the current runner (`research/factory/auto3d.py`) and score with the rubric
   in §6.
2. **Commission the shared assets:** the style guide and 20–50 reference designs (to train the LoRA),
   the standard skeleton and clip library, one hero-street kit for the neon district, and 2–3 hero
   characters.
3. **Train the style LoRA** (`character_factory.md` §8), then repeat the bake-off with it.
4. **Lock the provider contract** (§7) for the winner.
