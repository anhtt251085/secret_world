"""The automatic pipeline: concepts -> (user picks one) -> mesh with a quality gate -> faces.

Jobs run as in-process asyncio tasks here; a production deployment swaps in a worker queue
behind the same ``FactoryRunner.start`` call. Every paid call is checked against the job's
budget *before* it is made, and the per-account daily job limit is checked on create.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import Any

from ...core.container import Container
from ...core.events import DomainEvent
from ...core.model_runs import record_model_run, sha256, timed
from ...ports.character_gen import EXPRESSIONS
from .assets import glb_stats
from .models import FactoryJob

log = logging.getLogger(__name__)


class StageError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def gate(stats: Any, max_triangles: int) -> str | None:
    """Return a failure reason, or None if the mesh may be shown to the customer."""
    if not stats.ok:
        return stats.reason
    if stats.triangles > max_triangles:
        return "too_many_triangles"
    if stats.textures == 0 and not stats.vertex_colors:
        return "untextured"
    return None


class FactoryRunner:
    def __init__(self, c: Container) -> None:
        self.c = c
        self.tasks: set[asyncio.Task[None]] = set()

    def start(self, job_id: uuid.UUID, stage: str) -> None:
        task = asyncio.create_task(self._run(job_id, stage))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def wait_idle(self) -> None:
        while self.tasks:
            await asyncio.gather(*list(self.tasks), return_exceptions=True)

    @property
    def gen(self) -> Any:
        return self.c.adapter("character_gen")

    async def _update(self, job_id: uuid.UUID, **fields: Any) -> FactoryJob:
        async with self.c.uow() as uow:
            job = await uow.session.get(FactoryJob, job_id, with_for_update=True)
            assert job is not None
            for k, v in fields.items():
                setattr(job, k, v)
            job.updated_at = uow.now
            await uow.publish(
                DomainEvent(
                    "factory.job.updated",
                    job.id,
                    owner_id=job.owner_id,
                    payload={"job_id": str(job.id), "status": job.status, "error": job.error},
                    durable=False,
                )
            )
            return job

    async def _load(self, job_id: uuid.UUID) -> FactoryJob:
        async with self.c.uow() as uow:
            job = await uow.session.get(FactoryJob, job_id)
            assert job is not None
            uow.session.expunge(job)
            return job

    async def _call(self, job: FactoryJob, task: str, data: bytes, call: Any) -> Any:
        """Make one generator call and log it as a model run (hashes only, no images)."""
        asset, latency, err = await timed(call)
        meta = getattr(asset, "meta", {}) or {}
        async with self.c.uow() as uow:
            await record_model_run(
                uow,
                owner_id=job.owner_id,
                job_id=str(job.id),
                task=f"factory.{task}",
                adapter=self.c.settings.adapters.character_gen,
                model=meta.get("model") or meta.get("endpoint"),
                prompt_version=meta.get("prompt_version"),
                input_sha256=sha256(data),
                output_sha256=sha256(asset.data) if asset is not None else None,
                latency_ms=latency,
                cost_usd_micros=asset.cost_usd_micros if asset is not None else 0,
                ok=err is None,
                error_code=None if err is None else type(err).__name__[:48],
            )
        if err is not None:
            raise err
        return asset

    def _afford(self, job: FactoryJob, spent: int, kind: str) -> None:
        if spent + self.gen.estimate_usd_micros[kind] > self.c.settings.factory_max_cost_usd_micros:
            raise StageError("budget_exceeded")

    async def _run(self, job_id: uuid.UUID, stage: str) -> None:
        try:
            if stage == "concepts":
                await self._concepts(job_id)
            else:
                await self._build(job_id)
        except StageError as e:
            await self._update(job_id, status="failed", error=e.code)
        except Exception:  # provider outage, bad response...: fail the job, never the process
            log.exception("factory job %s failed in %s", job_id, stage)
            await self._update(job_id, status="failed", error="provider_error")

    async def _concepts(self, job_id: uuid.UUID) -> None:
        job = await self._update(job_id, status="concepts")
        storage = self.c.storage
        photo = await storage.get(job.photo_key)
        keys: list[str] = []
        spent = job.cost_usd_micros
        try:
            for i, brief in enumerate(job.briefs):
                self._afford(job, spent, "concept")
                asset = await self._call(
                    job,
                    "concept",
                    photo,
                    lambda b=brief, n=i: self.gen.concept(
                        photo, brief=b, subject=job.subject, seed=job.seed + n
                    ),
                )
                spent += asset.cost_usd_micros
                key = f"factory/{job.id}/concept_{i}.png"
                await storage.put(key, asset.data, asset.content_type)
                keys.append(key)
                await self._update(job_id, concept_keys=list(keys), cost_usd_micros=spent)
        finally:
            # Privacy: the customer's photo is not kept once concepts exist (or the stage failed).
            await storage.delete(job.photo_key)
            await self._update(job_id, photo_key=None)
        await self._update(job_id, status="awaiting_choice")

    async def _build(self, job_id: uuid.UUID) -> None:
        job = await self._update(job_id, status="meshing")
        storage, s = self.c.storage, self.c.settings
        concept = await storage.get(job.concept_keys[job.chosen])
        spent, attempts = job.cost_usd_micros, list(job.attempts)
        mesh_key = None
        for n in range(s.factory_mesh_attempts):
            self._afford(job, spent, "mesh")
            asset = await self._call(
                job, "mesh", concept, lambda n=n: self.gen.mesh(concept, seed=job.seed + 100 + n)
            )
            spent += asset.cost_usd_micros
            stats = glb_stats(asset.data)
            reason = gate(stats, s.factory_max_triangles)
            attempts.append(
                {
                    "attempt": n + 1,
                    "pass": reason is None,
                    "reason": reason,
                    "triangles": stats.triangles,
                    "bytes": stats.bytes,
                }
            )
            await self._update(job_id, attempts=list(attempts), cost_usd_micros=spent)
            if reason is None:
                mesh_key = f"factory/{job.id}/character.glb"
                await storage.put(mesh_key, asset.data, "model/gltf-binary")
                await self._update(
                    job_id,
                    mesh_key=mesh_key,
                    mesh_stats={
                        "triangles": stats.triangles,
                        "textures": stats.textures,
                        "bytes": stats.bytes,
                    },
                )
                break
        if mesh_key is None:
            raise StageError("quality_gate")

        await self._update(job_id, status="faces")
        faces: dict[str, str] = {}
        for name in EXPRESSIONS:
            try:
                self._afford(job, spent, "expression")
            except StageError:
                break  # faces are optional: the client falls back to procedural expressions
            asset = await self._call(
                job,
                "expression",
                concept,
                lambda name=name: self.gen.expression(concept, expression=name, seed=job.seed),
            )
            spent += asset.cost_usd_micros
            key = f"factory/{job.id}/face_{name}.png"
            await storage.put(key, asset.data, asset.content_type)
            faces[name] = key
            await self._update(job_id, expression_keys=dict(faces), cost_usd_micros=spent)
        await self._update(job_id, status="ready")
