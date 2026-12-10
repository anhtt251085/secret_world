"""`tla-api` command line: serve, init-db, seed-catalog, scheduler, openapi."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
from pathlib import Path


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="tla-api")
    sub = parser.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("serve", help="run the API with uvicorn")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8000)
    s.add_argument("--reload", action="store_true")
    sub.add_parser("init-db", help="create tables (dev only; production uses Alembic)")
    sub.add_parser("seed-catalog", help="upsert assets/catalog into the database")
    sc = sub.add_parser("scheduler", help="advance characters with due decisions")
    sc.add_argument("--once", action="store_true")
    sc.add_argument("--interval", type=float, default=5.0)
    o = sub.add_parser("openapi", help="write the OpenAPI document")
    o.add_argument("--out", default="packages/contracts/openapi.json")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

    if args.cmd == "serve":
        import uvicorn

        uvicorn.run(
            "tla_api.main:create_app", factory=True, host=args.host, port=args.port, reload=args.reload
        )
        return

    from .main import create_app, startup

    app = create_app()
    c = app.state.container

    async def run() -> None:
        try:
            if args.cmd == "init-db":
                await startup(c)
            elif args.cmd == "seed-catalog":
                n = await c.service("catalog").seed(c.settings.catalog_path)
                print(f"seeded {n} items")
            elif args.cmd == "scheduler":
                await startup(c)
                while True:
                    n = await c.service("life").wake_due()
                    logging.info("advanced %d characters", n)
                    if args.once:
                        break
                    await asyncio.sleep(args.interval)
            elif args.cmd == "openapi":
                doc = json.dumps(app.openapi(), indent=2, ensure_ascii=False) + "\n"
                await asyncio.to_thread(Path(args.out).write_text, doc, encoding="utf-8")
                print(f"wrote {args.out}")
        finally:
            await c.engine.dispose()

    asyncio.run(run())


if __name__ == "__main__":
    main()
