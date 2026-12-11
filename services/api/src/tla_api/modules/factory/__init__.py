"""Character Factory: automatic customer photo -> original 3D character (no human per character).

POST /v1/factory/jobs            upload a photo; three concepts are generated
POST /v1/factory/jobs/{id}/choose pick one; the mesh, quality gate and expression faces follow
GET  /v1/factory/jobs/{id}       status plus short-lived signed URLs for every asset
Progress is pushed as non-durable ``factory.job.updated`` events.
"""

from __future__ import annotations

import base64
import binascii
import random
import uuid
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import delete, func, select

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, Conflict, NotFound
from ...core.events import PublishedEvent, UnitOfWork
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from .models import FactoryJob
from .schemas import ConceptOut, FactoryChoose, FactoryJobCreate, FactoryJobOut, MeshOut
from .service import FactoryRunner

router = APIRouter(prefix="/v1/factory", tags=["factory"])

IMAGE_MAGIC = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")


def _runner(c: Container) -> FactoryRunner:
    return c.service("factory_runner")


def _decode_photo(b64: str, limit: int) -> bytes:
    if len(b64) > limit * 4 // 3 + 16:
        raise AppError("photo_too_large", 413)
    try:
        data = base64.b64decode(b64.split(",", 1)[-1], validate=True)
    except (binascii.Error, ValueError):
        raise AppError("photo_invalid", 422) from None
    is_webp = data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if not (data.startswith(IMAGE_MAGIC) or is_webp):
        raise AppError("photo_invalid", 422)
    return data


async def _out(c: Container, job: FactoryJob) -> FactoryJobOut:
    url = c.storage.signed_url
    concepts = [
        ConceptOut(index=i, brief=job.briefs[i], url=await url(k)) for i, k in enumerate(job.concept_keys)
    ]
    mesh = None
    if job.mesh_key:
        mesh = MeshOut(
            url=await url(job.mesh_key),
            **{k: job.mesh_stats.get(k, 0) for k in ("triangles", "textures", "bytes")},
        )
    return FactoryJobOut(
        id=job.id,
        status=job.status,
        subject=job.subject,
        concepts=concepts,
        chosen=job.chosen,
        mesh=mesh,
        expressions={name: await url(k) for name, k in job.expression_keys.items()},
        attempts=job.attempts,
        cost_usd_micros=job.cost_usd_micros,
        error=job.error,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


async def _owned(uow: UnitOfWork, owner: uuid.UUID, job_id: uuid.UUID, lock: bool = False) -> FactoryJob:
    job = await uow.session.get(FactoryJob, job_id, with_for_update=lock)
    if job is None or job.owner_id != owner:
        raise NotFound("factory_job")
    return job


@router.post("/jobs", response_model=FactoryJobOut, status_code=202)
async def create_job(
    body: FactoryJobCreate, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> FactoryJobOut:
    if acc.age_confirmed_at is None:
        raise AppError("age_confirmation_required", 403)
    if not body.consent:
        raise AppError("photo_consent_required", 422)
    photo = _decode_photo(body.photo, c.settings.factory_max_photo_bytes)
    async with c.uow() as uow:
        since = uow.now - timedelta(days=1)
        recent = await uow.session.scalar(
            select(func.count())
            .select_from(FactoryJob)
            .where(FactoryJob.owner_id == acc.id, FactoryJob.created_at > since)
        )
        if (recent or 0) >= c.settings.factory_jobs_per_day:
            raise AppError("factory_daily_limit", 429, limit=c.settings.factory_jobs_per_day)
        job = FactoryJob(
            owner_id=acc.id,
            status="queued",
            subject=body.subject,
            seed=random.randrange(1, 2**31),
            briefs=list(body.briefs),
            concept_keys=[],
            chosen=None,
            mesh_key=None,
            mesh_stats={},
            expression_keys={},
            attempts=[],
            cost_usd_micros=0,
            error=None,
            created_at=uow.now,
            updated_at=uow.now,
        )
        job.id = uuid.uuid4()
        job.photo_key = f"factory/{job.id}/photo"
        await c.storage.put(job.photo_key, photo, "application/octet-stream")
        uow.session.add(job)
    _runner(c).start(job.id, "concepts")
    return await _out(c, job)


@router.post("/jobs/{job_id}/choose", response_model=FactoryJobOut, status_code=202)
async def choose(
    job_id: uuid.UUID,
    body: FactoryChoose,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
) -> FactoryJobOut:
    async with c.uow() as uow:
        job = await _owned(uow, acc.id, job_id, lock=True)
        if job.status != "awaiting_choice":
            raise Conflict("factory_wrong_state", state=job.status)
        if body.index >= len(job.concept_keys):
            raise AppError("factory_bad_choice", 422)
        job.chosen = body.index
        job.status = "meshing"
        job.updated_at = uow.now
    _runner(c).start(job.id, "build")
    return await _out(c, job)


@router.get("/jobs", response_model=list[FactoryJobOut])
async def list_jobs(acc: Account = Depends(current_account), c: Container = Depends(get_container)):
    async with c.uow() as uow:
        rows = (
            await uow.session.scalars(
                select(FactoryJob).where(FactoryJob.owner_id == acc.id).order_by(FactoryJob.created_at.desc())
            )
        ).all()
    return [await _out(c, j) for j in rows]


@router.get("/jobs/{job_id}", response_model=FactoryJobOut)
async def get_job(
    job_id: uuid.UUID, acc: Account = Depends(current_account), c: Container = Depends(get_container)
) -> FactoryJobOut:
    async with c.uow() as uow:
        job = await _owned(uow, acc.id, job_id)
    return await _out(c, job)


def _keys(job: FactoryJob) -> list[str]:
    return [k for k in (job.photo_key, job.mesh_key, *job.concept_keys, *job.expression_keys.values()) if k]


async def _on_account_deleted(uow: UnitOfWork, ev: PublishedEvent) -> None:
    owner = uuid.UUID(ev.payload["account_id"])
    jobs = (await uow.session.scalars(select(FactoryJob).where(FactoryJob.owner_id == owner))).all()
    for job in jobs:
        for key in _keys(job):
            await uow.container.storage.delete(key)
    await uow.session.execute(delete(FactoryJob).where(FactoryJob.owner_id == owner))


async def _export(uow: UnitOfWork, acc: Any) -> list[dict[str, Any]]:
    rows = (await uow.session.scalars(select(FactoryJob).where(FactoryJob.owner_id == acc.id))).all()
    return [
        {
            "id": str(j.id),
            "status": j.status,
            "subject": j.subject,
            "briefs": j.briefs,
            "chosen": j.chosen,
            "assets": _keys(j),
            "cost_usd_micros": j.cost_usd_micros,
            "created_at": j.created_at.isoformat(),
        }
        for j in rows
    ]


async def _look_ready(uow: UnitOfWork, owner: uuid.UUID, job_id: uuid.UUID) -> bool:
    job = await uow.session.get(FactoryJob, job_id)
    return job is not None and job.owner_id == owner and job.status == "ready"


def _wire(c: Container) -> None:
    c.services["factory_runner"] = FactoryRunner(c)
    c.services["factory_look_ready"] = _look_ready
    c.bus.subscribe("account.deletion_requested", _on_account_deleted)


module = Module(
    name="factory",
    router=router,
    requires=("account",),
    wire=_wire,
    export=_export,
    models=("tla_api.modules.factory.models",),
)
