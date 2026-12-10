# TLA Living World — Spec v0.1 evaluation and implementation plan
**Date:** 2026-12-10 | **Input:** `TLA_Living_World_Technical_Spec_v0.1.md` | **Status:** proposal for founder review

> **Update:** the findings here, plus further research and the EN/JA/VI language requirement, are folded into `TLA_Living_World_Technical_Spec_v0.2.md`. Where the two differ, v0.2 wins, especially on Vietnam entry, the companion safety layer, unit economics, and scope cut #4 below.

---

## Part A — Evaluation

### A1. Verdict
The spec is **sound enough to start the two-week feasibility sprint**, but not yet buildable as a 12-week MVP without about ten decisions and fixes (A4). Its strongest calls are right: standardized rig over generated meshes, a deterministic simulation with the LLM at the edges, no virtual currency, server-authoritative entitlements, and explicit go/no-go gates. Its main weaknesses are:
1. the resemblance gate is probably out of reach for a template pipeline;
2. the behavior engine's language and runtime are not decided;
3. voice is in P0 even though it is the costliest and riskiest part;
4. the scope is ambitious for a solo founder.

### A2. What is strong (keep)
- **Template-first avatar (§1, §6).** It is the only approach that keeps a shared item catalog working. The canonical asset contract (§6) is the most valuable IP in the document.
- **Hybrid intelligence (§7).** Utility planner plus validated semantic actions, with no LLM per tick. Proposals are treated as untrusted and the executor validates them. This is the right safety and cost posture.
- **Commerce discipline (§9, §11).** Append-only ledger, unique provider transaction IDs, no client grants, no loot boxes or virtual currency, no cash-out. It sidesteps most regulatory exposure, including Japan's Payment Services Act rules on prepaid instruments.
- **Measured gates (§15).** Each experiment has a stop condition, and costs are labelled as hypotheses.
- **Anti-overengineering (§4).** Modular monolith, no Kubernetes, multiplayer deferred.

### A3. Numbers checked
| Claim | Check | Result |
|---|---|---|
| Baseline $0.65/MAU | 0.10 text + 0.30 voice + 0.15 infra + 0.10 avatar | ✅ correct |
| Scenario table (Low / Mid / High) | 10k × rate × ARPPU × 0.85 − 6,500 | ✅ −5,225 / 300 / 8,800 |
| Break-even payer rate | 0.65 / (10 × 0.85) = 7.65%; / (10 × 0.70) = 9.29% | ✅ |
| Sustainable cost at 3% × $5 | 0.03 × 5 × 0.85 = $0.1275 | ✅ |
| Meshy credits | 30 + 5 + 12 × 3 = 71 | ✅ (but see A4-9) |
| 20B model at FP16 > 24 GB | 20e9 × 2 bytes ≈ 40 GB | ✅ |

**Inconsistency:** §12 says the free tier uses **5** voice minutes, but the $0.65 baseline assumes **15**. At 5 minutes the baseline is **$0.45/MAU**, so the mid-scenario contribution is $2,300, not $300, and the break-even payer rate is 5.3%. The spec should model the free tier it actually proposes, and show 15 minutes as a sensitivity case.

**Structural point the table hides:** every scenario except High is close to zero *before* fixed costs (art, moderation, salaries). Variable cost is therefore not the main lever. Catalog production cost per SKU and payer rate are. The spec has no **art cost per SKU** estimate. It needs one, because 20 items × N body variants × QA is the real recurring spend.

### A4. Issues to resolve (ranked)
**Blocking — decide before week 1**

1. **Resemblance gate vs template pipeline (§3, §6, E1).** With 8 hair presets, 6 eye presets, 3 skin palettes and bounded morphs, it is unlikely that 80% of users rate the 3D avatar ≥4/5 on *resemblance*. The 2D stylized preview will look much more like the user than the 3D avatar, which creates an expectation gap at the moment of activation.
   *Recommendation:* split the E1 metric into (a) 2D portrait resemblance and (b) "I recognise this as my character" for the 3D avatar. Show the 3D avatar as the primary result and the 2D image as a portrait or profile asset. Raise the preset counts if (b) fails, before considering freeform meshes.
