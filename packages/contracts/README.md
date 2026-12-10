# tla-contracts

The wire contracts: LLM action proposals, server events and asset/item manifests. The Pydantic models are the source of truth. `python -m tla_contracts.export` writes JSON Schemas to `schema/`, and CI fails if they drift.
