# Architecture (backbone v0)

The backbone implements spec v0.2 (v0.3 adds the Character Factory, see `docs/character_factory.md`) as a **modular monolith with ports & adapters**. Every piece of
infrastructure sits behind a port, and every feature is a module. Both are discovered through
Python entry points, so new providers and features can be added as separate packages without
editing core code.

```
apps/web                 React + three.js (+ three-vrm) client; typed from the OpenAPI document
packages/behavior        tla_behavior: pure, deterministic life simulation (no I/O)
packages/contracts       tla_contracts: Pydantic contracts → JSON Schema + OpenAPI (single source of truth)
services/api             tla_api: FastAPI service
  core/                  config, adapter registry, module system, DB, event bus/UoW, i18n, errors
  ports/                 Protocols: llm, moderation, identity, notifier, storage, image, clock, payments
  adapters/<port>/       built-in implementations (dev/fake ones plus openai_compatible and stripe)
  modules/<feature>/     system, account, safety, characters, catalog, inventory, rooms, life,
                         memory, dialogue, commerce, realtime
  locales/{en,ja,vi}     server-side strings (errors, safety, journal, fallbacks)
  migrations/            Alembic (async)
assets/catalog           item catalog (localized names, per-market prices)
assets/models            models.lock.json: pinned third-party 3D models (URL, SHA-256, license)
scripts/fetch_models.py  `make models`: download + verify into apps/web/public/models, write manifest.json
infra/                   Dockerfile, docker-compose (Postgres)
```

## Request → state flow

1. **Identity port** turns the request into a `Principal`. The dev adapter uses the `x-dev-user`
   header and is refused in prod.
2. The module router opens a **UnitOfWork**: one DB transaction plus an event bus scope.
3. Services change rows and `publish()` **DomainEvents**:
   - Durable events are appended to `world_events` with a per-entity `sequence`.
   - Subscribed handlers run *in the same transaction*. Examples: `order.paid` → grant
     entitlement → place item in room.
4. After commit, published events go out through the **notifier port** to the
   `account:{owner}` channel. The realtime module streams them over WebSocket. Clients resume
   with `after=<sequence>` and dedupe by `(entity_id, sequence)`.

Mutating endpoints that a client may retry (chat turns, checkout) go through
`core.idempotency.run_idempotent`. Webhooks are deduplicated by provider event id.

## Life simulation

`tla_behavior.advance(state, until, events, world, catalog)` is a pure function:

- Time and needs are integers, and randomness comes from a counter-based hash RNG.
- Results are identical however time is chunked. Property tests check this.
- The server never ticks a character. `life.advance` catches a character up when it is
  observed, at the user's heartbeat, or when the scheduler reaches its `wake_due`.
- Offline gaps longer than the detail window are folded into `day.summarized` events. The
  localized **recap/journal** is built from these.

## Dialogue & safety

Order of steps in a chat turn:

1. Crisis check → referral reply (content not stored).
2. Input moderation.
3. Per-character daily budget.
4. LLM call through the **llm port**, using a strict `ActionProposal` JSON contract. The user's
   text is wrapped as untrusted.
5. Validation against the behavior catalog.
6. Output moderation → fallback line if needed.
7. Sim events, then memory candidates. Memory candidates are dropped for sensitive turns.

AI disclosure is shown at session start and every 3 h. The prompt rules are per language:
EN, JA (first person / suffix / politeness) and VI (coherent pronoun pairs).

## Localization

EN/JA/VI are first-class:

- Locale negotiation order: `?lang` → account `ui_locale` → `Accept-Language`.
- The character's `dialogue_locale` is independent of the UI locale.
- Catalogs, items and the journal are localized.
- Prices are per market (USD/JPY/VND). The market follows the account country.

## 3D rendering (web)

- `render/models.ts` reads `/models/manifest.json`. That file maps avatar families and catalog
  SKUs to model files, gives each item a target size in metres (`footprint`) and each avatar a
  target `height`, and lists credits.
- Models are auto-fitted: scaled to size, centred, and stood on the floor. Lights embedded in
  item models are removed.
- Anything missing or failing to load falls back to a placeholder, so the room always renders.
- `render/avatar.ts`:
  - **Placeholder figure:** used when there is no VRM.
  - **VRM avatar:** idle rest pose (arms down, breathing, sway), blinking, and cross-faded
    expressions mapped from the TLA emotions.
  - **Gestures:** VRMA clips when the manifest names one, otherwise procedural (wave, nod,
    shake_head, think, laugh).
  - Optional `AvatarStyle` per family in the manifest's `style` (head/limb scale, resting
    smile, idle bounce). The defaults keep the model as authored.