2. **The behavior engine has no defined language or runtime (§7, §16).** `packages/behavior` sits between a Python backend and a TypeScript client. §7 asks for a 1 Hz server tick *and* client reconciliation, which means stateful per-room loops in a "stateless" monolith.
   *Recommendation:* see B2. A Python server-authoritative engine using **lazy, event-scheduled evaluation**, with one deterministic `advance(state, until, events)` function for both the active and offline paths. No 1 Hz loop. The client only presents and interpolates.
3. **Voice in P0.** Voice adds LiveKit, STT, TTS, VAD, barge-in, viseme sync and the largest cost line, and it is not needed to test the core hypothesis (avatar + items + autonomy).
   *Recommendation:* ship the alpha **text-first**. Run voice as a feature-flagged spike in weeks 5–6, and make it a P0 exit item only if E3 latency targets are met. The lip-sync amplitude fallback covers TTS-only playback.
4. **Starter items vs the entitlement model (§9).** `Equipment` requires an `entitlement_id`, but starter items have no order. Add `Entitlement.origin_type ∈ {starter, purchase, grant, promo}` with a nullable `origin_order`, and grant starter entitlements transactionally on character creation. `PlacedItem` must also reference `entitlement_id`.

**Should fix in spec v0.2**

5. **Determinism fields missing (§9 vs E4).** `CharacterState` needs `sim_version`, `rng_seed` / `rng_counter`, `routine_id` and `next_decision_at`; otherwise deterministic replay cannot be proven.
6. **VRM expression mapping (§6).** VRM 1.0 presets are `happy, angry, sad, relaxed, surprised` plus visemes `aa, ih, ou, ee, oh`. `curious` (and the `think` pose) are custom expressions. Define the mapping table in the contract, and define sockets as named child nodes of VRM humanoid bones, since VRM has no socket standard.
7. **API gaps (§10).** Missing:
   - upload completion / validation (`POST /v1/uploads/{id}/complete`)
   - character edit (`PATCH /v1/characters/{id}`)
   - memory reset (`POST /v1/characters/{id}/memories:reset`)
   - recap (`GET /v1/characters/{id}/recap`)
   - room read (`GET /v1/rooms/{id}`)
   - data export (`POST /v1/account/export`, promised in §14)
   - notification preferences
   - auth session endpoints (OIDC callback)
8. **Body-variant explosion (§6, E2).** The skinned-garment cost is items × body variants × re-weighting. Cap the MVP at **one body variant**, with proportion variety only through morphs that clothes are authored to follow (blendshape transfer), or at most two variants.
9. **Meshy/Tripo role (§5, §12).** Per-user image-to-3D conflicts with the template decision. State plainly that Meshy/Tripo are used for **R&D and item/prop drafting only**, and that per-user rigging cost is zero because the rig is shared.
10. **Photo legal class (§14).** Face photos can count as biometric or sensitive data in some jurisdictions (GDPR, if processed for identification; Illinois BIPA). The pipeline only stylizes, but the beta should be geo-restricted (e.g. JP plus selected EN markets, excluding Illinois/EU until reviewed). Add CSAM hash matching at upload and reject photos that appear to depict minors in the alpha.

**Minor**
- §8 "Tokyo region" and EN/JA: fine. Add a latency measurement from EN markets before choosing a single region.
- §3 asks for 12 clips, but 13 are named (idle, walk, sit, sleep, wave, laugh, surprise, think, dance, read, play, talk; "talk" is a layered gesture rather than a clip). Fix the count.
- §16, weeks 1–2: "one owned rig + 5 items + room + preview + 20-photo test + licences" is realistic only if the base rig starts from a licence-cleared VRoid/purchased base and the 3D artist is contracted **before** day 1.
- §15 E7 retention targets are good internal bars. Add an **activation** metric (upload → approved avatar ≥60%), since that is where a template pipeline usually loses users.
- No accessibility notes (captions for TTS, reduced motion, keyboard controls). Add them to P1.

