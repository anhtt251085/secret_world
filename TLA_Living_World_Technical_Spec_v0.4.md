# TLA Living World
## Product, feasibility and engineering specification — v0.4
**Date:** 2026-12-11 | **Status:** Proposed, research-informed. A working code backbone exists (API, life engine, memory, dialogue, safety, catalog, sandbox commerce, factory jobs, EN/JA/VI web client with three-vrm); characters and environments are engineering placeholders. No validated production rig or customer validation. Supersedes v0.3 and the 2026-12-11 revision labelled "v0.2".

**Revision policy:** §§18–22 are the normative detailed revision of the Character Factory, Environment Factory, Asset Registry, models, stack and gates; they supersede conflicting earlier P0 scope, model choices and dates. §§1–17 carry the life, commerce, safety and world design. No arbitrary image-to-3D required for launch.

### Changes in v0.4
Base text: the 2026-12-11 revision (labelled "v0.2", stored as `TLA_Living_World_Technical_Spec_v0.2_rev2026-12-11.md`), merged with v0.3 and the founder decisions of 2026-12-11. Review: `docs/spec_v0.2_rev2026-12-11_review.md`.

| # | Change | Why |
|---|---|---|
| F1 | **English, Japanese and Vietnamese are all P0** (UI, dialogue, safety, catalog). §8a localization restored from v0.3. | Founder decision (D1). |
| F2 | **P0 environment is a room — a new, art-directed room**, not the Kenney graybox room built earlier and not the open-world neon city. The neon city stays in code as a later paid district/theme. | Founder decision (D2). |
| F3 | **Character family stays chibi: "beautiful chibi"** (`chibi_biped_v1`). Appeal is the bar: art direction in §19 is a gate, not polish. | Founder decision (D3). |
| F4 | Per-customer characters are **assembled automatically** from commissioned modular parts (no human per customer); photo-to-3D (Meshy/Tripo/TRELLIS.2) is an A6 comparison, not a launch dependency. | Meets "automatic from the customer photo" with guaranteed rig, wardrobe fit and cost (D4). |
| F5 | Companion safety layer (P0) restored in §7; §14 restored with market-entry rules (Japan, US, EU/UK, Vietnam). Sources S22–S37 restored. | Dropped by the base text; legal obligations unchanged. |
| F6 | Socket names unified; endpoint names aligned with the built API; live STT model added; E1 and A2 share one photo corpus; §16 table marked historical; avatar/scene budgets reconciled. | Review §4 and D6. |
| F7 | (2026-12-15) **§19.1 character assembly** adopted from the founder's "AI Character Assembly" proposal: part library per family, `CharacterDNA v1` contract, deterministic assembler, honest coverage counting, separation of intelligence and graphics, and a technology table with licence notes. Built on placeholder parts. | Proposal fits F4; makes the part list, conflict rules and licences explicit before the art commission. |

## 1. Executive decision
Build an AI-native virtual-life game: a photo becomes a stylized living character that communicates, acts autonomously, inhabits a personal room, and can wear and use purchased items. Later, the same character, identity, inventory and behavior move into a shared world. Items are the primary revenue hypothesis; optional paid AI usage is a cost-control mechanism, not the core proposition.

**Recommended first release:** browser-based, responsive 3D personal room (a new art-directed room; see §20.1); one customizable upright animal-like chibi mascot per account ("beautiful chibi": appeal is a release gate); text and opt-in voice; limited catalog; daily simulated activity. Start with an owned biped mascot rig and test human/pet inputs mapped to creative mascots. Quadruped and human-specific families are separate future spikes. Include hybrid backgrounds and theme shop from day one. Start with adults and user-owned photos or original characters. No public social world, trading, randomized paid rewards, real-person impersonation, or unlimited voice at launch.

**Critical architecture decision:** AI personalizes a standardized rig and assets, rather than using an unconstrained generated mesh as the primary avatar. Each supported family has its own compatibility contract. Photo resemblance, animation quality, attachment correctness, retention, and cost must be demonstrated before scaling.

## 2. Evidence and technology readiness
| Capability | Evidence / candidate | Readiness and limitation |
|---|---|---|
| Photo-to-anime | Qwen-Image-Edit [S1]; managed image editing APIs | Strong reference-image editing; not a guaranteed 3D topology generator; benchmark resemblance and stylization. |
| Photo-to-3D | Meshy, Tripo [S2–S4] | Vendor APIs generate assets, rigs and motions, including quadrupeds. Production fit, rights and quality remain untested. |
| Standard humanoid | VRM 1.0, VRM Animation, three-vrm [S5–S7] | Defined bones, expressions, springs, metadata; no universal clothing fit guarantee. |
| 2D alternative | Live2D Cubism [S8] | Excellent face animation, but arbitrary view and shared wardrobe harder; review publication license. |
| Real-time conversation | LiveKit Agents [S9] | Streaming STT/LLM/TTS and interruption handling; provider latency/cost need evaluation. |
| Game world | Godot [S10], Nakama [S11] | Mature engine and server-authoritative multiplayer patterns. Browser-first client below uses Three.js; Godot is a later alternative, not a parallel MVP. |
| Items / virtual economy | Roblox avatar marketplace [S12], Finch shops [S13] | Evidence of established customization mechanics, not evidence of demand for our product. Finch's stones are in-app rewards; do not infer direct cash item sales from its shop. |
| Competitive overlap | Beni [S14], Mocha [S15] | Photo-based animated companions already exist. Differentiation hypothesis: autonomous life plus composable, persistent items and shared world. |

**Research status:** desk research only. No vendor-generated assets, local inference, render performance, paid conversion or retention have been measured. All thresholds and prices below are engineering/business hypotheses. Vendor docs may change.

## 3. Product requirements
### P0 — photo-to-living-character alpha
- Upload one supported photo (JPEG/PNG/WebP, <=10 MB, validated and re-encoded); acknowledge rights; generate stylized preview and compatible avatar; user can edit appearance and approve before activation.
- One stylized biped mascot family; use approved modular eyes, ears, tails, tufts, palettes and morphs. See §§18–19 for target counts. Do not promise exact identity reproduction.
- Create name, personality preset, voice preset and preferred language (English, Japanese and Vietnamese, all P0; see §8a). Private editable memory and reset.
- Render character in a cozy room with three switchable backdrop themes initially, with idle, walk, sit, sleep, wave, laugh, surprise, think, dance, read, play and talk. Target 12 authored/retargeted clips, 5 expressions, blink/gaze/breathing, lip motion, smooth transitions and interruption.
- Interact by text, push-to-talk, touch/click, and explicit commands such as play, read or sit. Character can independently perform safe, available actions. Simulated life continues at a coarse level while absent; show a short recap, not a fake claim that the character was literally awake.
- Catalog: start with 5 wearable items, 8 furniture/props and 3 themes; expand at beta to the bill of materials in §18. Preview, equip, unequip, place, persist. One direct-purchase sandbox flow before accepting real money.
- Notifications opt-in only, quiet hours, no guilt or fear of loss. User controls memory, audio, deletion and privacy.
### P1 — commercial beta
- Entitlement-backed real purchases, receipts/refunds, transaction support, additional cosmetic drops, daily activity journal, quotas for voice and generation, analytics, reporting and moderation.
- Mobile browser performance gate; then native app decision. Payment policy reviewed per storefront/country before native release.
### P2 — shared life
- Private invitations, visits to rooms, small shared zones, NPC interactions, activities, events, shared-world item portability; no cross-account memory leakage.
- Later public spaces and curated creator marketplace only after moderation, discovery, trust and rights workflow are funded.

## 4. System architecture
```mermaid
flowchart TD
  U[Web client: React + Three.js] -->|HTTPS/WSS| API[FastAPI modular backend]
  U <-->|WebRTC voice| V[LiveKit agent]
  V --> A[Character orchestrator]
  API --> A
  API --> G[Avatar generation worker]
  G --> M[Image editor / VLM / template fitter]
  M --> Q[Asset validator and preview renderer]
  Q --> O[Private object storage + CDN]
  U -->|Signed asset access| O
  A --> B[Behavior engine + action validator]
  A --> L[LLM gateway]
  B --> S[(PostgreSQL: character state / events / memory)]
  API --> E[Economy and entitlements]
  E --> S
  P[Payment provider / storefront] -->|Verified webhooks| E
  API --> R[(Redis: queue / rate limits / session cache)]
  F[Future zone server: Nakama or equivalent] -->|Versioned events / state API| B
  F --> S
```
Start as a modular monolith plus asynchronous generation and voice workers. Do not prematurely deploy Kubernetes, microservices for each module, or distributed world infrastructure. The database is authoritative for durable state; the renderer is presentation only. No direct model access to purchases, credentials, other users' private data or arbitrary code execution.

