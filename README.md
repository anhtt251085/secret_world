# secret_world — TLA Living World

A cozy companion world with an AI character. It supports English, 日本語 and Tiếng Việt.

- Spec (current): [TLA_Living_World_Technical_Spec_v0.3.md](TLA_Living_World_Technical_Spec_v0.3.md) — previous: [v0.2](TLA_Living_World_Technical_Spec_v0.2.md), [v0.1](TLA_Living_World_Technical_Spec_v0.1.md)
- Character Factory design: [docs/character_factory.md](docs/character_factory.md)
- Character visuals, path to business quality: [docs/character_visual_research.md](docs/character_visual_research.md)
- Evaluation & implementation plan: [docs/spec_v0.1_evaluation_and_implementation_plan.md](docs/spec_v0.1_evaluation_and_implementation_plan.md)
- Architecture: [docs/architecture.md](docs/architecture.md)
- Adding adapters, ports and modules (plugins): [docs/extending.md](docs/extending.md)

## Quickstart

Requirements: [uv](https://docs.astral.sh/uv/) (Python 3.12) and Node 20+.

```bash
make install        # uv sync + npm install
make models         # optional: fetch the pinned VRM avatar + furniture models (~18 MB, sha256-checked)
make dev            # API on :8000 (SQLite, scripted LLM, fake payments, dev auth)
make web            # web client on :5173 (proxies /v1 to the API)
```

Open http://localhost:5173, choose any dev user name, then create a character. Without
`make models` the room uses placeholder shapes.

```bash
make test           # Python tests (behavior, contracts, API)
make e2e            # browser test with the real models (needs make models, make dev, make web)
make lint           # ruff
make check          # everything CI runs, including contract/OpenAPI drift and the web build
```

To use Postgres, run `docker compose -f infra/docker-compose.yml up db`, set
`TLA_DATABASE_URL`, and run `make migrate`. Every setting has a `TLA_` prefix; see
[.env.example](.env.example).

## Layout

| Path | What |
|------|------|
| `packages/behavior` | deterministic life simulation (pure Python) |
| `packages/contracts` | Pydantic contracts → JSON Schema + OpenAPI |
| `services/api` | FastAPI modular monolith: `core/`, `ports/`, `adapters/`, `modules/` |
| `apps/web` | React + three.js client |
| `assets/catalog` | item catalog with localized names and per-market prices |
| `assets/models` | lock file of third-party 3D models (URL, SHA-256, license); binaries are fetched, not committed |
