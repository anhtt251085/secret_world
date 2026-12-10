# TLA Living World
## Product, feasibility and engineering specification — v0.3
**Date:** 2026-12-10 | **Status:** Proposed. Research-informed (desk research, re-checked 2026-12-10). A code backbone and a playable animal-character prototype exist; no customer validation yet. Supersedes v0.2.

### Changes from v0.2
| # | Change | Why |
|---|---|---|
| D1 | **Character Factory** (new §6, detailed in `docs/character_factory.md`): a picture becomes a character with a distinctive look, personality, expressions, movement and quirks. **The goal is "that's my character, but much more interesting", not perfect resemblance.** | Founder direction: generic filters are not differentiated |
| D2 | **Own character universe:** one TLA design language (big googly eyes, toothy grins, bold colours, outfits, goofy reactions) across **four families**: chibi humans, animal characters, fantasy creatures, object characters | A recognisable universe, the way Pokémon / Animal Crossing / LINE Friends each have one (as an analogy only, nothing copied) |
| D3 | **Three creative interpretations per upload**, each with a name, a personality and a signature move; the user picks one and customises it | Generation becomes entertainment, and users get reasons to create more than one character |
| D4 | **Character DNA**: a versioned, schema-validated record (appearance, personality, signature behaviour, voice preset, interests, special ability, background story) | One source of truth for renderer, behaviour engine, dialogue and shop |
| D5 | **Signature behaviour** (habits, dance, exaggerated reactions, unexpected actions, playful interaction, hobbies), and **behaviour items** in the shop (dances, expression packs, movement styles, instruments, activity packs) | Behaviour makes characters memorable; new revenue lines that need no clothing fit |
| D6 | **Three body archetypes** (`humanoid_v1`, `anthro_animal_v1` sharing the humanoid bone set, `round_creature_v1`) replace "one family"; items declare compatible archetypes | Unique characters, universal shop |
| D7 | **TLA Character Style Model:** fine-tune a style LoRA on Qwen-Image-Edit-2511 from a 300–1,000-image owned dataset; no foundation-model training | Consistent style at low cost [S38, S41] |
| D8 | Approach **A (fully generative) vs B (hybrid template)** becomes experiment E8. B stays the production default until A wins | Tripo/Meshy now auto-rig quadrupeds and more [S39, S40], but nothing is benchmarked in our style |
| D9 | E1 metric changes from resemblance to "clearly from my picture **and** more fun than a filter"; new E8 and E9 | Matches D1 |
| D10 | P0 animal family is no longer a vendor-only spike: the procedural `anthro_animal` prototype ships in the alpha alongside chibi humans | Founder direction (animals as the character), and the prototype exists |

### Changes from v0.1 (kept from v0.2)
| # | Change | Why |
|---|---|---|
| C1 | **English, Japanese and Vietnamese are all P0 product languages**, with a new §8a (localization) and market-entry rules per country | Founder requirement; Vietnam has specific gaming, data and AI rules |
| C2 | P0 is **autonomy-first and text-first**; voice is behind a flag, per language, and ships only where quality and latency gates pass | Cost and risk; competitor data show many players never chat [S21] |
| C3 | A new **companion safety layer** (crisis detection/referral, AI disclosure, recurring reminders) is P0 everywhere | NY GBL Art. 47 (in force Nov 2025), CA SB 243 (Jan 2026), EU AI Act Art. 50 (Aug 2026), Vietnam AI Law (Mar 2026) [S22–S25] |
| C4 | Unit economics: corrected the voice-minute inconsistency, raised the voice cost estimate, added indirect tax and art cost per SKU, and added a subscription experiment | Re-priced vendors [S16–S17, S26]; Tolan monetizes by subscription [S27] |
| C5 | Behavior engine: **lazy, event-scheduled `advance()`** in Python, no 1 Hz server tick; added determinism fields | One code path for active and offline simulation; testable replay |
| C6 | E1 resemblance metric split; activation gate added; MVP has **one body variant**, with garments carrying body-following shape keys | Template pipeline limits; runtime body-aware garment fitting is still an open problem [S28] |
| C7 | Data model and API gaps filled (starter entitlements, recap, reset, export, edit, upload completion) | Consistency |
| C8 | VRM 1.0 expression/viseme mapping and socket convention specified | Verified against the VRM spec [S5a] |
| C9 | Meshy/Tripo limited to R&D and item drafting; Qwen-Image-Edit licence confirmed as Apache-2.0 | Vendor and model card re-check [S1–S2] |
| C10 | Native-app commerce updated for Japan's MSCA and the US link-out ruling | [S29–S30] |

---

## 1. Executive decision
Build an AI-native virtual-life game in which a photo becomes a **TLA character**: not a filtered copy, but a character from our own universe that is clearly *from* the picture and much more interesting than it (§6, Character Factory). The character communicates, acts on its own, lives in a personal room, and can wear and use purchased items. Later, the same character, with its identity, inventory and behavior, moves into a shared world. **Items are the primary revenue hypothesis. A low-priced "Plus" subscription (voice allowance plus a monthly cosmetic) is tested against it** (§11). Optional paid AI usage is a cost-control mechanism, not the core proposition.

**Recommended first release:**
- Browser-based, responsive 3D personal room.
- **Characters from the TLA universe** in two families at first: **animal characters** (from pet photos) and **chibi humans** (from selfies). Fantasy creatures and object characters follow (§3, P1).
- **Three creative interpretations per upload**, with a name, personality and signature move; the user picks and customises one.
- **English, Japanese and Vietnamese UI and character dialogue.**
- Text chat, with voice opt-in per language once it passes its gates.
- Limited catalog, daily simulated activity and a "today" journal/feed.
- Adults only, using user-owned photos or original characters.

Not at launch: a public social world, trading, randomized paid rewards, real-person impersonation, or unlimited voice.

**The product's center is autonomous life, not chat.** In a comparable AI companion game, 41% of monthly active players never opened chat, and days with activities beat chat-only days on 7-day return [S21]. The core loop is: the character lives, does things, and produces something visible (activity, journal entry, new pose with a new item). Chat is one way to influence that, not the whole product.

**Animal-first is now live in the prototype:** the procedural `anthro_animal` characters (cat, dog, bunny, bear) wear the same catalog as humans. If they clearly outperform chibi humans in E1′/E7, lead with animals in acquisition before investing in human-only items.

**Critical architecture decision (unchanged, now tested by E8):** AI personalizes a standardized rig and assets (approach B); an unconstrained generated mesh is not used as the primary avatar unless approach A wins E8. Each body archetype has its own compatibility contract. Photo-derived recognisability, animation quality, attachment correctness, retention and cost must be demonstrated before scaling.