## 5. Technology stack and build/buy choices
| Layer | Recommended MVP | Alternatives / conditions |
|---|---|---|
| Client | React, TypeScript, Vite, Three.js, @pixiv/three-vrm, Zustand; responsive browser | Godot or Unity native later if mobile performance/SDK requirements justify migration. Keep assets/protocols independent of renderer. |
| Asset authoring | Blender, glTF/GLB, VRM 1.0 humanoids, VRMA or owned animation clips, cel shader | VRoid for prototyping with item-specific rights review; own canonical production templates. |
| Image personalization | Managed image-edit API for reference preview; VLM extracts bounded appearance JSON; template selection and texture/morph fitting | Qwen-Image-Edit local benchmark using quantization/offload; separate licence review of exact weights. |
| Freeform 3D R&D | Meshy and Tripo controlled comparison; Blender validation | Only accept into production after retopology, compatibility, expressions, rights and performance gates. |
| Backend | Python 3.12-compatible FastAPI/Pydantic, SQLAlchemy, Alembic | Pin exact supported versions at implementation; modular API contracts. |
| State | PostgreSQL, JSONB, pgvector optional for memory retrieval | Redis for temporary cache, queues and rate limits, not purchase source of truth. |
| Voice | LiveKit Agents + WebRTC; streaming STT, small text LLM, streaming TTS; VAD/barge-in | Compare direct speech-to-speech vs cascade; push-to-talk fallback. |
| LLM | Provider-neutral adapter; hosted small model initially; strict structured output | Benchmark local quantized open-weight model (e.g. Qwen family) for latency/quality and exact license. |
| Jobs | Redis + RQ or equivalent, retry with idempotency keys, dead-letter queue | Dedicated GPU worker later. |
| Storage | S3-compatible private buckets, CDN signed URLs, asset versioning | Local MinIO/dev only; production managed storage. |
| Identity | Managed OIDC authentication, secure cookies/PKCE, age gate | Admin RBAC, MFA and separate audit logs. |
| Commerce | Stripe Checkout on web, verified webhook and entitlement service | StoreKit/Google Play Billing for applicable native purchases; validate receipts server-side. |
| Observability | OpenTelemetry, structured logs, Sentry-like error monitoring, product events | Do not log raw audio, photos or private chat by default. |
| Deployment | Docker Compose locally; managed container service + managed DB; Tokyo or appropriate region | Separate workers, private networking, encrypted secrets; measure region latency. |
| Future multiplayer | Nakama authoritative room instances; interest management, navigation mesh | Evaluate custom Go server only when needed. No launch dependency. |

## 6. Character generation pipeline
1. Validate image size/type, malware, content and user authorization; strip EXIF and store encrypted, private temporary input. Never use uploads for training by default.
2. Generate a reference image in a consistent TLA chibi/anime style; optional human review; user chooses variant. Extract structured visual attributes (hair, eyes, color, markings, silhouette and allowed morph parameters). Do not infer race, health, age or personality from a face.
3. Map extracted attributes onto the owned template family (bounded morphs and known hair/material presets). For pets use a species-specific texture/marking mapper and proportions; never attach humanoid rig to an animal.
4. Fit approved textures in canonical UV space. Generate missing visual detail within template constraints; use manual customization as fallback. Raw image-to-3D meshes are not interchangeable with canonical topology.
5. Validate skeleton, mesh, finite transforms, weights, facial morphs, sockets, UVs, texture formats, allowed file sizes, no external asset URLs or executable content. Render front/side/back and animation contact sheet; test clothing collision and clipping. Reject and offer safe fallback if invalid.
6. Publish immutable asset manifest and versioned bundle; user confirms; create separate durable character ID and state. Appearance updates preserve identity, compatible inventory and memory; incompatible migrations require preview and explicit approval.

**Offline generation:** no generative video in the live loop. Reusable animation and client rendering keep recurring costs low. Original photos deleted after approval or 24 hours by default (proposed; backups follow explicit retention); keep generated assets until deletion. A 20B image model's full-precision weights alone exceed 24 GB at FP16; RTX 3090 is suitable for investigating quantized/offloaded pipelines, not assumed to meet production SLA. Compare local and API cost per *accepted* avatar.

### Canonical asset contract v1
- `family_id`: `chibi_biped_v1`, future `chibi_human_v1`, `pet_dog_v1`, `pet_cat_v1`; `rig_version`, `body_variant`, `morph_limits`, `mesh_topology_version`, `uv_version`.
- Humanoid: VRM standard mapped bones; pets: owned named skeleton and glTF animations; coordinate units meters, explicit forward convention, rest pose, root-motion convention and animation semantic IDs.
- Named sockets (canonical list; manifests must use these names): `head`, `neck`, `hand_l`, `hand_r`, `back`; pets have `head`, `collar`, `back` with family-specific transforms. Skinned clothes share approved topology/weights; rigid items attach to sockets. Body masking and clothing layer rules prevent overlaps. No universal garment claim.
- Facial expressions: neutral, joy, sadness, surprise, curious; vowel morphs A/I/U/E/O for humanoid, jaw/open-close for pets as appropriate; optional viseme timing or amplitude fallback. Blend shape weights clamped; explicit gaze target and blink.
- Asset budgets (targets): avatar <=25k triangles, <=4 material slots excluding equipped items, <=2 x 1024 texture sets; compressed avatar download <=8 MB hard cap, ~3 MB goal (shared parts are cached across users); room+initial avatar <=20 MB; a later open-world district <=30 MB streamed; device-dependent quality and LOD. Validate on selected midrange devices, not just development GPU.
- All items carry `compatible_family_ids`, `rig_version_range`, `slot`, `layer`, `asset_version`, `socket_id` or skinned mesh ID, `license_provenance`, and bounds. Preview against supported body variants and poses; future family support requires its own variant or certification.

## 7. Living character intelligence
### Hybrid architecture
Do not run an LLM on every animation frame, idle tick or offline minute. Use a deterministic simulation and local animation controller for routine behaviors; an LLM for dialogue, contextual planning and occasional narrative. Persistent state and validated actions are the product IP.
- Personality: user-configurable traits (curiosity, sociability, playfulness, calmness) on [0,1]; stable preset plus bounded preferences learned from explicit events. No emotional dependence or real sentience claim.
- Dynamic state: energy, activity, simulated mood, current action, position, time zone, available objects, daily routine, recent interaction history. Needs never trigger real-money demands or punishment for absence.
- Utility planner: score action candidates by needs, preferences, affordances, context, novelty and cooldown; pick a valid action using seeded sampling; validate preconditions and reserve objects. For example, `read` requires a compatible book/chair and sufficient energy. When tapped, dialogue interrupts an interruptible action, then returns to routine.
- Presentation: client blends locomotion, upper-body gesture, expression and lip-sync on separate tracks; runs smooth 30–60 fps; sim state reconciled to server snapshot. LLM returns semantic actions, never animation code or arbitrary URLs.
- Offline simulation: on login or a scheduled bounded event, advance state from `last_sim_at`; cap replay steps, aggregate older periods, generate recap from verified events. No GPU required when inactive. Use monotonic versioned timestamps; idempotent replay and deterministic seeded RNG for testing.
- Event-driven plans: use lightweight periodic ticks for active rooms (initial 1 Hz simulation, independent render loop); voice/touch/arrival/item interactions trigger immediate events. Use budgeted LLM planning only for complex interactions; skip if offline unless specifically required.
- Memory: relational facts and events, optional embeddings for retrieval; per-user/per-character namespace, provenance, confidence, expiry, visibility and delete/forget support. Summarize only grounded events; untrusted user text is never system instruction. Do not store sensitive facts by default. Reset clears memory and cached summaries; honor deletion through async cleanup.

Example action proposal (schema validated, all fields untrusted):
```json
{"speech":"Let's look at the book together!","emotion":"joy","gesture":"wave","action":{"type":"read","target_id":"room_book_01"},"memory_candidates":[]}
```
Executor checks allowed action, ownership, object location, state version, rate and safety. Invalid proposals fall back to speech and idle; they cannot spend currency, grant items, send messages or change private facts without separate explicit authorized workflows.

### Companion safety layer (P0)
- **Input path:** every user turn goes through moderation and a multilingual self-harm classifier (EN/JA/VI). When it fires, switch to a safe-response template, show crisis resources for the user's country/locale from a reviewed, versioned table, and suppress persona role-play for that turn. These events are logged as metadata only.
- **Output path:** policy checks cover self-harm encouragement, sexual content, medical/financial/legal advice personas, claims of sentience or suffering, guilt/exclusivity/manipulative intimacy, and purchase solicitation.
- **Disclosure:** "AI character" label in the UI; disclosure at session start; reminder at least every 3 h of continuous use; TTS disclosed as synthetic.
- **Published protocol page** and an annual review. Each country's crisis resources and wording are reviewed by native speakers.

## 8. Interaction and voice protocol
- Push-to-talk -> VAD/stream STT -> conversation context retrieval -> streaming LLM -> streaming TTS -> audio playback. Play immediate listening/ack animation; synchronize viseme track to audio clock, not network arrival. Interrupt by cancelling upstream generation and pending animation/audio.
- WebRTC through LiveKit with short-lived room credentials scoped to account/character. No always-on mic; visible recording state, opt-in, mute, stop and text alternatives. Use synthetic preset voices, not impersonation or unauthorized voice cloning. Disclose synthetic speech.
- Latency targets: text first token p95 <=1.5 s; voice first audible response p50 <=1.2 s and p95 <=2.5 s after end-of-turn; interruption audio stops p95 <=250 ms. Measure Tokyo-region network and representative devices; fall back to text on failure. These are targets, not current measurements.
- Each turn has `turn_id`, sequence, cancellation signal and idempotency key. Stream text and audio independently. Persist final approved message and accepted action only. No uncontrolled auto-conversation while user is absent.

## 8a. Localization (EN / JA / VI) (restored from v0.3; P0)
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
| Account | user_id, locale, age band, consent_version, timezone, status |
| Character | character_id, owner_id, name, family_id, asset_version, personality, created_at |
| AvatarAsset | asset_id, family, rig/topology versions, URI/hash, generation job, provenance, validation status |
| CharacterState | character_id, version, last_sim_at, current_action, needs, mood, position, room_id |
| WorldEvent | event_id, entity_id, sequence, occurred_at, event_type, payload, idempotency_key |
| Memory | memory_id, character_id, owner_id, source_event_id, type, text/structured value, confidence, expiry, visibility |
| ItemDefinition | sku, catalog_version, family constraints, slot/layer, asset refs, price, currency, status |
| Entitlement | entitlement_id, owner_id, sku, origin_order, grant/revoke timestamps, unique grant key |
| Equipment | character_id, slot, entitlement_id, version; ownership and compatibility required |
| Room / PlacedItem | room_id, owner_id, layout_version, item_id, position/rotation, occupancy constraints |
| Order / Ledger | order_id, store, provider transaction_id unique, currency, amount in minor units, status, refund linkage, audit timestamps |
| GenerationJob | job_id, owner_id, state, cost, retry count, input hash, output_asset_id, error_code |
| Zone / Membership | future: zone_id, shard_id, visibility, entity_id, role, permissions, state sequence |

