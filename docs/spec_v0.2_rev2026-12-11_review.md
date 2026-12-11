# Review: TLA Living World spec "v0.2" revision of 2026-12-11

> **Outcome:** founder decided D1 (keep EN/JA/VI), D2 (room first, a new room — not the current one), D3 (chibi, "beautiful chibi"). Merged into `TLA_Living_World_Technical_Spec_v0.4.md`.

**Date:** 2026-12-11 | **Input:** `TLA_Living_World_Technical_Spec_v0.2_rev2026-12-11.md` (stored verbatim at the repo root) | **Status:** for founder review

## 0. Filing note

The new file calls itself **v0.2**, but the repository already has a v0.2 (2026-12-10) and a **v0.3** (2026-12-10). The new file builds on **v0.1**, not on v0.3. It was stored under a distinct name so nothing is overwritten. Once the conflicts below are resolved, publish the merged result as **v0.4**.

## 1. Verdict

§§18–22 are the strongest part of the spec series. These sections are sound and should be adopted:

- the asset registry with per-item rights and a lifecycle from quarantine to published;
- the `CharacterDNA` and `EnvironmentDNA` contracts;
- affordance anchors;
- the model registry;
- the A0–A7 gates.

The arithmetic checks out: unit economics, break-even payer rates, the theme cost per accepted asset, and the Meshy credit sum.

Licence statements match what is known:

| Model | Licence status |
|---|---|
| Depth Anything V2 | Small is Apache-2.0; Base, Large and Giant are CC-BY-NC |
| SAM 2.1 | Apache-2.0 |
| Hunyuan3D 2.1 | Territorial licence |
| AniGen | Research-only dependencies |

The cited model IDs exist:

| Model ID | What it is |
|---|---|
| `gpt-image-2.6-sunburst` | OpenAI image model, listed 2026-11-04 |
| `gpt-image-2.5-sunburst` | OpenAI image model |
| `gpt-transcribe` | OpenAI speech-to-text model |
| `Qwen3-VL-4B-Instruct` | Qwen vision-language model |

However, the spec **reverses several decisions the founder made in this project**, and it **drops v0.3 content**. Section 2 needs explicit decisions before the spec becomes normative.

## 2. Conflicts with decisions already made (founder decision required)

