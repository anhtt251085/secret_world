"""Settings. Every value can be overridden with env vars prefixed `TLA_` (nested with `__`).

Examples:
  TLA_DATABASE_URL=postgresql+asyncpg://tla:tla@localhost:5432/tla
  TLA_ADAPTERS__LLM=openai_compatible
  TLA_ADAPTER_OPTIONS__LLM_OPENAI_COMPATIBLE__BASE_URL=https://api.openai.com/v1
  TLA_PAYMENT_PROVIDERS='["fake","stripe"]'
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[5]


class AdapterSelection(BaseModel):
    """Which adapter implements each single-instance port. Plugin ports may add extra keys."""

    model_config = ConfigDict(extra="allow")
    llm: str = "scripted"
    moderation: str = "keyword"
    identity: str = "dev_header"
    notifier: str = "memory"
    storage: str = "local"
    image: str = "fake"
    clock: str = "system"
    character_gen: str = "fake"
    tts: str = "auto"  # neural voice when installed (`make voice-models`), else the procedural chirp voice


class Market(BaseModel):
    currency: str
    payment_provider: str = "fake"


def _default_markets() -> dict[str, Market]:
    return {
        "US": Market(currency="USD"),
        "JP": Market(currency="JPY"),
        "VN": Market(currency="VND"),
    }


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TLA_", env_nested_delimiter="__", env_file=".env", extra="ignore"
    )

    env: Literal["dev", "test", "prod"] = "dev"
    database_url: str = "sqlite+aiosqlite:///./var/dev.db"
    auto_create_schema: bool = True  # dev/test convenience; production runs Alembic migrations
    auto_seed_catalog: bool = True
    catalog_path: Path = REPO_ROOT / "assets" / "catalog" / "catalog_v1.json"
    scenes_path: Path = REPO_ROOT / "assets" / "scenes"
    characters_path: Path = REPO_ROOT / "assets" / "characters"
    # Back-office roles per identity subject, e.g. {"artlead": ["asset_reviewer"]}. Empty = no admins.
    admin_roles: dict[str, list[str]] = Field(default_factory=dict)
    cors_origins: list[str] = ["http://localhost:5173"]

    adapters: AdapterSelection = Field(default_factory=AdapterSelection)
    # Options per adapter, keyed "<port>_<adapter>", e.g. "llm_openai_compatible".
    adapter_options: dict[str, dict[str, Any]] = Field(default_factory=dict)
    payment_providers: list[str] = ["fake"]
    markets: dict[str, Market] = Field(default_factory=_default_markets)
    default_market: str = "US"

    modules: list[str] = ["*"]  # "*" = every discovered module; or an explicit list
    supported_locales: list[str] = ["en", "ja", "vi"]
    default_locale: str = "en"

    llm_daily_turn_limit: int = 200
    tts_daily_char_limit: int = 20_000  # characters of spoken replies per account per day
    disclosure_interval_s: int = 3 * 3600
    session_gap_s: int = 30 * 60
    scheduler_active_window_s: int = 15 * 60

    # Character Factory (automatic photo -> 3D). Hard limits so paid providers cannot run away.
    factory_jobs_per_day: int = 3
    factory_max_cost_usd_micros: int = 5_000_000  # per job
    factory_max_photo_bytes: int = 8 * 1024 * 1024
    factory_max_triangles: int = 60_000
    factory_mesh_attempts: int = 2

    def options_for(self, port: str, adapter: str) -> dict[str, Any]:
        return dict(self.adapter_options.get(f"{port}_{adapter}", {}))

    def market_for_country(self, country: str | None) -> str:
        return country if country in self.markets else self.default_market