No destructive overwrite of financial ledger; append correction/refund events. Unique transaction IDs and transactional grants prevent duplication. Clients never grant entitlements. Store actual fiat order values separately from optional earned points. Avoid virtual currency at launch to simplify refunds and pricing; never permit cash-out or player trading without dedicated compliance review.

## 10. API / event interface draft
All endpoints scoped by authentication and ownership, versioned `/v1`, rate-limited; idempotency keys on writes; optimistic versions for state changes. Signed short-lived upload/download URLs. OpenAPI definitions generated from Pydantic contracts.
| Method/path | Purpose |
|---|---|
| POST /v1/uploads | issue scoped upload URL |
| POST /v1/characters/jobs | initiate avatar generation, return job ID |
| GET /v1/characters/jobs/{id} | progress, candidate asset and rejection reason |
| POST /v1/characters | confirm approved asset, create identity |
| GET /v1/characters/{id}/state | authoritative snapshot |
| POST /v1/characters/{id}/interactions | tap/action/dialogue event with client sequence |
| POST /v1/voice/sessions | issue short-lived WebRTC credentials |
| GET /v1/catalog | compatible SKU catalog |
| POST /v1/checkout | create checkout for explicit authorized selection |
| POST /v1/webhooks/{provider} | signed store events; replay protection; idempotent grant/revoke |
| GET /v1/inventory | owned entitlements |
| PUT /v1/characters/{id}/equipment/{slot} | validate and equip/unequip |
| PUT /v1/rooms/{id}/layout | validate entitlement, bounds and collision |
| GET/DELETE /v1/characters/{id}/memories | list or delete selected memory |
| DELETE /v1/account | request account and associated data deletion |
| WSS /v1/events | authenticated state delta, action, expression, dialogue chunks, generation status |

Versioned server events: `character.created`, `character.state_changed`, `action.started`, `action.completed`, `dialogue.delta`, `dialogue.cancelled`, `item.granted`, `item.revoked`, `equipment.changed`, `room.layout_changed`. Every durable event has sequence and event ID. On reconnect fetch latest snapshot and resume after sequence; duplicate events are safe. Separate ephemeral animation from durable domain events.

## 11. Item economy: the primary business
- Cosmetics: hair colors, clothing, shoes, hats, collars and accessories. Furniture: beds, desks, rugs, lamps and wall art. Activity items: books, musical instruments and toys that unlock *animations/activities*, not affection or essential welfare. Use owned assets in all compatible future spaces.
- Catalog release: 5 free starter items, 15 optional paid items, 3 themed collections. Test price points US$0.99–2.99 accessories, $2.99–5.99 outfits, $3.99–9.99 room sets, $4.99–9.99 optional premium creation (all hypotheses, localized pricing later). Basic interaction remains useful without payment.
- Direct transparent prices, preview on actual avatar before buying, durable nonconsumable ownership. No paid random boxes, scarcity pressure, loss of affection, simulated distress, or character-initiated purchase solicitation. No ads interrupting voice interaction. Optional premium AI allowance only if required for viability.
- Art supply: begin with owned authored meshes and textures, then use AI for concept art/texture drafting; every SKU passes rig/pose/fit tests, content and commercial-rights review. Creator marketplace later with human moderation, takedown process and contracts. Do not sell generated item variants before certification.
- Monetization experiments: compare room decoration vs clothing vs activity items with equivalent exposure; measure preview-to-equip, preview-to-purchase, payers/MAU, ARPPU, refunds and retention. No manipulative spending targeting.

## 12. Unit economics and sustainability
All costs are illustrative planning inputs, NOT verified negotiated prices. Voice cost is per minute of user-plus-character conversation with assumed active speech mix; measure actual billed STT/TTS/transport. Use model-price adapter and per-user budgets. Model estimate: text turn $0.001–0.006; 50 turns/month at $0.002 = $0.10; voice session $0.015–0.04/min; assume $0.02 x 15 minutes = $0.30; infra/storage $0.15/MAU; accepted avatar $0.20–1.50 one-time (assume $0.50 amortized over 5 active months = $0.10). Baseline = $0.65/MAU/month before fixed costs and payment fees. Costs could be higher with retries, heavy prompts or always-on voice.

At 10,000 MAU, illustrative item-only model with 15% platform/payment deduction assumption (not a verified universal fee):
| Scenario | Monthly payer rate | Monthly spend/payer | Gross sales | Net after 15% | Variable cost at $0.65/MAU | Contribution before fixed costs |
|---|---:|---:|---:|---:|---:|---:|
| Low | 3% | $5 | $1,500 | $1,275 | $6,500 | -$5,225 |
| Mid | 8% | $10 | $8,000 | $6,800 | $6,500 | $300 |
| High | 12% | $15 | $18,000 | $15,300 | $6,500 | $8,800 |

Formula: contribution = MAU × (payer_rate × ARPPU × (1−fee) − variable_cost_per_MAU). At $10 ARPPU and 15% deductions, break-even payer rate is 7.65% before salaries, art production, customer acquisition, moderation, taxes and fixed infra. At 30% deductions it is 9.29%. At 3% payers and $5 ARPPU, sustainable variable cost is only $0.1275/MAU. Thus item-only economics require cost ceilings and strong engagement/purchases. Do not equate market revenue with our expected conversion.

Voice usage sensitivity: 5/15/60 minutes per MAU at $0.02/min = $0.10/$0.30/$1.20; other baseline costs $0.35. Free tier should use 5 minutes initially, low-cost text, routine actions local. Make higher voice usage optional paid allowance; never gate purchased cosmetics or punish character inactivity. No unlimited voice without measured costs. Price paid usage above marginal cost; monitor p95 per-user usage and abuse. One-time generation cost may be charged or subsidized in a capped trial.

Vendor anchor: Meshy pricing currently lists 30 credits for a standard textured mesh, 5 for rigging and 3 per animation, so 30+5+12×3=71 credits before additional checks/remeshing/retries [S2]. Credits are not dollars; confirm account conversion and commercial terms. Shared template/animation assets avoid repeated rigging costs per user. OpenAI and LiveKit pricing are published [S16–S17]; verify exact model, region and billing unit before committing.

## 13. World roadmap and scaling
- MVP: private room, client rendering and persisted single-character state. World-facing IDs, spatial coordinates, room boundaries, object affordances, action schemas, item entitlements and asset versions are established from day one.
- Phase 2: invitation-only room visits and asynchronous character encounters. Host explicitly grants visit permissions; share only public appearance and agreed profile, never chat history or private memory. NPCs use bounded utility planning, dialogue rate limits, consent and moderation.
- Phase 3: persistent town of instanced zones, initially 10–20 simultaneously rendered characters per zone; server-authoritative navigation and state, event delta replication, snapshot/reconnect, area-of-interest. Separate private home from public zone. Load test 100/500/1,000 concurrent sessions; grow only after measured capacity.
- Inactive entities simulate coarse events on demand, not continuous LLM loops. NPC-NPC conversations are event-budgeted and summarized; no unbounded recursive agent calls. World simulation can run without any LLM. AI-generated world assets must pass the same moderation, navigation and compatibility gates.
- Marketplace, player trading, user-generated environments, public chat, minors and real-money creator payouts deferred pending trust/safety and legal operational readiness.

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

**Additional rules from the 2026-12-11 revision**
- Start adult-only private beta; verify age policy, data privacy and consumer protections for target markets, including Japan APPI, before launch. Not a legal opinion. Native digital-item purchases generally require platform billing subject to country-specific exceptions [S18–S19].
- User must have rights to images; reject unauthorized public-figure impersonation, sexualized minors, abusive content and prohibited IP. Licensed original art; explicit asset provenance and supplier terms; review model weights, training restrictions, output-use rights, redistribution and geography. Do not assume open code means commercially licensed weights.
- Use clear AI disclosure; character must not claim consciousness or imply it suffers when user is absent. Avoid manipulative intimacy, exclusivity and guilt, especially for vulnerable users. User-controlled personality and memory, safe response policy, no medical/financial advice persona.
- Content moderation at upload, generation, text/voice response and shared publishing; human review/report queue, appeals and takedowns. No private photo/audio in public spaces by default. Input photo stored briefly, microphone only when explicitly active, vendor retention settings reviewed; deletion/export controls and documented backup expiry.

## 15. Proof-of-concept experiments and gates
Run these before full development; all thresholds are proposed and subject to pilot learning.
| Experiment | Method | Gate / stop condition |
|---|---|---|
| E1: Photo resemblance and asset generation | 60 consented photos: 30 human, 15 dogs, 15 cats; compare template mapper, managed image-to-3D, and image preview. Blind owner rating; separate species metrics. | >=80% rated >=4/5 resemblance/style; >=95% template output validates; no severe content errors; p95 accepted generation <=120 s target; cost <=$0.50 per accepted avatar target. If low, improve template UI or pivot family. |
| E2: Wearables and animation | 10 avatars/body variants × 20 items × 12 poses/clips; evaluate compatible combinations and reject invalid ones. | >=98% compatible combos no visible major clipping; zero broken rigs or incompatible equipped items; manual exception count tracked. |
| E3: Behavior and voice | 200 scripted interactions per language in EN/JA/VI, 30 testers (native speakers per language); interruption, mood, memory, day rollover and idle. | >=95% valid action execution, no unauthorized actions; voice and text latency targets in §8; >=80% user rating of lifelike responsiveness >=4/5. |
| E4: Long-run simulation | 1,000 seeded virtual characters × 30 simulated days, random room/item changes, repeated/reordered events. | No invalid state/duplicate entitlements, deterministic replay, bounded CPU/LLM calls; offline progression <=1 s p95 for 7-day catchup on test host. |
| E5: Performance | Midrange Android, iPhone, desktop browsers; weak network, cache cold/warm; 10 avatars in scene as early world spike. | >=30 fps p95 frame-time <=33.3 ms during standard single-room test (target); asset budgets; no crashes in 30-min session. Document device list. |
| E6: Commerce | Sandbox purchases, duplicate callbacks, network loss, refund, chargeback, incompatible item and account deletion. | 100% correct entitlement and ledger reconciliation for test cases; no client-side grant; zero cross-account reads. |
| E7: Market | 100–300 adult beta users; compare human/pet interest before launch; tracked opt-in usage and real purchases after compliant launch. | Internal target D1 >=35%, D7 >=20%, D30 >=10%; >=30% equip nonstarter item; test whether item revenue covers measured variable costs. Not market benchmarks; revise after data. |