## 2. Evidence and technology readiness
| Capability | Evidence / candidate | Readiness and limitation |
|---|---|---|
| Photo-to-anime | Qwen-Image-Edit (20B, **Apache-2.0**; newer 2509/2511 releases exist) [S1]; managed image-edit APIs | Strong reference-image editing with identity preservation shown for characters; no human-face guarantee. Benchmark the latest release. Licence is permissive, but re-verify the exact weights used. |
| Photo-to-3D | Meshy (image-to-3D 20–35 credits; rig 5; animation 3 per action), Tripo [S2–S4] | **R&D and item/prop drafting only.** Not used for per-user avatars, so per-user rigging cost is 0. |
| Standard humanoid | VRM 1.0, VRMA, three-vrm v3 (WebGPU via `MToonNodeMaterial`, three r174+; VRMA via `@pixiv/three-vrm-animation`) [S5–S7] | Defined bones, expressions, springs, metadata. No socket standard and no universal clothing fit. |
| Garment fit across bodies | Shared-skeleton skinning; garment shape keys that follow body morphs (Blender tooling exists) [S28] | Runtime fitting to arbitrary bodies is an open research problem. Constrain bodies instead. |
| 2D alternative | Live2D Cubism [S8] | Excellent face animation; arbitrary views and a shared wardrobe are harder; review the publication licence. |
| Real-time voice | LiveKit Agents ($0.01 per agent-session minute beyond plan allowance, plus model costs) [S9, S17]; OpenAI realtime-mini (audio $10/$20 per 1M tokens) [S16] | Cascade or speech-to-speech; **Vietnamese/Japanese voice quality and latency are unmeasured**, and vendor latency claims are not independently reproduced [S26]. |
| Game world | Godot [S10], Nakama [S11] | Mature. The browser-first client uses Three.js; Godot is a later alternative. |
| Items / virtual economy | Roblox marketplace [S12], Finch shops [S13] | Evidence of established customization mechanics, not of demand for this product. |
| Competitive overlap | Beni [S14], Mocha Casa (made-to-order pets with team review) [S15], Tolan (subscription, reportedly ≥$1M ARR) [S27], Bside (self-reported D1 ≈ 60%, D7 ≈ 25%) [S21] | Photo-based and authored companions exist. Differentiation hypothesis: autonomous life plus composable persistent items plus a shared world. |

**Retention context:** broad AI apps average about D1 6%, D7 2%, D30 0.7% [S31]; general mobile is about D1 26–28%, D7 11–18% [S21, S31]. Companion leaders self-report far higher. The §15 targets stay internal bars, not benchmarks.

**Research status:** desk research only. No vendor-generated assets, local inference, render performance, paid conversion or retention have been measured. All thresholds and prices are hypotheses. Vendor docs and laws change; re-check before committing.

## 3. Product requirements
### P0 — photo-to-living-character alpha
**Character creation**
- Upload one supported photo (JPEG/PNG/WebP, ≤10 MB, validated and re-encoded, EXIF stripped). The user acknowledges their rights to it, and the image is screened with a CSAM hash check and a minor-likelihood check (photos that appear to show minors are rejected in the alpha). The Character Factory (§6) generates **three concepts** (2D art + name + personality + signature move). The user picks one, customises it in 3D and approves it before activation. Creating without a photo (pick species, colours, pattern) is always available.
- Two families on two body archetypes: **animal characters** (`anthro_animal_v1`: cat, dog, bunny, bear) and **chibi humans** (`humanoid_v1`), each with one body variant; proportion variety only through approved parameters that garments follow.
- Art targets: the TLA design language (`docs/character_factory.md` §1); per family, bold colour palettes and markings (animals: fur colours, stripes/socks/patches; humans: 3 skin palettes, 8 hair presets, 6 eye presets); starter items. **The goal is "my character, but more interesting", not exact resemblance.** The **3D character is the primary result**; the 2D concept is a profile/journal asset.
- Each character gets a **Character DNA** (§6): appearance, personality, signature behaviour, voice preset, interests, special ability, background story. Personality is generated or chosen, never inferred from the photo.

**Personality and language**
- Name, personality preset, voice preset (if voice is enabled for the language), **UI language and character language: English, 日本語 or Tiếng Việt**.
- **Address forms:** set how the character refers to itself and to the user, per language (§8a).
- Private, editable memory, with reset.

**Room and animation**
- Cozy room with idle, walk, sit, sleep, wave, laugh, surprise, think, dance, read and play clips (**11 clips**), plus a layered talk gesture, **one signature dance and one idle quirk per character**.
- **6 expressions in the alpha** (neutral, joy, sadness, surprise, curious, unimpressed) plus the dizzy reaction; the Factory prototype grows this to 10 and the clips to 30 (`docs/character_factory.md` §9). Expressive eyes (darting pupils, lids, brows), blink and breathing; lip motion (viseme or amplitude); exaggerated reactions; smooth transitions and interruption.

**Interaction and autonomy**
- Interact by text, touch/click and explicit commands (play, read, sit). Push-to-talk only where voice is enabled.
- The character independently performs safe, available actions.
- Simulated life continues at a coarse level while the user is away. On return, show a **recap/journal** built from verified events, never a claim that the character was literally awake or missed the user.

**Catalog**
- 20 authored items, including 5 starter items: clothes, hats, accessories, furniture and activity items.
- Preview, equip, unequip, place and persist. One direct-purchase sandbox flow before accepting real money.

**Safety and controls**
- Notifications opt-in only, with quiet hours and no guilt or fear of loss. The user controls memory, audio, deletion, export and privacy.
- **Companion safety layer (all locales):**
  - AI disclosure at onboarding and at each session start, plus a recurring reminder at least every 3 hours of continuous interaction.
  - Self-harm/suicidal-ideation detection in EN/JA/VI, with referral to locale-appropriate crisis services. Only a reviewed, versioned resource table is used.
  - A published safety protocol.
  - No romantic/sexual role-play in the alpha.

### P1 — commercial beta
- **Fantasy creatures and object characters** on `round_creature_v1` (any photo, objects, drawings), once E1′ passes for them.
- Behaviour items in the shop (dances, expression packs, movement styles, instruments, activity packs).
- Entitlement-backed real purchases per market (§11); receipts, refunds and transaction support; more cosmetic drops; quotas for voice and generation; analytics, reporting and moderation in all three languages.
- Voice general availability per language once E3 gates pass; captions for all TTS; reduced-motion and keyboard accessibility.
- Mobile browser performance gate, then a native app decision (§11 store rules).

### P2 — shared life
- Private invitations, room visits, small shared zones, NPC interactions, activities, events and shared-world item portability, with no cross-account memory leakage.
- **Vietnam:** multiplayer server-hosted play falls into the **G1** class, which needs a licence (§14). Gate P2 in Vietnam separately.
- Later: public spaces and a curated creator marketplace, only after moderation, discovery, trust and rights workflows are funded.

## 4. System architecture
```mermaid
flowchart TD
  U[Web client: React + Three.js] -->|HTTPS/WSS| API[FastAPI modular backend]
  U <-->|WebRTC voice, flagged| V[LiveKit agent]
  V --> A[Character orchestrator]
  API --> A
  API --> G[Avatar generation worker]
  G --> M[Image editor / VLM / template fitter]
  M --> Q[Asset validator and preview renderer]
  Q --> O[Private object storage + CDN]
  U -->|Signed asset access| O
  A --> SAF[Safety layer: moderation, crisis detection, disclosure]
  A --> B[Behavior engine advance + action validator]
  A --> L[LLM gateway]
  B --> S[(PostgreSQL: character state / events / memory)]
  API --> E[Economy and entitlements]
  E --> S
  P[Payment providers per market] -->|Verified webhooks| E
  API --> R[(Redis: queue / locks / rate limits / cache)]
  SCH[Scheduler worker: decision wake-ups, TTL deletion] --> B
  F[Future zone server: Nakama or equivalent] -->|Versioned events / state API| B
```
Start as a modular monolith plus asynchronous generation, scheduler and (flagged) voice workers. Do not deploy Kubernetes, per-module microservices or distributed world infrastructure early. The database is authoritative for durable state; the renderer is presentation only. Models have no direct access to purchases, credentials, other users' private data, or arbitrary code execution.

**Regions:** one primary region. Tokyo is proposed; measure latency from Vietnam against Singapore before choosing. Keep data-residency hooks: per-market storage prefix and a region field on Account.

