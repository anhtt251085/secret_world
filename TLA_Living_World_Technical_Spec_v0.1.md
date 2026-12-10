# TLA Living World
## Product, feasibility and engineering specification — v0.1
**Date:** 2026-12-10 | **Status:** Proposed, research-informed; no prototype or customer validation yet

## 1. Executive decision
Build an AI-native virtual-life game: a photo becomes a stylized living character that communicates, acts autonomously, inhabits a personal room, and can wear and use purchased items. Later, the same character, identity, inventory and behavior move into a shared world. Items are the primary revenue hypothesis; optional paid AI usage is a cost-control mechanism, not the core proposition.

**Recommended first release:** browser-based, responsive 3D personal room; one customizable humanoid chibi character per account; text and opt-in voice; limited catalog; daily simulated activity. Build a dog/cat feasibility spike in parallel, not a second full production pipeline. If pet prototypes outperform humanoids in the acquisition test, switch the first-release family before investing in the catalog. Start with adults and user-owned photos or original characters. No public social world, trading, randomized paid rewards, real-person impersonation, or unlimited voice at launch.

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
- One stylized humanoid body family; 3 skin palettes, 8 hair presets, 6 eye presets and configurable colors/morphs as initial art targets; include starter items. Do not promise exact identity reproduction. Pet spike: one quadruped family, test cat and dog separately for fit.
- Create name, personality preset, voice preset and preferred language (English/Japanese evaluation; Vietnamese next subject to quality tests). Private editable memory and reset.
- Render character in a cozy room, with idle, walk, sit, sleep, wave, laugh, surprise, think, dance, read, play and talk. Target 12 authored/retargeted clips, 5 expressions, blink/gaze/breathing, lip motion, smooth transitions and interruption.
- Interact by text, push-to-talk, touch/click, and explicit commands such as play, read or sit. Character can independently perform safe, available actions. Simulated life continues at a coarse level while absent; show a short recap, not a fake claim that the character was literally awake.
- Catalog: 20 authored items including 5 starter items; clothes, hats, accessories and furniture. Preview, equip, unequip, place, persist. One direct-purchase sandbox flow before accepting real money.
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
- `family_id`: `chibi_human_v1`, future `pet_dog_v1`, `pet_cat_v1`; `rig_version`, `body_variant`, `morph_limits`, `mesh_topology_version`, `uv_version`.
- Humanoid: VRM standard mapped bones; pets: owned named skeleton and glTF animations; coordinate units meters, explicit forward convention, rest pose, root-motion convention and animation semantic IDs.
- Named sockets: `head`, `neck`, `hand_l`, `hand_r`, `back`; pets have `head`, `collar`, `back` with family-specific transforms. Skinned clothes share approved topology/weights; rigid items attach to sockets. Body masking and clothing layer rules prevent overlaps. No universal garment claim.
- Facial expressions: neutral, joy, sadness, surprise, curious; vowel morphs A/I/U/E/O for humanoid, jaw/open-close for pets as appropriate; optional viseme timing or amplitude fallback. Blend shape weights clamped; explicit gaze target and blink.
- Asset budgets (targets): avatar <=25k triangles, <=4 material slots excluding equipped items, <=2 x 1024 texture sets; compressed avatar download <=8 MB; room+initial avatar <=20 MB; device-dependent quality and LOD. Validate on selected midrange devices, not just development GPU.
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

## 8. Interaction and voice protocol
- Push-to-talk -> VAD/stream STT -> conversation context retrieval -> streaming LLM -> streaming TTS -> audio playback. Play immediate listening/ack animation; synchronize viseme track to audio clock, not network arrival. Interrupt by cancelling upstream generation and pending animation/audio.
- WebRTC through LiveKit with short-lived room credentials scoped to account/character. No always-on mic; visible recording state, opt-in, mute, stop and text alternatives. Use synthetic preset voices, not impersonation or unauthorized voice cloning. Disclose synthetic speech.
- Latency targets: text first token p95 <=1.5 s; voice first audible response p50 <=1.2 s and p95 <=2.5 s after end-of-turn; interruption audio stops p95 <=250 ms. Measure Tokyo-region network and representative devices; fall back to text on failure. These are targets, not current measurements.
- Each turn has `turn_id`, sequence, cancellation signal and idempotency key. Stream text and audio independently. Persist final approved message and accepted action only. No uncontrolled auto-conversation while user is absent.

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