### A5. Risk register (top 8)
| # | Risk | Likelihood | Impact | Mitigation / early signal |
|---|---|---|---|---|
| R1 | 3D avatar not "mine enough" | High | Critical | E1 split metric; preset UI; week-2 decision |
| R2 | Garment clipping across poses | Medium | High | 1 body variant, automated penetration test (B5), layer masks |
| R3 | Item revenue < variable + art cost | High | Critical | Text-first, 5-min voice cap, art cost/SKU tracking, E7 |
| R4 | Solo capacity / schedule slip | High | High | Strict scope cuts (B6), contract artist early |
| R5 | LLM proposes invalid/unsafe actions | Medium | Medium | Schema + executor validation; E3 ≥95% valid |
| R6 | Mobile browser FPS | Medium | High | Asset budgets, week-4 device test instead of week 9 |
| R7 | Photo/consent/legal incident | Low | Critical | Adult-only, geo-restrict, CSAM hash, 24 h deletion |
| R8 | Competitors (Beni, Mocha) ship similar | Medium | Medium | Differentiate on autonomy + persistent items; speed to E7 |

---

## Part B — Implementation plan

### B0. Decisions to lock on day 0 (recommended defaults)
| Decision | Recommendation |
|---|---|
| First family | `chibi_human_v1`, 1 body variant; pet = vendor-only spike (no rig work) |
| Alpha modality | Text-first; voice behind a flag |
| Behavior runtime | Python, server-authoritative, lazy evaluation (B2) |
| LLM provider | One hosted small model behind the `LLMGateway` adapter; structured output required |
| Image preview | One managed image-edit API; Qwen-Image-Edit local benchmark on the 3090 in parallel, not blocking |
| Auth | Managed OIDC (e.g. Auth0/Clerk/Cognito); age gate at signup |
| Hosting | Single region (Tokyo) managed containers + managed Postgres + managed Redis + S3-compatible storage |
| Languages | **EN, JA, VI all P0** (UI + dialogue + safety + catalog); contract native linguists for JA and VI |
| Beta markets | JP + EN (exclude EU/IL; CA/NY after legal sign-off); VN closed research test until a Vietnamese entity and G2 certification exist (spec v0.2 §14) |

### B1. Repository layout (refines §16)
```
apps/web/                     React + TS + Vite + Three.js + three-vrm + Zustand
  src/render/                 scene, cel shader, VRM loader, socket attach, LOD
  src/anim/                   track mixer (locomotion / upper-body / face / lips)
  src/net/                    REST client (generated), WS event stream, resume-by-sequence
  src/ui/                     onboarding, editor, chat, catalog, room edit, settings
services/api/                 FastAPI modular monolith (Python 3.12)
  app/modules/{auth,uploads,characters,generation,behavior,dialogue,memory,
               catalog,inventory,commerce,rooms,events,account}/
  app/core/{db,redis,storage,llm_gateway,telemetry,security}/
  migrations/                 Alembic
workers/avatar/               RQ worker: validate → preview → extract → fit → QA → publish
workers/scheduler/            RQ worker: due-decision wakeups, deletion jobs, photo TTL
services/voice/               (flagged) LiveKit agent → calls api internal orchestrator
packages/contracts/           JSON Schemas (actions, events, asset manifest, item);
                              OpenAPI exported from FastAPI → generated TS client
packages/behavior/            pure-Python deterministic planner + advance(); no I/O
assets/templates/chibi_human_v1/  VRM, manifests, clips (VRMA/GLB), expression map
assets/items/<sku>/           GLB, manifest.json, provenance.json, preview renders
tools/asset_qa/               validator CLI + headless render (Playwright) + Blender scripts
tests/{unit,contracts,assets,simulation,commerce,e2e,load}/
infra/                        docker-compose, CI, deploy config
research/E1..E7/              frozen protocols, raw scores, cost logs
```