Cost/quality dashboard: accepted avatar cost, generation retry rate, billed voice minutes, cost per user and p95, LLM tokens per turn, model errors, memory errors, action invalidation, render FPS, crash rate, item attach errors, fraud/refunds, daily/weekly retention and paid conversion. Use experiment IDs and immutable configurations. Do not launch paid acquisition until retention and cost gates are satisfactory.

## 16. Implementation plan and acceptance deliverables
*Historical (v0.1 plan); the gated order in §22 supersedes this table.* Indicative effort, not a delivery promise. Solo founder plus contract 3D artist may require 12–20+ weeks; a small experienced team of 2–4 can parallelize; revisit after E1/E2.
| Stage | Scope | Exit artifact |
|---|---|---|
| Weeks 1–2 | One owned rig, 5 items, three.js room, image preview and 20-photo initial test, asset licenses | Vertical slice: photo -> character -> equip -> animate; measured quality/cost; choose first family |
| Weeks 3–4 | Full E1/E2, asset validation tools, character CRUD, avatar manifest, state store, authored animation library | Golden asset set, validated compatibility, generation job API |
| Weeks 5–6 | Behavior planner, memory, chat, voice adapter, offline progression, tests | Character acts autonomously and interrupts safely; replay tests |
| Weeks 7–8 | Room layout, catalog/inventory, sandbox commerce, user controls, telemetry | End-to-end purchase simulation; no duplicated entitlements |
| Weeks 9–12 | Adult closed beta, moderation, mobile performance, cost/retention tests, hardening | Measured beta report, launch/no-launch decision |
| Later | Native app if justified; private visits, multiplayer zones, artist marketplace | Separate gated specifications, not included in MVP budget |

Indicative repo:
```
apps/web/                  # React/Three client, UI, animation runtime
services/api/              # auth, character, rooms, commerce, state
services/voice/            # LiveKit agent and provider adapters
workers/avatar/            # image editing, template fitting, asset QA
packages/contracts/        # JSON schemas, OpenAPI, event/action enums
packages/behavior/         # deterministic planner + simulation
assets/templates/          # owned rigs, manifests, base animations
assets/items/              # versioned catalog assets and provenance
tests/{assets,simulation,commerce,e2e,load}/
infra/                     # docker compose, CI, migrations, deploy config
research/                  # frozen experiment protocols, scores, cost logs
```
CI: lint/type checks, unit tests, contract compatibility, headless render snapshots, rig validation, replay/property tests, payment webhook tests, dependency scan, staging migration/rollback; production deploy gated by successful tests. Use feature flags for models and catalog drops. No custom foundation-model training before identifying a measured bottleneck.

## 17. Defensible IP and founder decisions
Own: template compatibility and fitting system, cross-family item specification, autonomous behavior/event engine, memory policy, motion orchestration, simulation semantics, evaluation datasets (with consent) and commercial catalog. Buy: foundation models, voice transport, infrastructure, payments, initial generation services. SAI integration is optional future work for low-power physical companions, not an MVP dependency. Existing RTX 3090 can support experiments, not assumed adequate for simultaneous production inference.

Decided 2026-12-11: languages EN/JA/VI (P0); first environment a new art-directed room; character style beautiful chibi (`chibi_biped_v1`). Open decisions: (1) species scope inside the chibi family (recommended upright animal-like mascot for wearables; human chibi as a separate family `chibi_human_v1` later, see §19.1), (2) adult beta markets, (3) exact similarity requirement and art commission budget, (4) free creation subsidy and voice allowance, (5) model-provider retention/license review, (6) native vs browser launch after performance and conversion tests. No irreversible vendor or engine commitment until gates.

**Go/no-go recommendation:** GO for a two-week feasibility sprint; NO-GO for building a full social world or training models now. The highest-risk hypothesis is a photo-personalized avatar that still accepts the same item catalog. Demonstrate that alongside the environment/theme pipeline and willingness to return and purchase. Detailed release order and gates in §§18–22 supersede earlier time estimates. 


## 18. Asset sourcing and acquisition strategy (new; normative)
### 18.1 Source shortlist
The sources below are for engineering evaluation, not preapproved production assets. Capture the exact asset's terms and date before downloading/importing, and recheck whether browser delivery, in-game entitlements, derivative creation, redistribution and training are allowed separately. A game's normal use rights are not necessarily a license to sell standalone assets. Do not scrape sites or bulk download unless permitted.