- `render/animal.ts`: **animal characters** (`pet_cat_v1`, `pet_dog_v1`, `pet_bunny_v1`,
  `pet_bear_v1`), built procedurally in the TLA design language. No model download and no
  third-party licence.
  - Googly 3D eyes (mismatched sizes, pupils that follow the camera and dart about), lids and
    brows that act each emotion, a canvas mouth (toothy grin, O, frown, flat, smirk with fang).
  - Ears and tail react to mood; walk cycle, breathing, gestures (wave, hop, nod, shake_head,
    think, laugh). Tapping 4 times within 2.5 s makes it dizzy (X-eyes, circling stars).
  - Look comes from the character's `appearance`: `colors.fur`, `colors.accent`,
    `presets.pattern` (`solid`, `stripes`, `socks`, `eye_patch`).
  - Equipped catalog wearables are drawn on the animal (`setOutfit`): `RoomView` fetches
    `GET /v1/characters/{id}/equipment` and refreshes on `equipment.changed`.
- Dev gallery: `/gallery.html?mode=species|expressions|outfits` on the Vite dev server
  (`src/dev/gallery.ts`, not part of the app build).
- `render/effects.ts`: hearts, sparkles, notes and "?" drawn on canvas (no image assets). They
  are chosen from a reply's emotion or gesture, or from the current action.
- A speech bubble follows the head.
- Environments (`render/environment.ts`, `render/city.ts`): the character is placed in an open-world
  neon city district at night. It is original and procedural, so it needs no third-party assets.
  - The district: a plaza (the walkable area) with a hologram, benches, lamps and glowing trees.
    Around it are about 1,000 towers out to roughly ±290 m with lit windows, neon edges and beacons,
    plus Japanese, Vietnamese and English neon signs, an animated billboard, instanced flying
    traffic, drones, haze, and wet streets that reflect the city (an environment map captured
    when the district is built).
  - The camera follows the character and orbits freely. Tapping the street walks the character
    there.
  - The character's items get city-style props (`itemProp`): nap pod, hover bench, moon lamp,
    holo-reader, glowing ball. Server item positions are spread to fit the plaza.
  - Environments are catalog items (slot `environment`). `ENVIRONMENTS[sku]` describes each one:
    `env_neon_city` is the starter, and `env_neon_rain` (rain, mirror-wet streets, denser haze)
    is the first paid one.
  - The room picker (`ui/EnvironmentPicker.tsx`) buys and switches environments, and
    `PUT /v1/rooms/{id}/environment` checks ownership.
  - The indoor diorama builder (Kenney CC0 kit, `scripts/obj_kit.py`) stays for future interiors.
    It is not in the catalog.
  - Post effects (`render/postfx.ts`): ambient occlusion, bloom on neon and tone mapping, plus a
    rim light. `?fx=low|high` overrides; weak devices render without them. See
    `docs/art_direction.md`.
- Load state is exposed on the scene element as `data-avatar`, `data-outfit`, `data-items-models`,
  `data-items-placeholders`, `data-gesture` and `data-effect`, which the e2e test and debugging use.
- The licensing check is part of the data: every displayed model needs a credit, and the
  credits are shown in the UI (CC-BY requires this).

## Rooms, layout rules and EnvironmentDNA (spec v0.4 §20)

- **Room templates** live in `assets/scenes/room.*.json` (`tla.room_template.v1`): size, 0.25 m grid,
  spawn, door, fixed colliders and named anchors (`anchor_sit_01`, `item_slot_01`…, the same names the
  artist brief uses). `room.cozy.v1` is the default; `assets/scenes/themes.json` maps each environment SKU
  to its mode, camera, lighting and weather.
- **Layout rules** are pure Python in `tla_behavior.scene` (no I/O, deterministic): items are boxes
  (`footprint_m`, or a square of 2 × `footprint_radius_m`) rotated in 90° steps. A layout must stay in
  bounds, avoid overlaps, keep the spawn walkable, keep the door reachable, and leave every interactive
  item reachable via 8-connected grid A* without corner cutting. `PUT /v1/rooms/{id}/layout` enforces this
  with localized errors (`layout_blocks_spawn`, `layout_blocks_door`, `layout_unreachable`). Starter
  furniture is placed by `scene.solve`, which tries the default spot, then matching anchors, then the
  nearest free grid cell. Gate A4 runs as property tests in `packages/behavior/tests/test_scene.py`.