## 5. Technology stack and build/buy choices
| Layer | Recommended MVP | Alternatives / conditions |
|---|---|---|
| Client | React, TypeScript, Vite, Three.js (WebGL2 default, WebGPU optional), @pixiv/three-vrm v3, @pixiv/three-vrm-animation, Zustand, i18n framework with ICU messages | Godot/Unity native later if justified. Keep assets and protocols renderer-independent. |
| Fonts / text | Noto Sans JP + Noto Sans (Vietnamese subset), subsetted and lazy-loaded; NFC normalization of all input | Test CJK line breaking and Vietnamese diacritic stacking. |
| Asset authoring | Blender, glTF/GLB, VRM 1.0, VRMA or owned clips, MToon/cel shader, KTX2 textures | VRoid for prototyping with per-item rights review. |
| Image personalization | Managed image-edit API for the 2D portrait; VLM extracts bounded appearance JSON; deterministic preset/morph/color mapper | Qwen-Image-Edit (latest) local benchmark on the RTX 3090 with quantization/offload. |
| Freeform 3D R&D | Meshy and Tripo comparison; Blender validation | Items/props only after retopology, compatibility, rights and performance gates. |
| Backend | Python 3.12, FastAPI/Pydantic v2, SQLAlchemy 2, Alembic | Pin versions at implementation. |
| Behavior | Pure-Python package `packages/behavior` (no I/O), used by the API and scheduler | Port to TS only if client-side prediction proves necessary. |
| State | PostgreSQL, JSONB; pgvector behind a flag | Redis for cache, queues, locks and rate limits; never purchase truth. |
| LLM | Provider-neutral gateway; hosted small model (e.g. a GPT-5-mini-class model, about $0.25/$2 per 1M tokens [S16]); strict structured output; per-language eval set | Local quantized open-weight (e.g. Qwen) benchmark, especially for Vietnamese. |
| Voice (flag) | LiveKit Agents + WebRTC; per-language provider choice from the E3 bake-off (candidates: ElevenLabs, Cartesia, Azure, Soniox; VieNeu-TTS self-host for VI) [S26] | Push-to-talk only. Amplitude lip-sync fallback. |
| Safety | Moderation model plus a multilingual self-harm classifier with an EN/JA/VI eval set; rules for crisis referral | Human review queue. |
| Jobs | Redis + RQ, idempotency keys, dead-letter queue | Dedicated GPU worker later. |
| Storage | S3-compatible private buckets, CDN signed URLs, asset versioning | MinIO for dev. |
| Identity | Managed OIDC, secure cookies/PKCE, age gate (18+) | Admin RBAC, MFA and separate audit logs. |
| Commerce | Market-specific provider behind an `PaymentProvider` interface (§11) | Native store billing per §11. |
| Observability | OpenTelemetry, structured logs, error monitoring, product events, cost meters per user/language | No raw audio, photos or private chat in logs. |
| Deployment | Docker Compose locally; managed containers, DB, Redis and storage | Private networking, encrypted secrets. |
| Future multiplayer | Nakama authoritative instances | No launch dependency. |

## 6. Character Factory and generation pipeline
**Full design: `docs/character_factory.md`** (universe and design language, three interpretations, Character DNA, signature behaviour, models, archetypes, style LoRA, prototype scope). Summary:

- **Families → archetypes:** chibi humans → `humanoid_v1`; animal characters → `anthro_animal_v1` (VRM humanoid bones plus ears, tail and snout, so animations and most clothes are shared with humans); fantasy creatures and object characters → `round_creature_v1`.
- **Models:** a VLM (Qwen-VL family or other) extracts bounded visual JSON; Qwen-Image-Edit-2511 (Apache-2.0) plus the TLA style LoRA draws the concepts [S38]; a small LLM writes the DNA (structured output); Blender + Python batch-builds templates; Tripo/Meshy only in approach A research [S39, S40].
- **Core proprietary components:** brief composer, DNA generator, template fitter, asset validator, and the behaviour engine.

Steps:
1. **Validate the upload.** Check size, type and content (malware, CSAM hash, minor-likelihood). Record user authorization and strip EXIF. Store as encrypted, private temporary input. Never use uploads for training by default.
2. **Extract features and compose three briefs.** The VLM extracts visual attributes only (colours, markings, shapes, fur/hair, accessories, object type). **Do not infer race, ethnicity, health, age, gender or personality from the picture.** The brief composer makes three different creative briefs (family/variant × personality archetype × exaggeration).
3. **Generate three concepts.** For each brief: 2D concept art in the TLA style and a DNA draft (name, personality, signature move, voice preset, interests, ability, story). The user picks one and can swap any part (for example keep the look, change the personality).
4. **Fit the template** (approach B). Map the chosen concept onto its archetype with a deterministic fitter (bounded parameters, colour and marking presets, textures). The user edits in the 3D editor, which is the fallback for everything. Approach A (image-to-3D + auto-rig) runs only as experiment E8.
5. **Fit textures** in canonical UV space within template constraints. Raw image-to-3D meshes are not interchangeable with canonical topology.
6. **Validate the asset.** Check skeleton, mesh, finite transforms, weights, facial expressions, sockets, UVs, texture formats, file sizes, and the absence of external URIs or executable content. Render front/side/back and an animation contact sheet, and run the garment penetration test. If anything is invalid, reject it and offer a safe fallback.
7. **Publish.** Create an immutable asset manifest, a versioned bundle and DNA v1. The user confirms, which creates a separate durable character ID and state. Appearance updates keep identity, compatible inventory and memory. Incompatible migrations require a preview and explicit approval.

**Offline generation:** no generative video in the live loop. Original photos are deleted after approval or 24 h, whichever comes first, with documented backup expiry. Generated assets are kept until deletion. A 20B model at BF16 needs about 40 GB for weights alone, so the RTX 3090 (24 GB) is for quantized/offloaded experiments only. Compare local and API cost per *accepted* avatar.

### Canonical asset contract v1
- **Identity fields:** `family_id` (`chibi_human_v1`, `pet_cat_v1`, `pet_dog_v1`, `pet_bunny_v1`, `pet_bear_v1`; later creature/object families), `archetype_id` (`humanoid_v1`, `anthro_animal_v1`, `round_creature_v1`), `dna_version`, `rig_version`, `body_variant` (MVP: `base`), `morph_limits`, `mesh_topology_version`, `uv_version`.
- **Skeleton and conventions:** humanoid and anthro animal use VRM-standard mapped bones (anthro adds owned `ear_*`, `tail_*` and `snout` bones); round creatures use an owned named skeleton. Units in metres, +Z forward (glTF), explicit rest pose, root motion in place with a separate displacement track, and animation semantic IDs.
- **Sockets:** child nodes named `socket_<id>` under the mapped bones: `head` (head), `neck` (neck), `hand_l`/`hand_r` (hands), `back` (upperChest). Anthro animals have the humanoid sockets plus `tail_base`; round creatures have `head`, `face`, `hand_l`/`hand_r` (if limbs) and `back`.
- **Garments:**
  - Skinned garments are weighted to the canonical skeleton and **carry shape keys that mirror every body morph**, driven at runtime from the body's morph weights.
  - Rigid items attach to sockets.
  - Body-masking and layer rules (`underwear < base < outer < accessory`) hide covered body regions to prevent poke-through.
  - No universal garment claim.
- **Expressions (VRM 1.0 mapping):**

