.PHONY: install dev test test-pg lint fmt schemas openapi migrate web web-build web-test drift models voice-models e2e check

install:            ## install Python + web dependencies
	uv sync
	cd apps/web && npm install

dev:                ## run the API with auto-reload (SQLite, built-in dev adapters)
	mkdir -p var && uv run tla-api serve --reload

test:               ## all Python tests (SQLite)
	uv run pytest -q

test-pg:            ## API tests against Postgres: make test-pg PG=postgresql+asyncpg://tla:tla@localhost:5432/tla_test
	TLA_TEST_DATABASE_URL=$(PG) uv run pytest -q services/api

lint:
	uv run ruff check .
	uv run ruff format --check .

fmt:
	uv run ruff check --fix .
	uv run ruff format .

schemas:            ## regenerate JSON Schemas from the Pydantic contracts
	uv run python -m tla_contracts.export

openapi:            ## regenerate the OpenAPI document and the web client's types
	uv run tla-api openapi --out packages/contracts/openapi.json
	cd apps/web && npm run gen:api

migrate:            ## alembic upgrade head (uses TLA_DATABASE_URL)
	cd services/api && uv run alembic upgrade head

models:             ## download pinned third-party dev models (VRM avatar, furniture) into apps/web/public/models
	python3 scripts/fetch_models.py

voice-models:       ## the character's neural voice: Python packages + pinned models into var/models/voice
	uv sync --group voice
	python3 scripts/fetch_voice_models.py

web:
	cd apps/web && npm run dev

web-build:
	cd apps/web && npm run build

drift:              ## fail if generated contracts / OpenAPI are stale
	uv run python -m tla_contracts.export --check
	uv run tla-api openapi --out var/openapi.check.json
	diff -q var/openapi.check.json packages/contracts/openapi.json

e2e:                ## browser test with real models; needs `make models`, `make dev` and `make web` running
	cd apps/web && npm run e2e

web-test:
	cd apps/web && npm run typecheck && npm test

check: lint drift test web-test web-build