## 14. Security, privacy, safety and rights
- Start adult-only private beta; verify age policy, data privacy and consumer protections for target markets, including Japan APPI, before launch. Not a legal opinion. Native digital-item purchases generally require platform billing subject to country-specific exceptions [S18–S19].
- User must have rights to images; reject unauthorized public-figure impersonation, sexualized minors, abusive content and prohibited IP. Licensed original art; explicit asset provenance and supplier terms; review model weights, training restrictions, output-use rights, redistribution and geography. Do not assume open code means commercially licensed weights.
- Use clear AI disclosure; character must not claim consciousness or imply it suffers when user is absent. Avoid manipulative intimacy, exclusivity and guilt, especially for vulnerable users. User-controlled personality and memory, safe response policy, no medical/financial advice persona.
- Content moderation at upload, generation, text/voice response and shared publishing; human review/report queue, appeals and takedowns. No private photo/audio in public spaces by default. Input photo stored briefly, microphone only when explicitly active, vendor retention settings reviewed; deletion/export controls and documented backup expiry.
- Protect signed URLs, JWT scopes, row ownership, upload decoding, sandboxed asset inspection, SSRF protections, rate limits, prompt injection resistance, supply-chain scanning and admin RBAC/MFA. Payment webhook signatures and replay protection; ledger reconciliation. Audit security without logging unnecessary personal content.

## 15. Proof-of-concept experiments and gates
Run these before full development; all thresholds are proposed and subject to pilot learning.
| Experiment | Method | Gate / stop condition |
|---|---|---|
| E1: Photo resemblance and asset generation | 60 consented photos: 30 human, 15 dogs, 15 cats; compare template mapper, managed image-to-3D, and image preview. Blind owner rating; separate species metrics. | >=80% rated >=4/5 resemblance/style; >=95% template output validates; no severe content errors; p95 accepted generation <=120 s target; cost <=$0.50 per accepted avatar target. If low, improve template UI or pivot family. |
| E2: Wearables and animation | 10 avatars/body variants × 20 items × 12 poses/clips; evaluate compatible combinations and reject invalid ones. | >=98% compatible combos no visible major clipping; zero broken rigs or incompatible equipped items; manual exception count tracked. |
| E3: Behavior and voice | 200 scripted interactions in EN/JA, 30 testers; interruption, mood, memory, day rollover and idle. | >=95% valid action execution, no unauthorized actions; voice and text latency targets in §8; >=80% user rating of lifelike responsiveness >=4/5. |
| E4: Long-run simulation | 1,000 seeded virtual characters × 30 simulated days, random room/item changes, repeated/reordered events. | No invalid state/duplicate entitlements, deterministic replay, bounded CPU/LLM calls; offline progression <=1 s p95 for 7-day catchup on test host. |
| E5: Performance | Midrange Android, iPhone, desktop browsers; weak network, cache cold/warm; 10 avatars in scene as early world spike. | >=30 fps p95 frame-time <=33.3 ms during standard single-room test (target); asset budgets; no crashes in 30-min session. Document device list. |
| E6: Commerce | Sandbox purchases, duplicate callbacks, network loss, refund, chargeback, incompatible item and account deletion. | 100% correct entitlement and ledger reconciliation for test cases; no client-side grant; zero cross-account reads. |
| E7: Market | 100–300 adult beta users; compare human/pet interest before launch; tracked opt-in usage and real purchases after compliant launch. | Internal target D1 >=35%, D7 >=20%, D30 >=10%; >=30% equip nonstarter item; test whether item revenue covers measured variable costs. Not market benchmarks; revise after data. |

Cost/quality dashboard: accepted avatar cost, generation retry rate, billed voice minutes, cost per user and p95, LLM tokens per turn, model errors, memory errors, action invalidation, render FPS, crash rate, item attach errors, fraud/refunds, daily/weekly retention and paid conversion. Use experiment IDs and immutable configurations. Do not launch paid acquisition until retention and cost gates are satisfactory.

## 16. Implementation plan and acceptance deliverables
Indicative effort, not a delivery promise. Solo founder plus contract 3D artist may require 12–20+ weeks; a small experienced team of 2–4 can parallelize; revisit after E1/E2.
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

Open decisions: (1) first character family (recommended humanoid chibi for wearables; dog/cat spike), (2) adult beta markets/languages (EN/JA proposed), (3) art direction and exact similarity requirement, (4) free creation subsidy and voice allowance, (5) model-provider retention/license review, (6) native vs browser launch after performance and conversion tests. No irreversible vendor or engine commitment until gates.

**Go/no-go recommendation:** GO for a two-week feasibility sprint; NO-GO for building a full social world or training models now. The highest-risk hypothesis is a photo-personalized avatar that still accepts the same item catalog. Demonstrate that first, alongside willingness to return and purchase. 

## Sources (official documentation and vendor descriptions, checked 2026-12-10)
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
