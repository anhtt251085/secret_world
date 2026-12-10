# Architecture (backbone v0)

The backbone implements spec v0.2 as a **modular monolith with ports & adapters**. Every piece of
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

## Known gaps (next steps)

- The keyword moderation adapter is a placeholder. A real classifier adapter is needed before
  any public test.
- JP/VN crisis resources in `modules/safety/resources.json` need native/legal review.
- There are ports for image/storage but no upload/portrait module yet.
- Redis notifier/queue adapters are not written yet. The in-memory notifier only works on a
  single process.
- Checkout calls the provider inside the DB transaction. This should move to an outbox.
- Durable sim events grow quickly. Compaction or snapshots are needed later.
- The web client uses a placeholder avatar. VRM loading exists (`render/avatar.ts`) but no
  asset is shipped.