- **Starter room `env_cozy_home`** (default since spec v0.4) renders `room.cozy.v1` with
  `apps/web/src/render/cozyRoom.ts`: a procedural placeholder for the commissioned kit (walls, window with a
  three-layer outdoor view, door, rug, fairy lights, and one soft prop per catalog item). The client walks
  with the same grid rules as the server (`render/navgrid.ts`, fed by the scene DNA): taps and actions
  route around furniture. The neon districts are now paid environments.
- **`GET /v1/rooms/{id}/scene`** returns the room as `tla.environment.v1` EnvironmentDNA (template@version,
  theme, mode, camera, lighting, anchors, placements, revision). The schema is in
  `packages/contracts/schema/environment_dna.schema.json`.

## Asset registry and model-run log (spec v0.4 §18.3, §21)

- Module `assets`: licences (`asset_licenses`, rights default to *not permitted*), immutable versions
  (`asset_versions`; re-importing the same `id@version` is a 409), dependencies and family compatibility.
  Lifecycle: `quarantine → rights_review → normalized → validated → art_review → approved → published`,
  plus `retired` / `revoked`; every move is recorded in `history`.
- Back-office roles come from `settings.admin_roles` (identity subject → roles): `asset_importer` imports
  and runs `/validate` (rights, manifest and budget checks), `asset_reviewer` reviews licences and runs
  `/approve` (never their own import), `asset_publisher` runs `/publish` (only when every dependency is
  already published), `/retire` and `/revoke`. Players see only published versions via
  `GET /v1/assets/search`.
- `model_runs` (core) logs every generative call: task, adapter, model, prompt version, input/output
  SHA-256, latency, cost, outcome. It never stores prompts, photos or outputs. The Character Factory
  writes one row per concept, mesh and expression call.

## Character assembly (spec v0.4 §19.1)

A look is a `CharacterDNA` (`tla.character.v1`) record, not a mesh: versioned part ids per slot, bounded
morphs and a palette, all from one family's part library (`assets/characters/<family>.parts.json`,
`tla.partlib.v1`).

- `tla_behavior.assembly` (pure): `assemble` is a deterministic beam search over slots, with region
  clashes, forbidden pairs, species/body-variant compatibility, locked slots and a triangle budget;
  colours snap to curated swatches. `validate` is the server's check. `coverage` counts the real valid
  combinations.
- `services/api/.../characters/assembly.py`: `PartsLibrary` loads every library once; endpoints are
  `GET /v1/characters/parts/{family_id}` and `POST /v1/characters/assemble`. `appearance.dna` is checked
  on character create/patch.
- Web: `ui/LookPicker.tsx` (style words, 3 looks, shuffle). `render/dnaLook.ts` draws a DNA with the
  procedural animal until the commissioned chibi parts replace the placeholders.
- To add real parts: import them through the asset registry, set `asset_id`, clear `placeholder`, and
  bump the part `version`. Saved DNAs keep the old `@version` until migrated.

## Known gaps (next steps)

- The keyword moderation adapter is a placeholder. A real classifier adapter is needed before
  any public test.
- JP/VN crisis resources in `modules/safety/resources.json` need native/legal review.
- There are ports for image/storage but no upload/portrait module yet.
- Redis notifier/queue adapters are not written yet. The in-memory notifier only works on a
  single process.
- Checkout calls the provider inside the DB transaction. This should move to an outbox.
- Durable sim events grow quickly. Compaction or snapshots are needed later.
- The 3D models are third-party dev stand-ins: pixiv's VRM 1.0 sample avatar and Khronos
  sample furniture (a chair and a sofa). Most catalog items still render as placeholder boxes.
  Before launch, the `chibi_human_v1` family needs its own VRM in the TLA design language with
  the `tla_curious` expression, plus authored VRMA gesture clips.
- The Character Factory (upload → three concepts → Character DNA) is not built yet. Onboarding
  still needs the species/colour/pattern picker, and the DNA schema still needs to go into
  `packages/contracts`. The animal characters are procedural stand-ins for the
  `anthro_animal_v1` template.