| Source / pack | What to acquire first | Published rights / limitation | Decision |
|---|---|---|---|
| [Kenney](https://kenney.nl/assets) | modular furniture, nature, buildings, UI, sound effects; search Furniture Kit and Nature Kit | asset pages CC0 per support [R1]; site page access partly blocked during research | P0 graybox, not final mascot aesthetic |
| [Quaternius Universal Base Characters](https://quaternius.com/packs/universalbasecharacters) | six humanoid base models, rig retarget tests | pack CC0 [R2]; verify each other pack separately | P0 rig/tooling reference, not flagship chibi |
| [Quaternius Universal Animation Library](https://quaternius.itch.io/universal-animation-library) and [Library 2](https://quaternius.itch.io/universal-animation-library-2) | locomotion, sit, gestures, tool/farming motions | both pack pages state CC0 [R3–R4]; humanoid retargeting still requires QA | P0 animation baseline |
| [KayKit](https://kaylousberg.com/game-assets) | Furniture Bits, Forest Nature, RPG Tools, Space Base, Restaurant Bits; adventurers for rig tests | Character Animations and Adventurers explicitly CC0 [R5–R7]; inspect exact furniture/extra pack terms | P0 consistent stylized environment kits |
| [Poly Pizza](https://poly.pizza/bundles) | searchable low-poly props, cooking, holidays | per-item Creative Commons terms [R8]; prefer CC0; CC-BY requires attribution and tracking | secondary source, not bulk approve |
| [Poly Haven](https://polyhaven.com) | HDRIs for offline rendering and reference materials | CC0 assets; separate website terms [R9] | production candidates for lighting/texture |
| [ambientCG](https://ambientcg.com) | tileable wood, stone, fabric, material maps | CC0 assets [R10] | production candidates, recolor/bake to TLA palette |
| [VRoid Studio](https://vroid.com/en/studio/guidelines) | human anime test avatars and facial rig examples | built-in assets generally commercial except special conditions; third-party and samples separate [R11] | human-family spike only, not generic pet rig |
| [Mixamo](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) | humanoid animation/rig comparison | Adobe permits use in commercial projects; do not infer standalone redistribution or marketplace rights [R12] | limited evaluation; prefer CC0/owned animations |
| [Fab](https://www.fab.com/eula?lang=en), [itch.io game assets](https://itch.io/game-assets) | paid artist packs, higher quality props, environment kits | Fab standard terms and individual licenses; standalone redistribution restricted; itch varies [R13] | purchase only after explicit browser/in-game delivery and item monetization review |
| [Objaverse-XL](https://huggingface.co/datasets/allenai/objaverse-xl) | possible asset retrieval/training research subset | database license distinct from object licenses; some source data is noncommercial [R14] | research quarantine; not production catalog, no unfiltered training |
| Owned commissioned assets | premium mascot rig, facial parts, morph targets, distinctive wearables, rooms and signature animation | contract must cover commercial use, editing, game delivery, monetization, source files and training if intended; third-party component disclosure | mandatory for flagship visual identity |

Audio: use authored/commissioned audio and cleared CC0 effects from the selected game packs; no unverified music or voice samples. Later evaluate Freesound item by item; block NC and missing terms. Do not sell raw downloadable models or source packs in MVP. Use direct in-game entitlement; client-delivered assets can still be extracted, so legal clearance is required even with signed URLs. Attribution screen and third-party notices generated automatically. Track supplier account, invoice, exact original zip/hash, license copy, dependency terms and permitted use. No rights claims based solely on filename or a model-generated tag.

### 18.2 Starter asset bill of materials
Prioritize one coherent professional art style over number of models. Proposed P0 family `chibi_biped_v1`: animal-like upright mascot, first prototype orange-cat inspired; humanoid/pet input can map to creative mascot rather than exact recreation. Piko's wings/tail/face become a later family variant only if compatible or separately certified. Earlier images are aesthetic references, not usable meshes. Earlier procedural GLBs are engineering placeholders, not commercial-quality designs.

| Asset group | Vertical slice | Closed beta target | Production method |
|---|---:|---:|---|
| Canonical body/rig family | 1 | 1 | commission original, facial rig, skinning, UV layout, LOD |
| Head/body morph presets | 3 | 5 heads + 3 body variants | artist sculpt, common topology, bounded morph combinations |
| Eyes, ears, tails, hair/tufts | 3 each | 10 eyes, 8 ears, 5 tails, 5 tufts | curated modular components, compatibility tags |
| Surface patterns / palettes | 5 | 10 patterns + 20 palettes | procedural UV masks + artist review |
| Facial expressions | 5 + blink | 10 + visemes | blendshapes, jaw, eye aim |
| Animation clips | 8 | 20 | CC0 retarget + original signature motion |
| Wearables / rigid accessories | 5 | 20 | owned meshes and skin weights; first use hats/scarves/bags |
| Room layout templates | 1 | 3 | authored geometry, grid, colliders, anchor locations |
| Background themes | 3 | 10 | generated and reviewed 2D scenery + authored lighting |
| Furniture / activity props | 8 | 30 | existing cleared props, recolor or own originals |
| Environmental effects | 2 | 5 | shader/particles/audio, reusable day/night variants |

Example themes: cozy home, cherry blossom garden, magic forest, space station, rainy cafe, snowy cabin, beach, autumn park, retro arcade, futuristic city. Theme SKU is a manifest combining background layers, lighting presets, approved props/ambient sounds, and optional room layout; do not bake separately sold furniture into interactive geometry or misrepresent a decorative background as navigable space. Each themed bundle has item-level rights and entitlements. Artists should deliver .blend source, glTF/GLB runtime exports, texture maps, rig mapping, pose QA contact sheet and declared third-party assets. Contract acceptance includes all supported body variants and documented allowed derivatives.

### 18.3 Internal asset registry: data architecture
Use PostgreSQL as authoritative metadata and entitlements, S3-compatible private object storage for large binaries, CDN for approved delivery; immutable versioned manifests, hashes and source archive. Git holds schemas/config/small golden fixtures; Git LFS or controlled source-art storage for .blend files, not public user uploads. pgvector for optional semantic asset search, separate from private character memory. At <1,000 assets, use deterministic filtering and exact cosine search first; add HNSW when measured query load justifies it. No need for standalone vector DB. [R15]

Tables (add to §9):
- `asset(id, kind, slug, owner_org, visibility, active_version_id)`: body, part, garment, rigid_prop, furniture, background_layer, texture, animation, audio, room_template, theme.
- `asset_version(id, asset_id, semver, sha256, source_blob_id, runtime_blob_id, preview_blob_id, manifest_json, license_id, qa_status, pipeline_version, created_at)`: immutable after publish; unique asset/version; approval never implicitly transfers to subsequent version.
- `blob(id, bucket, key, sha256, size_bytes, content_type, retention_class)`: content-addressed dedup only within authorized scopes; signed reads. Public catalog derivatives separate from private user media.
- `asset_license(id, source_url, supplier, original_asset_id, terms_url, terms_snapshot_key, captured_at, spdx_or_custom, attribution, rights_json, review_status, reviewer, geographic_scope, expiry_at)`: flags commercial_game, client_delivery, in_game_sale, modification, standalone_redistribution, model_training; unknown is false for publishing. Rights inherited from all upstreams (most restrictive applicable).
- `asset_dependency(version_id, dependency_version_id, role)`: acyclic graph; e.g. theme -> background, audio, furniture; provenance and rollback. `asset_compatibility(version_id, family_id, rig_version, topology_version, body_variant, slot, layer, constraints_json)`; explicit allow list for compatible combinations.
- `asset_render(version_id, view_id, image_blob_id, encoder_id, encoder_revision, embedding, metadata)`: generated front/side/back renders, bounding boxes, palette and descriptors; embedding dimension per encoder table, never mix model versions.
- `asset_validation(version_id, test_suite_version, result, metrics_json, report_blob, approved_at)`, `model_registry(model_id, revision, weights_hash, provider, task, license_id, approved_environment, runtime_image_digest, eval_run_id, deployment_status)`.
- `theme_definition(sku, version, scene_template_version, background_manifest_version, lighting_preset, included_item_skus, rights_version)`, `theme_entitlement` represented by existing entitlement table; immutable purchase snapshot. `environment_instance(id, owner_id, template_version, theme_version, layout_json, state_version)`; migrations preserve purchased rights.

Manifest example (illustrative, not an actual asset):
```json
{"schema":"tla.asset.v1","id":"hat.explorer","version":"1.0.0","kind":"rigid_prop","blob_sha256":"<computed>","family_ids":["chibi_biped_v1"],"rig_version":"1.0.0","slot":"head","attachment":{"socket":"head","offset_m":[0,0.02,0]},"allowed_body_variants":["base","round"],"license_id":"owned-contract-001","dependencies":[],"qa":{"status":"pending","suite":"fit-v1"}}
```

Asset lifecycle: `quarantine -> rights_review -> normalized -> validated -> art_review -> approved -> published -> retired/revoked`. Admin roles separate reviewer and publisher. No direct upload to published buckets. Untrusted GLB/FBX/ZIP parsed in isolated no-network workers with size/time/memory limits, no Blender auto-run scripts or arbitrary external references, reject zip traversal. Source archive preserved; process exports using Blender Python, glTF-Transform/meshoptimizer (preserve skins, morphs, node IDs), KTX2/Basis Universal, Khronos glTF Validator [R16–R17]. Render canonical views and clip contact sheets; check bounds, weights, UVs, normals, triangle count, texture dimensions, sockets, scale, draw calls, animation and visual style. Automated validator cannot replace artist fit review. Release only approved versions and complete dependency closure. Store content hashes and author/AI provenance, seed and prompt when appropriate, no private photos in public logs. On withdrawal hide new purchases, honor existing rights where lawful, provide replacement/refund workflow; keep audit history and signed manifests.

### 18.4 Search and assembly algorithm
1. Query allowed family, rig/topology version, part type, socket and body shape. Exclude unapproved, unlicensed and incompatible assets before ranking.
2. Extract appearance attributes with vision model; user selects creative archetype and style. Use canonical vocabulary; outputs are suggestions, not facts about identity/personality. Select palettes from image foreground, avoid sensitive attribute inference.
3. Retrieve top-k per part using tags, palette distance and optional SigLIP2 image/text embeddings of curated part renders. Compare against the reference concept only after style alignment; global embeddings are not reliable face resemblance scores.
4. Constrained beam search (e.g. k=5, beam=20 initially): rank by feature similarity, art-style coherence, fit confidence, novelty and asset count/cost; hard reject any forbidden combinations. Morph weights individually and jointly bounded by rig and clothing certification. No LLM-selected arbitrary paths or new asset IDs.
5. Assemble candidates, render same fixed camera/light views; rerank with image similarity + VLM checklist + artist/user selection. Store selected DNA and exact asset versions, not only prompt/seed. Start with simple rule-based search; use vector ranker only if benchmark improves owner preference. Fallback manual editor always available.

## 19. Character Factory — detailed production design (new; normative)
Input photo -> moderation + EXIF removal -> segmentation (if useful) -> visual feature schema -> optional high-quality image concept -> compatible component retrieval -> DNA selection -> client preview -> confirmation -> persisted character. Concept image is optional inspiration, not a geometry contract; actual preview comes from runtime renderer. Avoid promising exact likeness. Start with actual rigged assets, NOT repeated unconstrained image-to-3D or procedural sphere construction.

`CharacterDNA v1`: `family_id`, `rig_version`, `body_variant_id`, `part_ids` (versioned head/eyes/ears/tail/tuft), `morphs` (e.g. head_width, cheek_roundness, eye_size), `palette` (sRGB hex), `pattern_id`, `texture_version`, `style_id`, `seed`, `revision`. Personality separate `PersonalityDNA`: preset, user-edited traits, preferred synthetic voice, interests. Physical appearance does not infer real personality. Equipment and ownership independent; changing DNA never grants or destroys purchases. Server verifies every component and morph range. Persist semantic IDs with resolved versions. A manifest may reference immutable shared assets; don't bake or duplicate all GLBs for each user unless a specific export job is approved. Cache geometry by appearance hash with proper access control.

Authoring contract: one glTF coordinate convention (+Y up, forward explicitly +Z for TLA runtime); meters, root at ground, canonical A-pose, normalized transforms and stable named bones; shared skin bind pose and identical joint mapping for garments; max 4 joint influences per vertex target; skeleton and topology versioned independently. Rigid items attach to family-specific sockets. Morphs for body/face must be propagated to skinned garments or restricted to tested shape bands. Separate body visibility masks prevent shirt/skin intersections; collision envelopes for hats/backpacks; no runtime physics cloth in P0. For expressions use 10 authored morphs (blink L/R, jaw open, smile, frown, surprise, brows, cheeks etc.) with authored compatible combinations, eye aim and mouth visemes; animation tracks semantic IDs, in-place locomotion (movement from sim), crossfades, upper-body masks. Explicit tail/ear/wing optional bones for each family. Test each certified part and garment against pose extremes and motion clips; reject unsupported combinations before purchase, explain compatibility in catalog.

Render baseline: React Three Fiber optional thin layer over Three.js; start Three.js GLTFLoader + AnimationMixer + SkeletonUtils.clone (shared skeleton validation), KTX2Loader and MeshoptDecoder [R17]. Fixed perspective or orthographic camera, stylized diffuse material/cel shading, soft fake contact shadow, consistent color pipeline. Start WebGL2; WebGPU optional not launch requirement. Use separate client animation scheduler and 1 Hz state simulation, event-driven movement, LOD and reduced-motion settings. No image/video generation in the frame loop. Browser target 30 fps on representative midrange device, 60 fps desktop goal; avatar <=25k triangles, <=4 material slots excluding gear, <=8 MB compressed, starter scene <=20 MB; target p95 frame <=33.3 ms with explicit camera/lighting and GPU profiling. These are proposed thresholds.

High quality art direction ("beautiful chibi", founder decision): proportions roughly 2–2.5 heads tall, large expressive eyes with highlights, soft rounded forms, clean stylized PBR or toon materials with rim light, no uncanny realism and no crude primitive shapes. Use actual images of Mochi/Piko/Bibi as design references; unify silhouette, eye highlights, proportions, material palette and face appeal. Establish 12 approved reference designs and 6 negative examples. Commission one beautiful mascot base and 5 original wearables before scaling. Build preview editor showing side/front and animation. Measure resemblance and appeal separately using blind owner feedback. If users expect exact human portraits, offer another family later, not untested morph freedom. No foundation-model training before measuring assembly coverage.

### 19.1 Character assembly: part library, CharacterDNA and the assembler (adopted 2026-12-15; built)
**Principle.** We do not generate a new 3D model per user. We assemble each character from commissioned, certified parts. The AI only chooses: it suggests a species, style words and colours, and the assembler picks parts. The same design keeps intelligence separate from graphics. The LLM outputs structured intent (`ActionProposal`: `speech`, `emotion`, `gesture`, `action{type,target_id}`). The life engine checks it, and the client plays pre-made animations. The LLM never produces geometry, animation frames or asset ids.

**Pipeline.** User or photo → style hints (species, ≤8 words from the library vocabulary, ≤5 colours) → assembler → 3 candidate looks (DNA) → client preview → user picks or shuffles → server validates the DNA → saved on the character. With a photo, only the foreground colours and user-chosen style words become hints. No face reading, and nothing inferred about age, ethnicity, body or personality (§14).

**Part library** (`tla.partlib.v1`, `assets/characters/<family>.parts.json`):
- body variants, species with default palettes, style vocabulary, morph ranges and curated palettes;
- forbidden pairs (art-review rules) and a triangle cap;
- parts, each with: `part_id@version`, slot (body, head, ears, tail, eyes, mouth, nose, cheeks, tuft, pattern), species, tags, `occupies` regions (two parts may not fill the same region), certified body variants, palette channels, triangles, `placeholder`, registry `asset_id` and licence provenance.

Clothes stay catalog items (equipment), not DNA, so changing a look never grants or removes purchases.

**`CharacterDNA v1`** (`tla.character.v1`): `family_id`, `rig_version`, `species`, `body_variant_id`, `parts{slot: part_id@version}`, `morphs` (bounded), `palette{fur, belly, accent, eye, cheek, nose}`, `style_id`, `texture_version`, `seed`, `revision`.

**Assembler** (`tla_behavior.assembly`, pure and deterministic):
- a constrained beam search, slot by slot: filter by species, body variant, region clashes, forbidden pairs and locked slots;
- scored by tag overlap plus a seeded tie-break, so the same hints give the same looks;
- requested colours snap to curated swatches (CIE Lab distance), keeping palettes harmonious;
- the triangle budget is enforced.

The server re-validates every saved DNA (`validate`: unknown, incompatible or clashing parts, wrong slot, morph out of range, over budget), with localized error codes.

**Coverage, honestly counted.** A raw product like "3 bodies × 20 faces × 30 hair × 50 outfits × 10 shoes × 20 accessories = 18 M" overstates real variety. Many combinations look alike, and conflicts remove many more. The cost driver is certification: every part × every body variant × pose extremes, plus clipping rules (long ears vs hats, coats vs tails). We therefore:
- report `coverage()`: exact valid combinations per species, by search;
- start with 1 body and 2 proportion presets;
- get variety cheaply from palettes and morphs.

Placeholder library today: 36 parts, 4 species. It yields 1,824 (bunny) to 7,936 (dog) valid part combinations before palettes and morphs.

**API.**
- `GET /v1/characters/parts/{family_id}`: the library plus coverage.
- `POST /v1/characters/assemble` with `{hints, count≤6}`: free, nothing saved.
- `appearance.dna` on character create/patch, validated.

**Placeholder rendering.** Until the commissioned `chibi_biped_v1` parts pass art review (§19, brief M1–M4), the client draws a DNA with the procedural animal (species, fur and belly colours, pattern). The DNA keeps every chosen part, so nothing changes server-side when the real parts arrive.

**Species scope (open decision 1).** Engineering supports any species as data. Human chibi (faces, hairstyles) is a separate family (`chibi_human_v1`) with its own library and roughly double the art cost. Recommended: launch with animal mascots and add humans after appeal tests.

**Technology choices and licence notes** (verify each in the asset registry before use):

| Technology | Use | Notes |
|---|---|---|
| VRM 1.0 + three-vrm (MIT) | Runtime avatar format, bone names | Adopted. Our rig adds ear/tail bones. |
| VRoid Studio | Prototyping only | Generic anime look; no server-side assembly. Check the terms of preset assets before any commercial use. |
| Three.js (MIT); React Three Fiber (MIT) | Renderer | Three.js adopted; R3F optional, no migration needed. |
| Mixamo | Reference motion only | Realistic proportions retarget poorly to 2–2.5-head chibi; files may not be redistributed standalone. Prefer authored or CC0 clips. |
| Kenney, Quaternius (CC0) | Graybox and tests | Safe licence, but not the target look (rejected for production art). |
| Blender Python API | Batch normalization, validation and renders of parts | Adopted for the asset pipeline (asset registry `validate`). |
| FLUX.1 [schnell] (Apache-2.0) / FLUX.1 [dev] (non-commercial weights) | Concept and texture ideas | Schnell OK; dev needs a commercial licence for product use. Runtime recolouring uses palette masks, not image generation. |
| ComfyUI (GPL-3.0) | Internal art tooling | Keep it as an internal tool, not linked into our product. |
| Colyseus (MIT) | P2 multiplayer rooms | Acceptable alternative to Nakama for visits. `target: friend_001` needs P2 social entities. |
| LLM + memory + life engine | Intelligence | Adopted: structured `ActionProposal`, deterministic engine. |
| PostgreSQL (+ Redis later) | Data | Adopted. Redis only when presence or fan-out needs it. |
| Marketplace packs (e.g. Gumroad) | Parts and wearables | Require explicit rights for client delivery, modification and in-app resale. Many "commercial use" packs exclude resale. Registry rights review is mandatory. |

## 20. Environment Factory — background generation, room assembly and interaction (new; normative)
### 20.1 Environment product levels
- L0 static backdrop: AI-generated scenery at fixed camera with authored neutral floor/ground, separate 3D character, simple contact shadow. Fastest launch option; no scenery collision or object use implied.
- L1 hybrid 2.5D (P0 target): 2–4 depth layers, fixed camera or small parallax, ground plane and optional foreground occluder, particle/weather and lighting presets; limited interactive furniture is real 3D. Relative depth maps assist composition, never determine collision/nav. Fixed camera limits disocclusion artifacts. Fallback to L0 if segmentation/depth QA fails.
- **P0 decision (v0.4):** the first room is a newly art-directed `room.cozy.v1` in the beautiful-chibi style (soft shapes, warm light, readable silhouettes), built as L2 with L1 backdrop layers outside the window. The earlier Kenney furniture room is graybox only and is retired. The procedural neon city (`env_neon_city`, `env_neon_rain`) is kept as a later paid district/theme and must be re-wrapped in `EnvironmentDNA` before sale.
- L2 modular 3D room (one canonical template in vertical slice): authored floor/wall mesh, furniture GLBs, anchors, colliders, navigation, props. Background image is window/skybox/wall material, not the physical room layout. L2 expands to three templates in closed beta. Future L3 shared zones use the same asset and scene contracts, separately scalable servers.

### 20.2 Generation and content pipeline
1. Prompt or user-owned place photo, select style/theme, validate consent and moderation. Generate scenic backdrop without characters, logos, foreground interactive props or readable text; use target camera and horizon. For commercial themes generate once offline, review, publish reusable bundle; do not incur generation per user activation. Personalized scenes generated on explicit request with quota/cost cap.
2. For hybrid backdrop generate 1536x1024 master or tested aspect ratios; obtain masks through authored masks or SAM 2.1 (prompted segmentation); Depth Anything V2 Small relative depth for optional parallax. Fill exposed holes with image-edit API using mask; color-match layers. Generate alpha PNG then optimized WebP/AVIF where supported. Validate seams, occlusion, disocclusion, palette, lighting direction and safe camera range; keep static fallback. No depth model needed for fixed backdrops or authored 3D rooms.
3. Select room template and item IDs from approved asset registry. AI suggests a structured theme and placement list; deterministic layout solver uses 0.25 m grid or anchor points, floor boundary, occupancy AABBs, rotation whitelist, clearance, door and path constraints. Start with template anchors rather than learned layout. Never execute model-generated JavaScript or Blender Python. If no valid layout, use template defaults and expose manual editing.
4. Compile `EnvironmentDNA`: stable theme/template IDs and versions, projection/camera preset, background layers with transforms and depth order, lighting preset (ambient/key color, intensity), weather/effect IDs, ambient sound ID, grid/room bounds, placed furniture IDs/transforms, interactable anchors, generation job ID, seed and revision. JSON Schema validates numeric ranges, finite values, world units and ownership. All refs resolve to approved manifests; background and interactive scene separate.
5. Client renders layers plus ground, contact shadow, foreground occlusion, character and props with consistent projection. L2 render sky/wall textures plus 3D room. Day/night change shader colors, lamp emissive strength, sky preset and ambient loops; rain/snow particle systems; no per-frame AI calls. Reduced motion, mute and lighting controls. Keep background generation independent from physics.
6. Preview camera and scene, verify safe placement, walkable path to spawn/door/required interaction anchors, no props floating/overlap; server accepts layout revision via optimistic lock and entitlement validation. Persist environment instance, exact versions and item ownership; switching themes never loses inventory, optionally saves layouts per theme. QA tests cold/warm load, 30-min mobile session and graphics fallback.

Example EnvironmentDNA (illustrative):
```json
{"schema":"tla.environment.v1","template":"room.cozy.v1","theme":"theme.sakura.v1","mode":"hybrid","camera":"room.fixed.v1","layers":[{"asset":"bg.sakura.far@1.0.0","depth_order":0,"parallax":0.02}],"lighting":"spring.day","weather":"petals","placements":[{"instance_id":"chair_01","asset":"furniture.chair@1.0.0","position_m":[1,0,0],"yaw_deg":90,"anchor":"sit"}],"revision":1}
```

### 20.3 Interaction and navigation
Asset `affordance` metadata maps semantic actions to anchors, required compatible family/animation, preconditions, occupancy, approach pose, duration, release/interrupt policy. Example: chair `sit` anchor, book `read` held prop, bed `sleep` with alignment, guitar `play` with hand sockets. Character utility planner only sees valid owned and reachable affordances. Use grid A* initially for single room; Recast Navigation WASM (recast-navigation-js) later for complex modular rooms [R18]; Rapier JS optional for collision/physics, not necessary for decorative 2.5D. No path through AI-image furniture. Server validates semantic actions and ownership; clients animate locally, authoritative zone simulation later. Room editor must preview placement and reject invalid shapes; if moving an occupied item, release action safely and reroute.

Theme shop: SKU can grant scenery + lighting + effects, or interactive room bundle with included item grants. Separate fixed scenery from purchasable furniture. Preview theme with actual character in it before purchase. One checkout may grant bundle entitlements atomically, with per-item provenance and duplicate-ownership policy. No recurring fees for previously purchased theme unless clearly optional ongoing AI services. Test background prices $0.99–2.99; animated themes $2.99–4.99; interactive room bundles $4.99–9.99; personalization $4.99–9.99. Hypotheses, not market prices.

## 21. Model and inference architecture (new; normative)
Use provider adapter + pinned model ID/revision. At runtime record job ID, purpose, exact model/config/prompt version, input/output artifact hashes, latency, billed units, cost, moderation result and acceptance; exclude raw private prompts/photos from logs by default. Model registry approval separate from asset approval. No assumption that a public model card covers all dependencies or training data. API availability/prices/retention vary by account and region. Benchmarks required before production promotion.

| Task | First implementation | Local / alternative candidate | Decision and constraint |
|---|---|---|---|
| Vision -> structured attributes and catalog IDs | OpenAI vision-capable text model with strict JSON schema; use a small model verified in project | optional Qwen3-VL-4B-Instruct via Transformers; not required | compare schema adherence, visual feature accuracy, speed; user earlier preferred non-Qwen option; no biometrics or personality inference |
| Concept, scenery, inpaint | OpenAI Images API, benchmark `gpt-image-2.6-sunburst` or `gpt-image-2.5-sunburst` where available [R19–R20] | FLUX.1-schnell (Apache-2.0 model card) for text-to-image offline drafts [R21]; reference editing needs separate model | do not promise identical output to ChatGPT UI; test acceptance and paid retries; no custom training now |
| Segmentation | SAM 2.1 Hiera tiny/small checkpoints and explicit prompts | authored masks / simple foreground cutout | Apache-2.0 checkpoint/code per repo [R22]; small local batch, benchmark |
| Relative depth | Depth Anything V2 Small | authored layer depth or flat static background | Small Apache-2.0; Base/Large/Giant CC-BY-NC [R23]; BLOCK larger variants in commercial pipeline |
| Asset semantic retrieval | tags + exact cosine, optional SigLIP2 base patch16-256 [R24] | vision descriptions + BM25; local encoder | checkpoint/dependency terms confirm; no identity matching; separate index per encoder revision |
| Layout and DNA | constrained JSON with allowlisted parts; deterministic solver | local small LLM optional | validation and seeded search are authoritative; LLM optional |
| Static 3D prop generation | deferred; evaluate TRELLIS.2-4B [R25] | Meshy/Tripo for approved vendor trial | TRELLIS.2 reports MIT model and code; verify dependencies and actual 24GB fit, no production claim; no arbitrary avatar in P0 |
| Direct rigged 3D generation | research only AniGen [R26–R27] | commercial API trial if funded | source license does not cover research-only dependencies; BLOCK commercial use until cleared; not needed for assembly |
| Geometry/texturing comparison | Hunyuan3D 2.1 [R28] | staged shape/texture tests if permitted | custom community license includes geographic/other conditions, repo notices require review; do not choose global default |
| Dialogue/action reasoning | hosted small text LLM with structured action proposal | benchmark permissively licensed small instruct model once usage justifies hosting | no calls for idle actions; token cap, interruption, policy, output allowlist |
| Speech | LiveKit cascaded STT -> LLM -> TTS; OpenAI `gpt-live-transcribe` for live microphone streams and `gpt-transcribe` for committed turns/files, or approved streaming STT, preset TTS [R29–R30] | whisper-family local STT / other licensed synthetic TTS after language tests | EN/JA/VI all P0; compare provider endpoint, billed minutes, latency, voice licensing; no voice cloning |
| Lip sync | volume envelope fallback + authored visemes; timed phonemes when provider supports | Rhubarb offline mouth cue tool [R31] | Rhubarb not assumed real-time or Japanese quality; benchmark mapping to 3D blendshapes |
| Moderation | provider text/image moderation + application policy and human escalation | local classifier optional | all user uploads, generated public assets, chat and sharing; no private data leakage |

RTX 3090 (24 GB) lab path: Ubuntu/Linux CUDA, per-model isolated venv/container with pinned PyTorch/CUDA drivers, use sequential GPU workers; baseline SAM2/depth/encoder first. FLUX 12B FP16 weights alone ~24 GB decimal excluding activations/text encoders; offload or tested quantization required; do not promise full GPU pipeline. TRELLIS.2 official hardware and CUDA dependencies checked when installing; measure peak `torch.cuda.max_memory_allocated`, reserved VRAM, total wall time, failure rates and host RAM. 4090 also 24 GB; faster compute but not increased VRAM. Do not share restricted lab GPU resources without authorization. Cloud APIs are an initial quality baseline; fal account had exhausted credits in earlier trial, no vendor-generated mesh result was obtained. No billable generation performed for this revision. GPU local cost = watt-hours + amortization + maintenance + queue capacity; compare per accepted output, not cost per attempt. Hosted generation first; switch only if local wins quality/cost at required throughput and licensing. No need for training data or LoRA until measurable failure of art consistency/attribute mapping; if needed train on owned/cleared renders with consent, separate training rights and evaluation split; never reuse private user photos by default.

### 21.1 Concrete deployment stack and ownership boundaries
| Layer | Chosen starting stack | Responsibility / constraints |
|---|---|---|
| Web | TypeScript, React, Vite, Three.js, Zustand, TanStack Query; CSS responsive | typed contracts, scene renderer, editor, animation; no secret/payment state authority |
| 3D pipeline | Blender headless Python, glTF/GLB, glTF-Transform, meshoptimizer, KTX2/Basis, Khronos validator | immutable exports, rig/socket checks, preview thumbnails; never run arbitrary supplied scripts |
| Backend | Python 3.12 + FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, asyncpg | modular monolith API: auth, factory, catalog, entitlement, scene, life |
| Worker | Redis + RQ (or validated durable queue), Python, separate GPU runtime | stage checkpoints, retry only transient failures, idempotency, per-job budgets; SQL source of truth |
| Database/search | managed PostgreSQL supported major, JSONB, pgvector optional, SQL FTS | metadata, state, versioned registry, memory and ledger; namespaces/RLS or explicit scoped access, backups |
| Storage | S3-compatible object store, CDN, signed URLs, managed KMS | quarantine/source/approved/private buckets; content hashes; immutable version IDs |
| Models | OpenAI SDK adapters, PyTorch/Transformers/Diffusers isolated where needed, Pillow/OpenCV | version/price/license registry, image preprocessing, evaluation; no direct provider call from browser |
| Scene | Three.js; grid A* P0, recast-navigation-js later; Rapier optional | server-approved layouts, client rendering, no AI collision geometry |
| Realtime | authenticated WebSocket events; LiveKit/WebRTC opt-in voice | delta/snapshot, separate ephemeral/durable events, cancel tokens |
| Commerce | Stripe Checkout sandbox first, webhook signature check, PostgreSQL transaction ledger | real payments gated by policy/legal review; native StoreKit/Play Billing later |
| Auth/ops | OIDC managed identity, Docker Compose dev, managed containers/DB/CDN in suitable Japan region, OpenTelemetry, CI | secrets, TLS, metrics, PII redaction, backups, rollbacks; no K8s now |
| Future multiplayer | Nakama or equivalent authoritative zone service | only after private-room metrics; keep transport-independent scene/state contracts |

Pin exact package versions and model revisions in lockfiles after smoke tests; no claims of tested integration yet. Proposed repo additions: `packages/asset-contracts`, `packages/scene-runtime`, `workers/asset-ingest`, `workers/character-factory`, `workers/environment-factory`, `tools/blender`, `tools/asset-validator`, `assets/registry-manifests`, `research/model-eval`, `apps/admin`. Store GLBs in object storage not large base64 JSON. Admin preview and rights workflow precede public catalog. Interfaces: `AssetRegistry.resolve(id,version,scope)`, `CharacterFactory.propose(photo_ref,family,style,budget)`, `compile(dna)`, `EnvironmentFactory.propose(prompt,template,budget)`, `validate_layout(scene,entitlements)`, `ModelGateway.invoke(task,input,budget)`, `LifeEngine.valid_actions(state,scene,inventory)`. Each returns typed success/error with artifact refs, validation and cost; none may grant purchases.

## 22. API, acceptance tests, and rollout extensions (new; normative)
Extend §10: `GET /v1/assets/search` (approved compatible metadata only); `POST /v1/characters/jobs` with optional concept and family; `PUT /v1/characters/{id}/appearance` versioned DNA, checks equipped items; `POST /v1/environments/jobs` (prompt/photo_ref, theme style, template, budget id); `GET /v1/environments/jobs/{id}` (stage, preview, cost, error); `PUT /v1/rooms/{id}/environment` (built; entitlement check, add expected_version) — replaces the proposed `POST /v1/rooms/{id}/theme`; `GET /v1/themes` preview metadata; `GET /v1/rooms/{id}/scene`; `PUT /v1/rooms/{id}/layout`; admin-only `POST /v1/admin/assets/import`, `POST .../{id}/validate`, `POST .../{id}/approve`, `POST .../{id}/publish`. All writes idempotent; prices verified server-side; quotas checked before paid calls. Job states queued, processing, awaiting_review, ready, failed, cancelled; explicit accepted selection commits durable user instance. WSS events `asset.published` (admin), `environment.job_updated`, `room.environment_changed` (built name), `room.layout_changed`, `appearance.changed`; no raw private media in events. On reconnect, fetch snapshot. Bundle transactions grant all or none; refunds revoke only entitlements originating from that order, retain separately purchased items. Existing wardrobe items stay in inventory if no longer equipped.

New feasibility gates (targets, not results):
| Experiment | Procedure | Success criterion |
|---|---|---|
| A0 source/license | import 30 candidate assets across 3 sources; record per-item rights and snapshots | 100% published dependency closure approved; unknown/NC blocked; no unlicensed asset delivery |
| A1 hero rig | commissioned biped with 5 parts, 5 wearables, 8 animations, 5 expressions | artist acceptance, 100% valid GLB/weights/socket checks, no severe clip in certified poses |
| A2 photo mapper | the E1 corpus (60 consented images: 30 human, 15 dog, 15 cat) plus 10 object/other, 3 candidate DNAs each; blind compare rules vs VLM+retrieval | >=80% owners rate chosen character appeal >=4/5, resemblance/inspiration >=4/5 separately; >=95% valid assembly; p95 <=30s without concept generation, <=120s with; costs logged |
| A3 backgrounds | 30 prompts/photos across 10 themes; static vs hybrid, evaluate same fixed camera and parallax | >=80% acceptable scenery rating; no severe foreground occlusion/seams in supported camera, fallback for failures; p95 <=120s generated theme; cost/accepted recorded |
| A4 room solver | 100 randomized valid/invalid placements, accessibility and occupancy | reject all invalid placements; no unreachable required interaction anchors in approved layouts; deterministic results |
| A5 cross-system | buy theme + wearable in sandbox; equip, change themes, reload, refund, reset appearance | correct grants, no duplicated/revoked unrelated rights, stable character ID and memory, no invalid attachments |
| A6 model comparison | frozen corpus, exact version/config, 3 repeats where stochastic; local/API | report acceptance, p50/p95 latency, VRAM, cost/accepted, policy issues and license status; no selection solely by vendor benchmark |
| A7 mobile | cold/warm cache, 2.5D and 3D room with 1 avatar, 30-min sessions | >=30 fps target and p95 frame <=33.3ms, initial assets <=20 MB, no crash; validate on named hardware |

Cost revision: theme assets generated once and reused across purchasers; personalized themes cost per accepted creation = total image/inpaint/segmentation/depth/QA/retry costs / accepted themes. Illustrative $0.30 generation with 70% first-pass acceptance and independent full retries gives ~$0.43 generation cost per accepted asset, before review/storage; this is a scenario not provider price. A $2.99 theme at assumed 15% deductions yields $2.54 net before generation/support/fixed costs. Track asset production cost per SKU, payback = art+QA cost/(net revenue per sale - variable incremental cost), conversion/ARPPU, personalized-generation quota and free-tier AI usage. Existing §12 scenario remains a baseline excluding additional personalized background costs; add actual per-MAU amortized environment generation and storage once measured. Do not use continuous AI image generation for day/night or idle scenes.

Implementation order (gated, not time promise): (1) source/rights registry and one professional biped rig; (2) client runtime/animations and 5 wearable assets; (3) character assembly plus photo feature mapper; (4) one interactive room and 3 background themes, renderer/scene validation; (5) AI-generated theme and layout job; (6) life engine/chat/voice; (7) sandbox catalog/ownership/purchases; (8) closed beta, polish, expand to 10 themes and 3 rooms after quality gate. User's future shared world deferred; no generative 3D dependency in MVP. Owner decision required on art commissioning budget, final first family, provider account/region, allowable generation costs, launch markets and age policy. Do not mistake a nice concept render for a playable asset.

## New research references — checked 2026-12-11
- R1 Kenney support/asset licensing: https://kenney.nl/support (asset catalog partly robots-blocked)
- R2 Quaternius base characters: https://quaternius.com/packs/universalbasecharacters
- R3–R4 Quaternius animations: https://quaternius.itch.io/universal-animation-library ; https://quaternius.itch.io/universal-animation-library-2
- R5–R7 KayKit animation, characters and catalog: https://kaylousberg.com/game-assets/character-animations ; https://kaylousberg.com/game-assets/characters-adventurers ; https://kaylousberg.com/game-assets
- R8 Poly Pizza terms: https://poly.pizza/docs/tos
- R9 Poly Haven asset license: https://polyhaven.com/license
- R10 ambientCG license: https://docs.ambientcg.com/license/
- R11 VRoid guidelines: https://vroid.com/en/studio/guidelines
- R12 Mixamo FAQ: https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html
- R13 Fab EULA: https://www.fab.com/eula?lang=en
- R14 Objaverse-XL dataset card: https://huggingface.co/datasets/allenai/objaverse-xl
- R15 pgvector: https://github.com/pgvector/pgvector
- R16 Khronos validator: https://github.com/KhronosGroup/glTF-Validator
- R17 Three.js GLTFLoader: https://threejs.org/docs/pages/GLTFLoader.html ; glTF-Transform project: https://gltf-transform.dev/
- R18 Recast JS: https://github.com/isaac-mason/recast-navigation-js
- R19–R20 OpenAI image guide and pricing: https://developers.openai.com/api/docs/guides/image-generation ; https://developers.openai.com/api/docs/pricing ; model card https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst
- R21 FLUX.1-schnell model card: https://huggingface.co/black-forest-labs/FLUX.1-schnell
- R22 SAM 2: https://github.com/facebookresearch/sam2
- R23 Depth Anything V2: https://github.com/DepthAnything/Depth-Anything-V2
- R24 SigLIP2 model card: https://huggingface.co/google/siglip2-base-patch16-256
- R25 TRELLIS.2: https://github.com/microsoft/TRELLIS.2
- R26–R27 AniGen and third-party licenses: https://github.com/VAST-AI-Research/AniGen ; https://github.com/VAST-AI-Research/AniGen/blob/main/THIRD_PARTY_LICENSES.md
- R28 Hunyuan3D 2.1: https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 ; https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1/blob/main/LICENSE
- R29–R30 LiveKit voice pipelines and OpenAI transcription: https://docs.livekit.io/agents/models/pipelines/ ; https://developers.openai.com/api/docs/models/gpt-transcribe
- R31 Rhubarb lip sync: https://github.com/DanielSWolf/rhubarb-lip-sync
- Optional VLM candidate: https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct (not required, license/dependencies to confirm)

Research scope: documentation and model cards only, not downloads, direct asset inspection, GPU experiments, cost quotations or legal review. Confirm actual terms/availability at procurement and record exact revisions. Some links are implementation candidates, not a claim of completed integration. All engineering thresholds, asset counts and pricing are proposals.

## Sources (official documentation and vendor descriptions, checked 2026-12-10)
S1–S20 as below; S22–S37 restored from v0.3 (legal and market-entry sources, re-verify before launch).
- S1 — Qwen-Image-Edit model card: https://huggingface.co/Qwen/Qwen-Image-Edit
- S2 — Meshy API pricing: https://docs.meshy.ai/en/api/pricing
- S3 — Meshy rigging API: https://docs.meshy.ai/en/api/v2/rigging
- S4 — Tripo rigging and pricing: https://developers.tripo3d.com/en/models/rig ; https://developers.tripo3d.com/en/pricing
- S5 — VRM Consortium: https://vrm-consortium.org/en/
- S6 — VRM Animation: https://vrm.dev/en/vrma/
- S7 — three-vrm and license: https://github.com/pixiv/three-vrm ; https://github.com/pixiv/three-vrm/blob/dev/LICENSE
- S8 — Live2D SDK publication license: https://www.live2d.com/en/sdk/license/
- S9 — LiveKit Agents / OpenAI integration: https://docs.livekit.io/agents/integrations/openai/
- S10 — Godot license/FAQ: https://docs.godotengine.org/en/stable/about/faq.html
- S11 — Nakama authoritative multiplayer: https://heroiclabs.com/docs/nakama/concepts/multiplayer/authoritative/ ; https://github.com/heroiclabs/nakama
- S12 — Roblox avatar marketplace: https://create.roblox.com/docs/marketplace
- S13 — Finch shops: https://help.finchcare.com/hc/en-us/articles/37935977276813-Shops-in-Finch-Outfits-Travel-and-More
- S14 — Beni photo-to-character: https://thebeni.ai/answers/make-ai-character-from-photo
- S15 — Mocha photo-to-pet: https://mocha.casa/app
- S16 — OpenAI API pricing: https://developers.openai.com/api/docs/pricing
- S17 — LiveKit inference pricing: https://livekit.com/pricing/inference
- S18 — Apple review guidelines: https://developer.apple.com/app-store/review/guidelines/
- S19 — Google Play payments policy: https://support.google.com/googleplay/android-developer/answer/9858738?hl=en
- S20 — VRoid guidelines: https://vroid.com/en/studio/guidelines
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
- S37 — Vietnam PDPL: https://fpf.org/wp-content/uploads/2026/01/January-2026-FPF-Issue-Brief-Making-Sense-of-Vietnams-Latest-Data-Protection-and-Governance-Regime-1.pdf ; https://cms.law/en/int/legal-updates/demystifying-vietnam-s-new-laws-regulating-data-and-navigating-key-compliance-for-businesses