### B2. Key technical designs to settle in week 1
**Behavior engine (one function, two uses).**
```
advance(state, until_ts, events[], world) -> (state', emitted_events[])
```
- The state carries `next_decision_at`. Actions have authored durations, and decisions happen only at action boundaries or on events (tap, chat, item placed).
- **Active room:** on WS connect/heartbeat or an incoming interaction, the API calls `advance(now)`, persists the result with an optimistic `version`, and pushes `action.started` with a start time and duration. The client plays the action and interpolates walk paths locally. A per-character Redis lock serialises advances, and `workers/scheduler` wakes characters whose `next_decision_at` has passed while connected. There is no fixed tick loop.
- **Offline:** the same `advance` runs on login. Periods older than 24 h are aggregated (daily routine buckets), and the number of steps is capped. The recap is built only from emitted events.
- **Randomness:** counter-based seeded RNG (`hash(seed, counter)`), so replay is deterministic and reorder-safe given the same event order. This makes E4 a pure unit/property test with no infrastructure.

**Dialogue turn.** Steps: `POST interactions{turn_id, idempotency_key, text}` → retrieve memory → prompt (system + persona + state + retrieved facts, with user text quoted as data) → LLM structured output (`speech, emotion, gesture, action?, memory_candidates[]`) → schema validation → executor (allowed action? object exists, owned, free? state version?). Then stream `dialogue.delta` over WS, followed by `action.started`. A cancel sets `dialogue.cancelled`. Only the final message and the accepted action are persisted.

**Asset contract as code.** `packages/contracts/asset_manifest.schema.json` and `item.schema.json`, plus a Python validator used both by the worker and in CI over `assets/`. Sockets are child nodes named `socket_<id>` under the mapped VRM bones.

**Commerce.** Steps: Stripe Checkout session → webhook (signature + `event.id` dedupe table) → one DB transaction that inserts the ledger row (unique `provider_txn_id`) and the entitlement (unique `grant_key = order_id:sku`) and emits `item.granted`. A refund appends a ledger row, revokes the entitlement, and auto-unequips or unplaces the item.

### B3. Schedule
Assumes the founder (full-stack) plus one contract 3D artist from day 1. Each stage ends with a go/no-go review. Week numbers are for a 2–4 person team; for a solo founder, multiply by about 1.5.

#### Stage 0 — Days 1–3: setup
- [ ] Lock the B0 decisions; sign the artist contract; buy/licence the base rig and 3 room props; register vendor accounts (image edit API, LLM, Stripe test mode, OIDC).
- [ ] Monorepo skeleton (B1); docker-compose (Postgres, Redis, MinIO); CI with lint, type checks and tests; pre-commit.
- [ ] Write consent and protocols for E1 (20-photo pilot) in `research/E1/`.

#### Stage 1 — Weeks 1–2: vertical slice + E1 pilot (feasibility gate)
| Track | Tasks | Owner |
|---|---|---|
| Art | Canonical `chibi_human_v1` VRM (1 variant), 4 hair, 3 eye presets, 5 items (2 skinned tops, hat, glasses, 1 furniture), 6 clips (idle, walk, sit, wave, think, read) | Artist |
| Client | Three.js room, VRM load, cel shader, socket attach, skinned garment swap, clip crossfade, blink/gaze | Founder |
| Pipeline | Upload → re-encode/EXIF strip → managed image-edit preview (3 variants) → VLM attribute JSON (schema bounded) → deterministic preset/morph/colour mapper → manifest | Founder |
| Validator v0 | Bone map, finite transforms, triangle/texture budgets, no external URIs; headless front/side/back render | Founder |
| Pet spike | 10 dog + 10 cat photos through Meshy and Tripo; score topology, rig, look; **no integration** | Founder (½ day) |
| E1 pilot | 20 consented human photos; blind ratings on the split metric (A4-1); cost and latency per accepted avatar | Founder |