| # | New spec says | Earlier founder decision or current build | Recommendation |
|---|---|---|---|
| D1 | P0 languages are EN and JA. VI is "next, subject to quality tests" (§3, §21). | "remember it should support Vietnamese, Japanese, English". v0.3 C1 made all three P0. The app already ships EN, JA and VI (UI, errors, dialogue prompts). | Keep all three as P0. Restore v0.3 §8a. |
| D2 | The P0 environment is a **cozy room**: L1 hybrid 2.5D backdrop plus one L2 room. Futuristic city is one of 10 themes. | "the environment should not be a room. it must look like a open world. futuristic like Cyberpunk game". The neon-city open world is built (`render/city.ts`). | Decide. Option (a): the first L2 template is an **open-world district** with the same contracts (anchors, grid, colliders, `EnvironmentDNA`), and rooms come later. Option (b): accept the room-first plan and keep the city as a theme. The DNA, affordance and solver design works for either. |
| D3 | Family `chibi_biped_v1`: an upright, chibi, animal-like mascot. | The founder said "no use the chibi", "Animal is the character". Later references showed 3D-cartoon **human** girls. Whether characters are animals, humans or both is still open. | Answer animal vs human vs both first. If the answer is "animal", rename the family `mascot_biped_v1` and drop the word "chibi" from the style brief. Proportions are a separate art-direction decision (§19's 12 references). |
| D4 | **No image-to-3D at launch.** Characters are assembled from commissioned modular parts, with a photo feature mapper. | "our app should be able to generate 3D character from customer image. and it should be automatic, not human made". `docs/asset_spec.md` proposed per-customer Meshy/Tripo generation. | The spec still meets the founder's requirement: assembly is automatic per customer, and artists make only the shared parts. It is also lower risk: rig, wardrobe fit and cost are guaranteed. Adopt assembly for P0. Keep image-to-3D as the A6 comparison, not a launch dependency. Update `asset_spec.md` to match. |
| D5 | Concept and attribute models are OpenAI first: `gpt-image-2.6-sunburst` for images and a small OpenAI vision model. Qwen is optional; "user earlier preferred non-Qwen". | The code uses Qwen-Image-Edit on fal (`adapters/character_gen/fal.py`). The fal balance is exhausted. | Fine. The adapter port makes this a configuration change. An OpenAI image adapter needs an OpenAI key and approval for paid test calls. |
| D6 | Avatar budget: ≤ 25k triangles, ≤ 8 MB compressed. Starter scene ≤ 20 MB. | `asset_spec.md`: 15–40k triangles and about 3 MB per customer character, ≤ 15 MB first load, ≤ 30 MB per district. | Take the spec's triangle and material caps, and ≤ 20 MB for the starter scene. An assembled avatar shares parts across users, so 8 MB per user is generous; keep about 3 MB as the goal. Districts still need their own budget (≤ 30 MB, streamed). |

## 3. Content dropped from v0.3 (restore in v0.4)

- **§8a Localization:** address forms per language, Noto fonts, NFC normalization, Vietnamese diacritics, a dialogue eval set per locale.
- **Companion safety layer as P0:**
  - crisis detection and referral, AI disclosure and recurring reminders;
  - NY GBL Art. 47, CA SB 243, EU AI Act Art. 50 and the Vietnam AI Law.

  The new §14 covers disclosure only in general terms. The safety module already implements this (`modules/safety`, `resources.json`).
- **Vietnam market entry:** Decree 13 personal data rules, the G1 licence for server-hosted multiplayer (gating P2 in Vietnam), and a Tokyo vs Singapore latency check.
- **The Changes-from tables.** The new file has no change log. Without one, readers can't tell which v0.3 decisions were deliberately reversed and which were lost.

## 4. Internal inconsistencies and small fixes

1. **Socket names.** §6 names sockets `head`, `neck`, `hand_l`, `hand_r` and `back`, but the §18.3 manifest example uses `head_top`. Pick one set and define it in the contracts package.
2. **Status line.** "concept images and basic procedural placeholders exist" understates the build. A working backbone exists:
   - API with 78 tests: characters, life engine, memory, dialogue, safety, catalog, inventory, commerce sandbox and Stripe adapter, factory, environments, events over WS;
   - a web client with three-vrm and Zustand, already the spec's stack;
   - e2e tests.
3. **Endpoint names.** §22 proposes `POST /v1/rooms/{id}/theme` and the event `room.theme_changed`. The built code uses `PUT /v1/rooms/{id}/environment` and `room.environment_changed`, with idempotent PUT semantics, an ownership check and a default always allowed. Either rename on adoption or record the built names in the spec. PUT with `expected_version` fits the spec's optimistic-lock rule.
4. **Streaming speech-to-text.** §21 names `gpt-transcribe`. OpenAI's own docs point live microphone streams to `gpt-live-transcribe`; `gpt-transcribe` covers files and committed turns. List both and benchmark each.
5. **Weeks vs gates.** The §16 week plan and the §22 "gated, not time promise" order co-exist. The revision policy says §22 wins, so delete or mark §16's table as historical to avoid confusion.
6. **E1 photo mix.** E1 uses 30 human, 15 dog and 15 cat photos, while A2 uses 40 mixed images. Merge them into one corpus so results are comparable.
7. **Image model prices.** Third-party listings for `gpt-image-2.6-sunburst` differ ($5 vs $8 per million input tokens). Take prices only from OpenAI's pricing page at procurement, as §21 already says.

## 5. What this means for the current code

**Already aligned, keep:**
- the modular monolith and ports/adapters;
- Pydantic contracts → JSON schema and OpenAPI;
- `compatible_family_ids`, `license_provenance`, starters and direct prices;
- no virtual currency;
- the deterministic seeded life engine with offline catch-up;
- idempotency keys;
- the environment-as-product catalog slot;
- three-vrm and Zustand in the client;
- the model and asset lock file with SHA-256 checks and a credits screen.

**Changes the spec implies** (not started; each is its own step):

| Area | Change |
|---|---|
| Asset registry | `asset`, `asset_version`, `blob`, `asset_license`, `asset_dependency`, `asset_compatibility` tables, the lifecycle states, and admin import/validate/approve/publish endpoints. This generalizes today's `models.lock.json`. |
| `CharacterDNA` | Replace the procedural sphere animals and the parts-GLB avatar with assembly from registry parts. This needs **the commissioned rig (A1) first**. Until then, the current avatars stay as placeholders. |
| `EnvironmentDNA` | Wrap the existing `EnvironmentDef` (`kind`, `city` preset, `mood`) in the versioned `tla.environment.v1` schema, with anchors, grid bounds and placements. Add affordance anchors and grid A* for walking; today's walk uses radius-and-obstacle clamping. |
| Model gateway | A `ModelGateway.invoke(task, input, budget)` with a run log (model, revision, prompt version, cost, acceptance). Today there is only per-adapter metering. |
| Workers | Redis + RQ for generation jobs. Today factory jobs run in-process. |

**Blocked on the founder:**
- the art commission budget (A1 hero rig);
- the D1–D3 answers;
- an OpenAI or other provider key and approval for paid test runs (A2, A3, A6).

## 6. Suggested order

1. Founder answers D1–D3.
2. Merge into **v0.4**: this revision's §§18–22, plus v0.3's localization, safety and Vietnam sections, plus the D1–D6 outcomes, plus a change log.
3. Build what needs no art or money:
   - the asset registry schema and lifecycle;
   - the `EnvironmentDNA` wrapper around the current city;
   - the layout solver and grid A* (gate A4);
   - the model-run log.
4. In parallel: send the A1 rig commission brief to artists; run A2 and A3 with a funded provider once approved.