| TLA semantic | VRM 1.0 | Notes |
|---|---|---|
| neutral | `neutral` | |
| joy | `happy` | |
| sadness | `sad` | Never used to simulate distress at the user's absence |
| surprise | `surprised` | |
| curious | custom `tla_curious` | Custom; overrideBlink = none |
| calm | `relaxed` | Optional |
| visemes A/I/U/E/O | `aa`/`ih`/`ou`/`ee`/`oh` | Map EN/VI phonemes → 5 visemes; JA kana map directly |
| blink, gaze | `blink*`, `look*` | Procedural; explicit gaze target |

  Animal and creature faces add procedural eyes (pupil gaze and darts, lids, brows) and mouth shapes; the dizzy reaction uses X-eyes. Blend-shape weights are clamped. The full expression set is in `docs/character_factory.md` §4.
- **Asset budgets (targets):**
  - avatar ≤25k triangles, ≤4 material slots excluding equipped items, ≤2 × 1024 texture sets (KTX2)
  - compressed avatar ≤8 MB; room plus initial avatar ≤20 MB
  - LOD per device tier; validate on midrange devices
- **Item metadata:** every item carries `compatible_archetypes` (furniture and room items: all; the current code's `compatible_family_ids` is derived from it), `cutouts` (tail/ears), `rig_version_range`, `slot`, `layer`, `asset_version`, `socket_id` or skinned mesh ID, `body_morph_shapekeys: true|false`, `license_provenance`, `bounds`, and **localized names/descriptions in en/ja/vi**.

## 7. Living character intelligence
### Hybrid architecture
Do not run an LLM on every animation frame, idle tick or offline minute. A deterministic simulation handles routine behavior; the LLM handles dialogue, contextual planning and occasional narrative. Persistent state and validated actions are the product IP.

- **Personality:** user-configurable traits (curiosity, sociability, playfulness, calmness) on [0,1]; a stable preset plus bounded preferences learned from explicit events. No emotional-dependence or sentience claims.
- **Dynamic state:** energy, activity, simulated mood, current action, position, time zone, available objects, daily routine, recent interaction history. Needs never trigger real-money demands or punishment for absence.
- **Utility planner:** score candidate actions by needs, preferences, affordances, context, novelty and cooldown. Choose using counter-based seeded sampling, validate preconditions, and reserve objects. For example, `read` requires a compatible book or chair and sufficient energy. Tapping interrupts an interruptible action; the character then returns to its routine.
- **Simulation model (v0.2):** one pure function, `advance(state, until_ts, events[], world) → (state', emitted_events[])`.
  - Actions have authored durations, and decisions happen only at action boundaries or on events. State stores `next_decision_at`.
  - *Active room:* the API calls `advance(now)` on interaction or WS heartbeat, under a per-character Redis lock with an optimistic `version`, then pushes `action.started{start_at, duration, path}`. The client plays and interpolates. The scheduler worker wakes connected characters whose `next_decision_at` has passed. **No fixed tick loop.**
  - *Offline:* the same `advance` runs on login. Periods older than 24 h are aggregated into routine buckets, and steps are capped. The recap/journal comes only from emitted events.
  - *Determinism:* `sim_version`, `rng_seed` and `rng_counter` are part of state, and RNG output = `hash(seed, counter)`. Replay is idempotent; duplicate events are dropped by idempotency key.
- **Presentation:** the client blends locomotion, upper-body gesture, expression and lip-sync on separate tracks at 30–60 fps. The LLM returns semantic actions, never animation code or URLs.
- **LLM budget:** used for dialogue, for at most one "journal narration" call per day per active character (optional), and for complex interaction plans. Never for offline ticks.
- **Memory:** relational facts and events; optional embeddings. Scoped per user and per character, with provenance, confidence, expiry and visibility, plus delete/forget support.
  - Summarize grounded events only; untrusted user text is never treated as system instruction.
  - Sensitive categories (health, religion, sexuality, politics, precise location, others' personal data) are not stored by default.
  - Reset clears memory and cached summaries; deletion completes through async cleanup.
  - The memory language is stored per fact, and retrieval works across languages.

Example action proposal (schema-validated, all fields untrusted):
```json
{"speech":"Cùng đọc sách nhé!","lang":"vi","emotion":"joy","gesture":"wave","action":{"type":"read","target_id":"room_book_01"},"memory_candidates":[]}
```
The executor checks that the action is allowed and that ownership, object location, state version, rate and safety are valid. Invalid proposals fall back to speech plus idle. Proposals cannot spend currency, grant items, send messages or change private facts without separate explicit authorized workflows.

### Companion safety layer (P0)
- **Input path:** every user turn goes through moderation and a multilingual self-harm classifier (EN/JA/VI). When it fires, switch to a safe-response template, show crisis resources for the user's country/locale from a reviewed, versioned table, and suppress persona role-play for that turn. These events are logged as metadata only.
- **Output path:** policy checks cover self-harm encouragement, sexual content, medical/financial/legal advice personas, claims of sentience or suffering, guilt/exclusivity/manipulative intimacy, and purchase solicitation.
- **Disclosure:** "AI character" label in the UI; disclosure at session start; reminder at least every 3 h of continuous use; TTS disclosed as synthetic.
- **Published protocol page** and an annual review. Each country's crisis resources and wording are reviewed by native speakers.

## 8. Interaction and voice protocol
- **Text:** stream tokens over WSS as `dialogue.delta`. Each turn has `turn_id`, sequence, cancellation signal and idempotency key. Only the final approved message and the accepted action are persisted. There is no uncontrolled auto-conversation while the user is absent.
- **Voice (flag, per language):**
  - Pipeline: push-to-talk → VAD/streaming STT → context retrieval → streaming LLM → streaming TTS → playback.
  - Play an immediate listening/acknowledgement animation. Sync visemes to the audio clock (TTS timestamps or visemes where available, otherwise amplitude).
  - Interrupt by cancelling upstream generation and pending audio/animation.
  - WebRTC via LiveKit with short-lived, scoped credentials. No always-on mic; visible recording state; preset synthetic voices only, no cloning.
- **Latency targets:**
  - text first token p95 ≤1.5 s
  - voice first audible response p50 ≤1.2 s, p95 ≤2.5 s
  - barge-in stop p95 ≤250 ms

  Measure **per language** from JP and VN networks. If a language misses its targets, voice stays off for it and text remains available.

## 8a. Localization (EN / JA / VI) — new in v0.2
- **Scope:** UI strings, catalog names/descriptions, safety messages, legal pages, notifications, the recap/journal, and character dialogue are all localized. UI language and character dialogue language are separate settings; the default is the same for both. Mixed-language input is accepted; the character replies in its configured language unless the user asks otherwise.
- **Address forms (persona setting):**
  - *Japanese:* the character's first-person pronoun (私/僕/あたし/俺 …), how it addresses the user (name + さん/ちゃん/くん, or nickname), and politeness (丁寧語/casual).
  - *Vietnamese:* a kinship pronoun pair for character and user (e.g. em–anh/chị, tớ–cậu, mình–bạn), chosen at onboarding with preview examples. It is consistent across turns and stored in the persona.
  - *English:* the user's preferred name and pronouns.
- **Prompting:** per-language system prompt templates and few-shot examples written by native speakers, plus a per-language style guide (tone, emoji use, sentence length).
- **Input handling:** NFC normalization; IME-safe composition (no submit on Enter while `isComposing`, for both JA IMEs and VI Telex/VNI); length limits counted in grapheme clusters.
- **Rendering:** subsetted Noto fonts; CJK line breaking; Vietnamese diacritic stacking tested at small sizes; no text baked into 3D textures (use localized decals or UI overlays).
- **Formats:** locale-aware dates, times, numbers and currency (JPY has no minor unit, VND effectively none, USD has cents). Amounts are stored in minor units with an ISO 4217 exponent.
- **Quality gates (E3):** native-speaker rating per language on naturalness, persona consistency, correct address forms, and safety. A language ships when it reaches ≥4/5 on ≥80% of rated turns.
- **Moderation:** classifier recall/precision measured on EN/JA/VI eval sets (including slang, Vietnamese written without diacritics, and Japanese internet expressions). Weak languages get stricter thresholds plus human review.

## 9. Data model (logical)
| Entity | Key fields / guarantees |
|---|---|
| Account | user_id, **country, ui_locale, region**, age band (18+ verified), consent_version, timezone, status |
| Character | character_id, owner_id, name, family_id, asset_version, personality, **dialogue_locale, address_forms (JSONB)**, created_at |
| AvatarAsset | asset_id, family, rig/topology versions, URI/hash, generation job, provenance, validation status |
| CharacterState | character_id, version, **sim_version, rng_seed, rng_counter, next_decision_at**, last_sim_at, current_action (+start/duration), needs, mood, position, room_id, routine_id |
| WorldEvent | event_id, entity_id, per-entity sequence, occurred_at, event_type, payload, idempotency_key (unique) |
| Memory | memory_id, character_id, owner_id, source_event_id, type, **lang**, text/structured value, confidence, expiry, visibility |
| ItemDefinition | sku, catalog_version, family constraints, slot/layer, asset refs, **localized strings**, status |
| Price | sku, market, currency, amount_minor, tax_inclusive, valid_from/to |
| Entitlement | entitlement_id, owner_id, sku, **origin_type ∈ {starter, purchase, grant, promo, subscription}**, origin_order (nullable), grant/revoke timestamps, unique grant_key |
| Subscription | subscription_id, owner_id, plan, provider ref, status, period_start/end |
| Equipment | character_id, slot, entitlement_id, version; ownership and compatibility required |
| Room / PlacedItem | room_id, owner_id, layout_version; placed_item: **entitlement_id**, position/rotation, occupancy |
| Order / Ledger | order_id, market, provider, provider transaction_id (unique), currency, amount_minor, **tax_minor**, status, refund linkage, audit timestamps |
| GenerationJob | job_id, owner_id, state, cost, retry count, input hash, output_asset_id, error_code |
| SafetyEvent | id, owner_id, type (crisis_referral, moderation_block, report), locale, resource_version, created_at; no message content |
| Zone / Membership | future |

The financial ledger is never destructively overwritten; corrections and refunds are appended. Unique transaction IDs and transactional grants prevent duplicates. Clients never grant entitlements. **No virtual currency** (this avoids prepaid-instrument rules in Japan and stays within Vietnam's in-game item restrictions [S32]). No cash-out or player trading. Starter entitlements are granted in the same transaction that creates the character.

## 10. API / event interface draft
All endpoints are authenticated and ownership-scoped, versioned `/v1`, and rate-limited. Writes take idempotency keys; state changes use optimistic versions. Upload/download URLs are signed and short-lived. OpenAPI is generated from Pydantic and drives a generated TS client. `Accept-Language` sets the localized fields in responses.
| Method/path | Purpose |
|---|---|
| POST /v1/uploads · POST /v1/uploads/{id}/complete | issue scoped upload URL · trigger validation |
| POST /v1/characters/jobs · GET /v1/characters/jobs/{id} | start generation · progress, candidates, rejection reason |
| POST /v1/characters · PATCH /v1/characters/{id} | confirm approved asset · edit appearance/persona/locale/address forms |
| GET /v1/characters/{id}/state · GET /v1/characters/{id}/recap | authoritative snapshot · journal since a timestamp |
| POST /v1/characters/{id}/interactions | tap/action/dialogue event with client sequence and turn_id |
| POST /v1/voice/sessions | short-lived WebRTC credentials (flag, per language) |
| GET /v1/catalog · GET /v1/inventory | market-priced compatible catalog · owned entitlements |
| POST /v1/checkout · POST /v1/webhooks/{provider} | checkout for an explicit selection · signed provider events, replay-protected, idempotent |
| PUT /v1/characters/{id}/equipment/{slot} | validate and equip/unequip |
| GET /v1/rooms/{id} · PUT /v1/rooms/{id}/layout | read · validate entitlement, bounds, collision |
| GET/DELETE /v1/characters/{id}/memories · POST …/memories:reset | list/delete selected · reset all |
| GET/PUT /v1/account/settings | locale, notifications, quiet hours, audio |
| POST /v1/account/export · DELETE /v1/account | data export · account and data deletion |
| GET /v1/safety/resources?country= | versioned crisis resource table |
| WSS /v1/events | state deltas, actions, expressions, dialogue chunks, generation status, disclosure reminders |

**Versioned server events:** `character.created`, `character.state_changed`, `action.started`, `action.completed`, `dialogue.delta`, `dialogue.cancelled`, `item.granted`, `item.revoked`, `equipment.changed`, `room.layout_changed`, `safety.disclosure_reminder`. Every durable event has a sequence and event ID. On reconnect the client fetches the snapshot and resumes after the last sequence; duplicates are safe.

## 11. Item economy and monetization
- **Behaviour items (new in v0.3):** dances, expression packs, movement styles, musical instruments, activity packs. Cosmetic or activity content only: the character is never less happy without them, and nothing sells affection or "personality fixes".
- **Cosmetics:** hair colors, clothing, shoes, hats, collars, accessories. **Furniture:** beds, desks, rugs, lamps, wall art. **Activity items:** books, instruments and toys that unlock *animations, activities and journal content*, not affection or essential welfare. Owned assets work in all compatible future spaces.
- **Catalog release:** 5 free starter items, 15 optional paid items, 3 themed collections; the Factory prototype targets 30 items including behaviour items. Items declare compatible archetypes, so one hoodie serves humans and animals.
- **Price hypotheses:** US$0.99–2.99 accessories, $2.99–5.99 outfits, $3.99–9.99 room sets. JPY tiers at parity rounded (e.g. ¥160–480–980). **VND tiers adjusted for purchasing power (hypothesis: about 40–60% of the USD tier, e.g. 25,000–125,000₫).** Prices are tax-inclusive where required.
- **Subscription experiment (new):** "Plus" (hypothesis US$3.99–4.99/mo) includes an extra voice allowance, one monthly cosmetic (a permanent entitlement) and extra journal features. Basic interaction stays useful and free, and purchased cosmetics never depend on the subscription. E7 compares items-only with items + Plus at equal exposure.
- **Rules:** direct transparent prices, preview on the user's own avatar before buying, durable non-consumable ownership. No paid random boxes, scarcity pressure, loss of affection, simulated distress, or character-initiated purchase solicitation. No ads.
- **Payment rails per market:**

| Market | Web (P1) | Native (later) | Notes |
|---|---|---|---|
| Japan | Stripe (domestic cards ~3.6% [S33]); konbini/PayPay via provider if needed | IAP, or alternative payment / link-out under MSCA (Apple: 10% commission for most developers on alternative processing, 15% on linked web purchases, +5% for using IAP processing; refunds then become the developer's job) [S29] | Specified Commercial Transactions Act: required disclosures on the final confirmation screen; no misleading wording [S34] |
| US/EN markets | Stripe | IAP; US link-out allowed, with the commission still to be set by the district court [S30] | Watch CA SB 243 / NY Art. 47 compliance |
| Vietnam | **Local entity required** (§14). Local gateways/wallets (MoMo, ZaloPay, VNPay/VietQR) and domestic cards via a licensed Vietnamese provider | IAP subject to Vietnam game rules | Stripe's MoMo support is limited to US-based Stripe accounts [S35]. Verify the rails with local counsel/provider. |

- **Art supply:** start with owned, authored meshes and textures; AI only for concept art and texture drafting. Every SKU passes rig, pose and fit tests, content review and commercial-rights review. **Track art hours and QA hours per SKU.**
- **Monetization metrics:** preview→equip, preview→purchase, payers/MAU, ARPPU, subscription conversion and churn, refunds and retention, per market. No manipulative spending targeting.

## 12. Unit economics and sustainability
All costs are illustrative planning inputs, **not** negotiated prices.

**Per-MAU monthly variable cost (v0.2):**

| Line | Assumption | $/MAU |
|---|---|---:|
| Text LLM | 60 turns × ~$0.0012 (3k input incl. cached context + 200 output on a small model [S16]); plus moderation and the daily journal call | 0.10 |
| Voice (free tier) | **5 min** × **$0.04/min** blended (LiveKit $0.01 + STT/LLM/TTS; third-party blended estimates run up to about $0.067/min [S17]) | 0.20 |
| Infra / storage / CDN | | 0.15 |
| Avatar creation | $0.50 per accepted avatar ÷ 5 active months | 0.10 |
| **Baseline** | | **$0.55** |
| Sensitivity: 15 voice min | | $0.95 |
| Sensitivity: 60 voice min | | $2.75 |

**Deductions (per market, assumption):** payment fees 3.5–5% on web; indirect tax (Japan consumption tax 10%, Vietnam VAT 10%) is included in the consumer price and must be backed out. Web total ≈ 14%; app store 15–30% plus tax. The planning value is **20%**.

**At 10,000 MAU, items only, 20% deductions, $0.55/MAU:**
| Scenario | Payer rate | ARPPU | Gross | Net | Variable cost | Contribution before fixed |
|---|---:|---:|---:|---:|---:|---:|
| Low | 3% | $5 | $1,500 | $1,200 | $5,500 | −$4,300 |
| Mid | 8% | $10 | $8,000 | $6,400 | $5,500 | $900 |
| High | 12% | $15 | $18,000 | $14,400 | $5,500 | $8,900 |

**Formula:** contribution = MAU × (payer_rate × ARPPU × (1 − deductions) − variable_cost).

Break-even payer rate at $10 ARPPU: 0.55 / 8.0 = **6.9%** (at 30% deductions: 7.9%). Vietnam's lower ARPPU at similar AI cost per MAU makes **Vietnam a margin-negative market unless AI usage there is capped tighter, or Vietnamese users convert better**. Track contribution per market.

**Fixed costs omitted above, but they dominate:** catalog production (art hours × SKUs × QA), moderation (three languages), native-speaker review, legal/compliance across three jurisdictions, and salaries. **Estimate art cost per SKU in week 2** and include it in the go/no-go.

**Controls:**
- Free voice 5 min/month.
- Text turns rate-limited with soft daily caps that never punish (the character "rests", without guilt).
- Per-user budget meters; alert on p95 per-user cost.
- No unlimited voice.
- Creation retries capped (3 free regenerations).

**Vendor anchors:** Meshy image-to-3D 20–35 credits, rig 5, animation 3 per action [S2]; credit-to-dollar conversion requires a plan quote. LiveKit agent-session $0.01/min above plan [S17]. OpenAI small-model and realtime-mini prices [S16]. Re-verify before committing.

## 13. World roadmap and scaling
- **MVP:** private room, client rendering, persisted single-character state. World-facing IDs, spatial coordinates, room bounds, affordances, action schemas, entitlements and asset versions exist from day one.
- **Phase 2:** invitation-only visits and asynchronous character encounters. Share only the public appearance and an agreed profile. (In Vietnam this is G1-class; see §14.)
- **Phase 3:** instanced zones of 10–20 characters, server-authoritative navigation, delta replication, area-of-interest. Load test at 100/500/1,000 concurrent before growth.
- **Inactive entities** simulate coarse events on demand; no continuous LLM loops; NPC-to-NPC talk is budgeted and summarized.
- **Deferred:** marketplace, trading, user-generated environments, public chat, minors, creator payouts.

## 14. Security, privacy, safety, rights and market entry
**General**
- Adult-only private beta. Not a legal opinion; obtain counsel per market before launch.
- Users must hold rights to their images. Reject public-figure impersonation, sexual content involving minors, abuse, and prohibited IP. Use licensed original art with explicit provenance.
- Review model weights, output rights and vendor retention. Qwen-Image-Edit is Apache-2.0 per its model card [S1]; re-check the exact weights used.
- Clear AI disclosure and the companion safety layer (§7). The character never claims consciousness or suffering.
- Moderation at upload, generation, text/voice response and shared publishing; human review, appeals, takedowns.
- **Technical controls:** signed URLs, JWT scopes, row-level ownership checks, sandboxed upload decoding and asset inspection, SSRF protection, rate limits, prompt-injection test suites in all three languages, dependency scanning, admin RBAC/MFA. Webhook signatures and replay protection; ledger reconciliation.

**Japan**
- APPI: disclose the destination country's regime when cross-border transfer relies on consent, or use the "adequate measures" route [S36].
- The AI Promotion Act (2025) is soft law.
- Specified Commercial Transactions Act display obligations for online sales [S34]; consumption tax handling.
- No virtual currency, so the Payment Services Act prepaid regime does not apply.
- Native: MSCA payment options [S29].

**United States (EN)**
- NY GBL Art. 47 (in force Nov 2025): reasonable efforts to detect suicidal ideation/self-harm, referral to crisis services, and AI disclosure at session start and every ≥3 h [S22].
- CA SB 243 (Jan 2026): disclosure duties, crisis protocol, reporting from July 2027 [S23].
- The P0 safety layer is designed to meet both, but beta inclusion of CA/NY still needs legal sign-off. Illinois biometric law: photos are stylized, not used for identification; still exclude IL until reviewed.

**EU / UK**
- Not in the initial markets. AI Act Art. 50 transparency has applied since Aug 2026 [S24].

**Vietnam (VI) — read before any Vietnamese-market launch**
1. **Online-game rules (Decree 147/2024):**
   - Foreign entities may **not** provide online games to users in Vietnam cross-border. They must establish a Vietnamese enterprise [S32].
   - Server-based single-player interaction is G2 (certificate + release notice). Multiplayer with an enterprise-hosted server is **G1 (licence + issuance decision)**.
   - In-game items may not be exchanged for cash or traded between players.

   *Whether an AI companion with purchasable items counts as an "online game" must be confirmed by counsel; plan as if it does.*
2. **PDPL (Law 91/2025, effective 1 Jan 2026) and Decree 356/2025:**
   - Applies to foreign companies targeting Vietnam.
   - Overseas cloud storage counts as cross-border transfer, which requires a **Cross-Border Transfer Impact Assessment** (filed within 60 days of the first transfer) and a DPIA.
   - Penalties for transfer violations up to 5% of prior-year revenue [S37].
3. **AI Law (Law 134/2025, effective 1 Mar 2026):** risk-based regime and labeling/disclosure of AI-generated content that could confuse or impersonate. Implementing decrees are pending; track them [S25].
4. **Payments:** local rails need a local entity or a licensed partner (§11).

**Vietnam entry plan:**
- Vietnamese is built and quality-gated from P0.
- **Pre-entity:** only a closed, non-commercial, invite-only research test with written participant agreements, *if counsel confirms it is permissible*.
- **Commercial launch in Vietnam** requires: (a) a Vietnamese entity or licensed partner, (b) G2 certification (G1 before P2), (c) PDPL DPIA and CBTIA filed, (d) local payment rails, (e) AI labeling compliance.

  If the company already has a Vietnamese entity, start (b)–(c) in week 1, because certification lead time can become the critical path.

## 15. Proof-of-concept experiments and gates
| Experiment | Method | Gate / stop condition |
|---|---|---|
| **E1′** Photo → "my character, but more interesting" | 60 consented photos (30 human, 15 dog, 15 cat; human set diverse across JP/VN/other) plus 20 objects/drawings (for P1); three concepts each | ≥80% pick a concept they rate ≥4/5 for "clearly from my picture" **and** ≥4/5 for "more fun than a filter"; ≥70% rate the 3D character ≥4/5 "that's my character" after ≤3 min of editing; ≥95% template outputs validate; no severe content errors; p95 three-concept generation ≤60 s, accepted 3D ≤120 s; ≤$0.50 per accepted character (all three concepts included). |
| **E2** Wearables × animation | 1 body variant × morph extremes (5) × 20 items × 11 clips; automated penetration test plus human review of flagged cases and a 10% sample | ≥98% of compatible combinations show no visible major clipping; zero broken rigs or incompatible equips. |
| **E3** Behavior, language, voice | 200 scripted interactions **per language (EN/JA/VI)**; 30 testers (≥8 native per language); interruption, mood, memory, day rollover, address forms, safety probes (incl. crisis prompts) | ≥95% valid action execution; zero unauthorized actions; **100% crisis-probe referral, ≤2% false-positive rate on the benign set**; per-language quality ≥4/5 on ≥80% of turns; latency per §8 (voice per language). |
| **E4** Long-run simulation | 1,000 seeded characters × 30 days, random room/item changes, duplicate/reordered events | Deterministic replay; no invalid state or duplicate entitlements; bounded CPU/LLM calls; 7-day catch-up ≤1 s p95. |
| **E5** Performance | Midrange Android, iPhone, desktop; weak network; cold/warm cache; 10-avatar spike; JA/VI font loading | ≥30 fps (p95 frame ≤33.3 ms) in the single room; asset budgets met; no crash in 30 min. |
| **E6** Commerce | Per market rail (sandbox): duplicate/out-of-order webhooks, network loss, refund, chargeback, incompatible item, account deletion, JPY/VND/USD minor units, tax-inclusive display | 100% correct entitlement and ledger reconciliation; no client grants; zero cross-account reads. |
| **E7** Market | 100–300 adult beta users per launch market; human vs pet interest; items-only vs items + Plus | Internal: **activation (upload → approved avatar) ≥60%**; D1 ≥35%, D7 ≥20%, D30 ≥10%; ≥30% equip a non-starter item; **contribution per market ≥0 before fixed costs** at the measured cost/MAU. |

| **E8** Approach A vs B | Same 30 inputs through image→3D→auto-rig (Tripo/Meshy) and through image→template→personalisation | Animation pass rate, item compatibility, art-director style score, cost and time per accepted character. B stays default unless A wins on style without losing ≥10% on compatibility. |
| **E9** Style LoRA | Unseen photos; LoRA vs prompt-only; 300–1,000 owned training images | Style consistency ≥4/5 on ≥85% (art-director panel); template fitter reproduces ≥80% of concepts; zero franchise-similarity hits. |

**Cost/quality dashboard:** accepted avatar cost, generation retries, voice minutes and cost per language, LLM tokens per turn per language, safety-classifier hits, moderation backlog, action invalidation, FPS, crash rate, item attach errors, refunds, retention and conversion **by market and language**. Use experiment IDs and immutable configurations. No paid acquisition before the gates pass.

## 16. Implementation plan and acceptance deliverables
Indicative effort, not a promise. A solo founder with a contract 3D artist should expect about 18–24 weeks; a 2–4 person team about 12–14 weeks. Three languages add native-speaker review (contract linguists for JA and VI) on the critical path. See `docs/spec_v0.1_evaluation_and_implementation_plan.md` (Part B) for the detailed task breakdown.
| Stage | Scope | Exit artifact |
|---|---|---|
| Days 1–3 | Lock decisions; contract artist and JA/VI linguists; licence base rig; repo, CI, compose; E1 protocol; **legal intake for JP/US/VN** | Decision log, legal workplan |
| Weeks 1–2 | Rig, 5 items, 6 clips, three.js room, 2D portrait + mapper, validator v0, 20-photo pilot, pet vendor spike, i18n skeleton (EN/JA/VI) | Photo → character → equip → animate; E1 pilot; art cost/SKU; first-family decision |
| Weeks 3–4 | Full E1/E2, asset QA tooling, character CRUD, generation API, auth/age gate, onboarding with address forms, early device test | Golden asset set; generation job API; E1/E2 reports |
| Weeks 5–6 | `advance()`, memory, multilingual dialogue, safety layer, recap/journal, E4 in CI, voice spike per language | Autonomous character with safe interruption and deterministic replay; E3 text results |
| Weeks 7–8 | Catalog/inventory/starter grants, equipment, room editor, Stripe sandbox (JP/US), user controls, telemetry, E6 | End-to-end sandbox purchase; no duplicate entitlements |
| Weeks 9–12 | Moderation in all 3 languages, performance, security pass, legal pages per market, closed beta JP + EN (VN per §14), E5/E7 | Beta report; launch/no-launch per market |
| Factory track (parallel, from week 1) | Style guide and 20–50 original reference designs (contract artist, IP assignment) → dataset 300–1,000 → LoRA v0 → E9; brief composer + DNA schema/generator; three-concept reveal UI; E8 on 30 inputs | Style guide; DNA schema; LoRA v0 report; E8 decision |
| Later | VN commercial entry (entity, G2, PDPL filings, local rails), native apps, P2 shared life | Separate gated specs |

**Indicative repo:** as in v0.1, plus `apps/web/src/i18n/{en,ja,vi}/`, `services/api/app/modules/safety/`, `workers/scheduler/`, `research/lang/{ja,vi}/` (eval sets, style guides) and `legal/{jp,us,vn}/` (checklists, not legal advice).

**CI:** lint/type checks, unit tests, contract compatibility (OpenAPI diff), headless render snapshots, rig validation, replay/property tests, payment webhook tests, **i18n completeness check (no missing keys in ja/vi)**, multilingual safety regression set, dependency scan, staging migration/rollback. Feature flags for models, voice per language, catalog drops and markets.

## 17. Defensible IP and founder decisions
**Own:** the **TLA character universe and design language**, the style LoRA and its dataset, Character DNA and the brief composer, signature-behaviour library, template compatibility and fitting (including body-following garment shape keys), the cross-family item spec, the autonomous behavior/event engine, memory policy, motion orchestration, simulation semantics, **multilingual persona/address-form system and eval sets**, the safety protocol, and the commercial catalog.

**Buy:** foundation models, voice transport, infrastructure, payments, initial generation services.

**Open decisions:**
1. Lead family in acquisition (animal characters vs chibi humans), decided by E1′/E7. Approach A vs B, decided by E8.
2. Beta markets. Recommended: JP + EN (US excluding IL; CA/NY after sign-off) first. VN as a closed research test until the entity and certification exist, **unless a Vietnamese entity already exists**, in which case run VN in parallel.
3. Art director and the TLA style guide; when to add fantasy creatures and object characters.
4. Free creation subsidy and voice allowance.
5. Items-only vs items + Plus.
6. Primary region (Tokyo vs Singapore) after latency measurement.
7. Native vs browser after performance and conversion tests.

No irreversible vendor or engine commitment until the gates pass.

**Go/no-go recommendation:** GO for a two-week feasibility sprint covering all three languages in text. GO for style-LoRA fine-tuning on an owned dataset. NO-GO for a full social world, foundation-model training, or Vietnamese commercial launch before the entity and licensing work. The highest-risk hypothesis is now: a character that users feel is *theirs but more interesting*, in a consistent house style, that still accepts the same item catalog. Demonstrate it alongside return and purchase intent.

## Sources (checked 2026-12-10; vendor and legal pages change, so re-verify)
- S1 — Qwen-Image-Edit model card: https://huggingface.co/Qwen/Qwen-Image-Edit
- S2 — Meshy API pricing: https://docs.meshy.ai/en/api/pricing
- S3 — Meshy rigging API: https://docs.meshy.ai/en/api/v2/rigging
- S4 — Tripo rigging and pricing: https://developers.tripo3d.com/en/models/rig ; https://developers.tripo3d.com/en/pricing
- S5 — VRM Consortium: https://vrm-consortium.org/en/
- S5a — VRM 1.0 expressions spec: https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/expressions.md
- S6 — VRM Animation: https://vrm.dev/en/vrma/
- S7 — three-vrm: https://github.com/pixiv/three-vrm
- S8 — Live2D SDK licence: https://www.live2d.com/en/sdk/license/
- S9 — LiveKit Agents: https://docs.livekit.io/agents/integrations/openai/
- S10 — Godot FAQ: https://docs.godotengine.org/en/stable/about/faq.html
- S11 — Nakama authoritative multiplayer: https://heroiclabs.com/docs/nakama/concepts/multiplayer/authoritative/
- S12 — Roblox marketplace: https://create.roblox.com/docs/marketplace
- S13 — Finch shops: https://help.finchcare.com/hc/en-us/articles/37935977276813-Shops-in-Finch-Outfits-Travel-and-More
- S14 — Beni: https://thebeni.ai/answers/make-ai-character-from-photo
- S15 — Mocha Casa: https://mocha.casa/app
- S16 — OpenAI pricing and model pages: https://developers.openai.com/api/docs/pricing ; https://developers.openai.com/api/docs/models/gpt-5-mini ; https://developers.openai.com/api/docs/models/gpt-realtime-mini
- S17 — LiveKit pricing and billing: https://livekit.com/pricing ; https://docs.livekit.io/deploy/admin/billing/ ; https://www.forasoft.com/blog/article/livekit-vs-agora-cost-analysis (third-party blended estimate)
- S18 — Apple review guidelines: https://developer.apple.com/app-store/review/guidelines/
- S19 — Google Play payments policy: https://support.google.com/googleplay/android-developer/answer/9858738?hl=en
- S20 — VRoid guidelines: https://vroid.com/en/studio/guidelines
- S21 — Deconstructor of Fun, retention in an AI companion game (Bside; author is co-founder): https://www.deconstructoroffun.com/blog/retention-in-an-ai-companion-game-deconstructed
- S22 — New York AI companion safeguards: https://www.governor.ny.gov/news/governor-hochul-pens-letter-ai-companion-companies-notifying-them-safeguard-requirements-are ; https://www.fenwick.com/insights/publications/new-yorks-ai-companion-safeguard-law-takes-effect
- S23 — California SB 243: https://legiscan.com/CA/text/SB243/2025 ; https://www.skadden.com/insights/publications/2025/10/new-california-companion-chatbot-law
- S24 — EU AI Act Art. 50 status: https://www.morganlewis.com/ru/blogs/sourcingatmorganlewis/2026/08/eu-ai-acts-transparency-rules-what-went-into-effect-on-2-august
- S25 — Vietnam AI Law: https://iapp.org/news/a/vietnam-s-first-standalone-ai-law-an-overview-of-key-provisions-future-implications ; https://www.bakermckenzie.com/en/insight/publications/2026/02/vietnam-artificial-intelligence-law-foundation-and-outlook
- S26 — TTS comparisons (vendor and third-party, unverified): https://www.cekura.ai/blogs/elevenlabs-vs-cartesia ; https://www.cartesia.ai/languages/vietnamese/ ; https://soniox.com/text-to-speech/vietnamese ; https://github.com/pnnbao97/VieNeu-TTS/wiki
- S27 — Tolan: https://revenuecat.com/blog/growth/ajay-mehta-sub-club-podcast-2025 ; https://techcrunch.com/2026/10/19/tolan-snags-30m-for-its-ai-companion-that-helps-users-navigate-life
- S28 — Garment fitting: https://superhivemarket.com/products/outfit-refit?variant=25459 ; https://arxiv.org/html/2509.05030 ; https://discourse.threejs.org/t/sharing-a-skeleton-between-different-skinned-meshes/61189
- S29 — Apple iOS changes in Japan (MSCA): https://www.apple.com/newsroom/2025/12/apple-announces-changes-to-ios-in-japan/
- S30 — US external purchase links (Ninth Circuit, Dec 2025): https://www.macrumors.com/2025/12/11/apple-app-store-fees-external-payment-links/
- S31 — Retention benchmarks: https://www.adjust.com/blog/ai-app-trends-2026/ ; https://getstream.io/blog/app-retention-guide
- S32 — Vietnam Decree 147/2024: https://www.tilleke.com/insights/a-closer-look-at-vietnams-decree-147-on-internet-services-and-online-information/ ; https://www.allenandgledhill.com/perspectives/articles/29440/vnkh-vietnam-introduces-additional-requirements-relating-to-provision-of-information-and-internet-services ; https://ccianet.org/wp-content/uploads/securepdfs/2026/07/2026-07-30-Vietnams-Online-Services-Reforms-Leave-Gaming-Barriers-Unresolved.pdf
- S33 — Stripe Japan pricing: https://stripe.com/en-jp/pricing
- S34 — Japan Specified Commercial Transactions Act guidance: https://support.stripe.com/questions/jp-specified-commercial-transactions-act ; https://www.kokusen.go.jp/e-hello/news/data/n-20220609_1.html
- S35 — Stripe MoMo: https://docs.stripe.com/payments/momo
- S36 — Japan APPI international transfer: https://resourcehub.bakermckenzie.com/en/resources/global-data-and-cyber-handbook/asia-pacific/japan/topics/international-data-transfer
- S38 — Qwen-Image-Edit-2511 model card (Apache-2.0; character consistency; built-in LoRAs): https://huggingface.co/Qwen/Qwen-Image-Edit-2511 ; https://www.alibabacloud.com/blog/qwen-image-edit-2511-improve-consistency_602762
- S39 — Tripo auto-rigging (biped, quadruped, hexapod, octopod; more in v3): https://developers.tripo3d.com/en/models/rig ; https://developers.tripo3d.com/en/docs/animations-rig
- S40 — Meshy rigging (biped and quadruped; fewer quadruped animations): https://docs.meshy.ai/en/api/v2/rigging ; https://www.meshy.ai/tutorials/character-auto-rigging-workflow
- S41 — Qwen-Image LoRA on 24 GB GPUs (fp8, block swap, cached text embeddings): https://github.com/kohya-ss/musubi-tuner ; https://www.kombitz.com/2025/09/15/how-to-train-a-qwen-image-lora-with-ai-toolkit-with-ai-toolkit/ ; https://www.runcomfy.com/trainer/ai-toolkit/qwen-image-edit-2509-lora-training
- S37 — Vietnam PDPL: https://fpf.org/wp-content/uploads/2026/01/January-2026-FPF-Issue-Brief-Making-Sense-of-Vietnams-Latest-Data-Protection-and-Governance-Regime-1.pdf ; https://cms.law/en/int/legal-updates/demystifying-vietnam-s-new-laws-regulating-data-and-navigating-key-compliance-for-businesses