**Exit:** demo of photo → character → equip → animate. E1 pilot scores, cost per accepted avatar, and the first-family decision recorded in `research/E1/decision.md`.
**Stop/pivot:** if 3D "recognisably mine" is below 60% in the pilot, spend weeks 3–4 on the editor and presets before building anything else.

#### Stage 2 — Weeks 3–4: assets at scale + core backend
- [ ] **Asset QA tooling:** full validator, Blender batch script for skin-weight and penetration checks, Playwright contact sheets (pose × item grid), CI gate over `assets/`.
- [ ] **Art:** items to 12, clips to 12, 5 expressions mapped (A4-6), hair 8 / eyes 6 / skin 3.
- [ ] **Backend:** OIDC auth + age gate; Account, Character, AvatarAsset, GenerationJob models and migrations; `/v1/uploads`, `/v1/characters/jobs`, `/v1/characters`, `PATCH /v1/characters/{id}`; RQ worker with idempotency + DLQ; signed URLs; photo TTL deletion job.
- [ ] **Client:** onboarding flow (upload → variants → edit → approve → name/persona).
- [ ] **E1 full** (60 photos) and **E2** (variant × 12–20 items × 12 clips) runs.
- [ ] **Early E5:** load the room on 1 midrange Android + 1 iPhone, and record FPS and download size.

**Exit:** golden asset set; E1 and E2 reports; generation job API in staging.

#### Stage 3 — Weeks 5–6: living character
- [ ] `packages/behavior`: needs, traits, utility scoring, affordances/reservations, cooldowns, `advance()`, offline aggregation, recap events.
- [ ] CharacterState and WorldEvent tables, optimistic versioning, `/state`, `/interactions`, `WSS /v1/events` with resume-by-sequence.
- [ ] Dialogue: LLM gateway (adapter, timeouts, budget per user), prompt templates EN/JA, structured output, executor, `dialogue.delta`/cancel.
- [ ] Memory: relational facts with provenance/expiry/visibility, candidate review rules (no sensitive categories), list/delete/reset endpoints; optional pgvector behind a flag.
- [ ] Client animation tracks: locomotion + upper body + face + amplitude lip-sync; tap-to-interrupt.
- [ ] **E4** property tests (1,000 characters × 30 days, reorder/duplicate injection) in CI (nightly).
- [ ] **Voice spike (flag):** LiveKit agent, push-to-talk, latency harness; go/no-go for P0 voice.

**Exit:** the character acts autonomously, interrupts safely, and replays deterministically; E3 scripted-run results (text; voice if the spike passes).

#### Stage 4 — Weeks 7–8: rooms, catalog, commerce, controls
- [ ] ItemDefinition/catalog versioning, `/v1/catalog`, `/v1/inventory`, starter grants (A4-4).
- [ ] Equipment (`PUT .../equipment/{slot}` with ownership + compatibility), room layout editor (`PUT /v1/rooms/{id}/layout` with bounds/collision/occupancy).
- [ ] Stripe Checkout sandbox, webhook, ledger, refund/revoke, reconciliation job.
- [ ] **E6** suite: duplicate/out-of-order webhooks, network loss, refund, chargeback, incompatible item, account deletion, cross-account read attempts.
- [ ] User controls: memory view/delete/reset, audio, notification opt-in + quiet hours, export, account deletion (async cascade incl. storage).
- [ ] Telemetry: OpenTelemetry traces, product events (activation funnel, preview → equip → purchase), cost meters (tokens, voice minutes, generation), cost dashboard v0.

**Exit:** end-to-end sandbox purchase with no duplicate entitlements; 100% E6 pass.

