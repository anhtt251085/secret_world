# Extending the backbone

There are three extension points. None of them needs an edit to core code.

| You want to…                                   | Extension point                 | Selected by |
|------------------------------------------------|---------------------------------|-------------|
| swap a provider (LLM, payments, storage, …)    | **adapter** for an existing port | `TLA_ADAPTERS__<PORT>=<name>` |
| add a new kind of infrastructure capability    | **port** (Protocol) + adapters   | define in a plugin's `register()` |
| add a feature (tables, endpoints, handlers)    | **module**                       | `TLA_MODULES` (`["*"]` = all) |

Built-ins use the same mechanisms (`tla_api/adapters/*`, `tla_api/modules/*`), so treat them as
reference implementations.

## 1. Add an adapter

```python
# my_pkg/plugin.py
from tla_api.core.plugins import AdapterRegistry, AdapterContext
from tla_api.ports.llm import LLMRequest, LLMResult


class MyLLM:
    def __init__(self, model: str, api_key_env: str) -> None: ...
    async def complete(self, req: LLMRequest) -> LLMResult: ...  # satisfy the LLMClient Protocol


def register(registry: AdapterRegistry) -> None:
    def factory(ctx: AdapterContext) -> MyLLM:
        # ctx.options comes from TLA_ADAPTER_OPTIONS["llm_my_llm"]; ctx.settings is the full Settings
        return MyLLM(model=ctx.options["model"], api_key_env=ctx.options.get("api_key_env", "MY_KEY"))

    registry.register("llm", "my_llm", factory)
```

```toml
# my_pkg/pyproject.toml
[project.entry-points."tla.adapters"]
my_llm = "my_pkg.plugin:register"
```

Enable it:

```
TLA_ADAPTERS__LLM=my_llm
TLA_ADAPTER_OPTIONS__LLM_MY_LLM__MODEL=x
TLA_ADAPTER_OPTIONS__LLM_MY_LLM__API_KEY_ENV=MY_KEY
```

Rules:

- `registry.create` checks the instance against the port Protocol at start-up, so a wrong
  adapter fails fast.
- **Never put secrets in options.** Pass the *name* of an env var (`api_key_env`) and read it in
  the adapter.
- Payments is a *multi* port. Register as `registry.register("payments", "my_psp", …)` and add
  the name to `TLA_PAYMENT_PROVIDERS`. Then route a market to it in `TLA_MARKETS`.
  Webhooks arrive at `POST /v1/webhooks/my_psp`.
- In tests, pass `create_app(settings, overrides={"llm": fake})` to inject an instance directly.

## 2. Add a port

```python
from typing import Protocol, runtime_checkable


@runtime_checkable
class Translator(Protocol):
    async def translate(self, text: str, target: str) -> str: ...


def register(registry):
    registry.define_port("translator", Translator, description="Machine translation")
    registry.register("translator", "noop", lambda ctx: NoopTranslator())
```

Select it with `TLA_ADAPTERS__TRANSLATOR=noop`. `AdapterSelection` accepts extra keys. Read it
in code with `container.adapter("translator")`.

## 3. Add a module

```python
# my_pkg/module.py
from fastapi import APIRouter, Depends
from tla_api.core.container import Container
from tla_api.core.deps import get_container
from tla_api.core.module import Module
from tla_api.modules.account.deps import current_account

router = APIRouter(prefix="/v1/quests", tags=["quests"])


@router.get("")
async def list_quests(account=Depends(current_account), c: Container = Depends(get_container)):
    async with c.uow() as uow:
        ...


async def on_character_created(uow, event):  # runs inside the publisher's transaction
    ...


def wire(c: Container) -> None:
    c.services["quests"] = QuestService(c)  # other modules use c.service("quests")
    c.bus.subscribe("character.created", on_character_created)


async def export(uow, account) -> dict:  # contributes to POST /v1/account/export
    return {"quests": [...]}


module = Module(
    name="quests",
    router=router,
    requires=("characters",),  # checked at start-up, wired in dependency order
    wire=wire,
    export=export,
    models=("my_pkg.models",),  # SQLAlchemy models on tla_api.core.db.Base
)
```

```toml
[project.entry-points."tla.modules"]
quests = "my_pkg.module:module"
```

Checklist for a module:

- **Data:** subclass `tla_api.core.db.Base`. Use `UTCDateTime` and `JSONType` so the module
  works on both SQLite and Postgres. Add an Alembic revision:
  `uv run alembic -c services/api/alembic.ini revision --autogenerate`.
- **Account deletion:** subscribe to `account.deletion_requested` and delete or anonymize the
  module's rows.
- **Ownership:** use `characters.service.get_owned`, which returns 404 for characters the
  caller does not own.
- **Strings:** never hard-code user-facing text. Add keys to `locales/{en,ja,vi}.json` and raise
  `AppError` with a message key.
- **Retries:** make retried writes idempotent with `run_idempotent`.

## 4. Extend the behavior catalog

`DEFAULT_CATALOG.extend([...ActionDef...])` adds actions without touching the planner. Then
mirror the new id in `tla_contracts.actions.ActionType`; a test checks they agree. Then run
`make schemas openapi`.

## 5. Add a 3D model (avatar, furniture, gesture clip)

1. Add the file to `assets/models/models.lock.json` → `files`, with its URL, `sha256`,
   author, license and license URL. **Check the license first.** VRM files carry it in
   `VRMC_vrm.meta`.
2. Map it in the lock file's `manifest`:
   - Furniture: `"items": {"<sku>": {"model": "items/x.glb", "footprint": 0.8}}`, where
     `footprint` is the largest horizontal side in metres.
   - Avatar: `"avatars": {"<family_id>": {"model": "avatar/x.vrm", "height": 1.4,
     "gestures": {"wave": "anim/wave.vrma"}}}`.
3. Run `make models`, then `npm test` in `apps/web`. The real-model tests check that the file
   parses, has a credit, fits its footprint, and (for avatars) has a humanoid rig, the mapped
   expressions and a correct rest pose. Then run `make e2e`.

Self-hosted or CDN files work the same way: put an absolute URL in `model`.

## 5a. Add an animal species, marking or wearable

- **Species:** add it to `Species`, `SPECIES_STYLE` (default colours and swatches) and
  `FAMILY_SPECIES` in `apps/web/src/render/animal.ts`, plus an ear/tail branch in `buildRig`.
  Add a `pet_<species>_v1` value to `tla_contracts.assets.FamilyId` and to the
  `compatible_family_ids` of every item it can use, then run `make schemas openapi`.
- **Marking:** add it to `Pattern`, then draw it in `drawFace` (face) or as a fur texture like
  `stripeTexture`.
- **Wearable on animals:** add the SKU to `WEARABLE_SKUS` and a case to `buildWearable`.
  Attach to `rig.torso` (shells), the arm and leg pivots (sleeves, shoes), `rig.head` (hats,
  glasses) or `rig.body`.
- Check the result in `/gallery.html` and add a unit test in `render/animal.test.ts`.

## 6. Contracts & client types

After changing Pydantic contracts or routes, run `make schemas openapi`. CI fails if
`packages/contracts/schema/*.json` or `openapi.json` are stale. The web client's
`src/api/schema.d.ts` is regenerated from the same document.