#### Stage 5 — Weeks 9–12: closed beta hardening
- [ ] Moderation: upload screening + CSAM hash, text output policy filter, report queue + admin (RBAC/MFA, audit log).
- [ ] Performance: LOD, texture compression (KTX2), lazy item loading; **E5** on documented devices.
- [ ] Security pass: SSRF/upload decoding sandbox, rate limits, dependency scan, prompt-injection test set, webhook replay tests.
- [ ] Legal/ops: privacy policy, terms, APPI notice, Specified Commercial Transactions Act disclosure (JP), refund policy, geo-restriction.
- [ ] Beta: 100–300 adults, cohort tracking, **E7** measurement; enable real payments only after the compliance sign-off.

**Exit:** measured beta report and launch/no-launch decision.

### B4. Scope cuts if behind schedule (in order)
1. Voice moves to P1 (text + amplitude lip-sync on optional TTS).
2. pgvector retrieval: relational facts only.
3. Catalog 20 → 12 items; furniture placement on a fixed grid.
4. **Languages are not cut** (EN/JA/VI are a requirement). Instead, voice ships only in the languages that pass E3, and the journal narration LLM call is dropped in favour of templated recaps.
5. Pet spike results are documented, not prototyped.

Do **not** cut the validator, entitlement idempotency, deletion, deterministic replay, or the companion safety layer (crisis detection/referral and AI disclosure in all three languages). Those are the things that cannot be retrofitted.

### B5. Test strategy mapped to gates
| Gate | Automated in CI | Manual / study |
|---|---|---|
| E1 | Validator pass rate over generated avatars; latency/cost logged per job | Blind owner rating (split metric) |
| E2 | Pose × item contact sheets; Blender penetration test (vertex-inside-body via raycast/SDF, threshold per layer); compatibility matrix vs manifests | Human review of flagged + 10% random sample |
| E3 | 200 scripted interactions replayed against a recorded LLM fixture plus live nightly; action validity rate; latency histograms | 30 tester ratings |
| E4 | Hypothesis-based property tests: idempotent replay, permutation of commuting events, invariants (no negative needs, no double reservation), 7-day catch-up p95 | — |
| E5 | Headless FPS smoke test (desktop) | Device lab run, 30-min sessions |
| E6 | Webhook fuzz (dup/reorder/delay), ledger ↔ entitlement reconciliation, cross-tenant access tests on every endpoint | Stripe test-clock refund/chargeback |
| E7 | Funnel/retention dashboards | Beta cohort analysis |

Contract tests: OpenAPI diff check (breaking-change gate), JSON Schema versioning for events/actions, and generated TS client compile.

### B6. Staffing and budget notes
- **Critical-path people:** founder (backend + client + pipeline) and a 3D artist (rig, clips, ~20 SKUs). If adding one person, make it a **technical artist / Three.js engineer**, who unblocks R2 and R6 at the same time.
- **Track per SKU:** artist hours, QA hours, rights cost. Combined with E7 conversion, this shows whether the catalog pays for itself (A3).
- **Vendor spend to cap during the sprint:** image-edit API and LLM tokens (set hard monthly limits), Meshy/Tripo trial credits, Stripe test mode (free).

### B7. Spec v0.2 change list
1. Fix the voice-minutes inconsistency in §12; add art cost per SKU to the economics.
2. Split the E1 resemblance metric; add an activation gate.
3. Make P0 text-first with voice behind a flag.
4. Replace the 1 Hz server tick with lazy event-scheduled `advance()`.
5. Data model: `Entitlement.origin_type`, `PlacedItem.entitlement_id`, `CharacterState.{sim_version, rng_seed, rng_counter, next_decision_at}`.
6. Add the VRM expression/viseme mapping table and the socket node convention.
7. Add the missing API endpoints (A4-7).
8. MVP has one body variant; Meshy/Tripo limited to R&D and item drafting.
9. Privacy: biometric-data review, geo-restriction, CSAM hash matching, no-minor photos in the alpha.
10. Fix the clip count; add accessibility to P1.
