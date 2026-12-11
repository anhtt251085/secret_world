"""Internal asset registry (spec v0.4 §18.3): licences, immutable asset versions and their lifecycle.

quarantine -> (validate: rights_review, normalized) -> validated -> (approve: art_review) -> approved
-> published -> retired / revoked.

Admin endpoints need back-office roles from `settings.admin_roles` (subject -> roles):
`asset_importer`, `asset_reviewer`, `asset_publisher`. The reviewer who approves must not be the
importer, and only published versions are visible to players.
"""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from tla_contracts import AssetKind, AssetLicense, AssetManifest, AssetState, Rights

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError, Conflict, NotFound
from ...core.events import DomainEvent, UnitOfWork
from ...core.module import Module
from ..account.deps import current_account
from ..account.models import Account
from .models import Asset, AssetCompatibility, AssetDependency, AssetLicenseRow, AssetVersion

router = APIRouter(tags=["assets"])

# Budgets checked automatically on validate (spec §6, §19). Artists' acceptance still needs art review.
TRIANGLE_BUDGET: dict[str, int] = {  # mirrors docs/artist_brief_chibi_v1.md §4.6
    AssetKind.body: 25_000,
    AssetKind.part: 1_500,
    AssetKind.garment: 3_000,
    AssetKind.rigid_prop: 3_000,
    AssetKind.furniture: 5_000,
    AssetKind.room_template: 8_000,
}
MB = 1024 * 1024
SIZE_BUDGET: dict[str, int] = {
    AssetKind.body: 8 * MB,
    AssetKind.part: MB * 3 // 10,
    AssetKind.garment: MB // 2,
    AssetKind.rigid_prop: MB // 2,
    AssetKind.furniture: MB * 6 // 10,
    AssetKind.room_template: 2 * MB,
}
NEEDS_FAMILY = {AssetKind.body, AssetKind.part, AssetKind.garment, AssetKind.animation}
PUBLISH_RIGHTS = ("commercial_game", "client_delivery")
LIVE = {AssetState.approved, AssetState.published}


def require_role(c: Container, acc: Account, role: str) -> None:
    if role not in c.settings.admin_roles.get(acc.subject, []):
        raise AppError("forbidden_role", 403, role=role)


class ReviewIn(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class LicenseReviewIn(BaseModel):
    status: str = Field(pattern="^(approved|rejected)$")


def ref(v: AssetVersion) -> str:
    return f"{v.asset_id}@{v.version}"


def present(v: AssetVersion, admin: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {
        "ref": ref(v),
        "id": v.asset_id,
        "version": v.version,
        "kind": v.kind,
        "sha256": v.sha256,
        "size_bytes": v.size_bytes,
        "state": v.state,
        "manifest": v.manifest,
    }
    if admin:
        out |= {
            "version_id": str(v.id),
            "license_id": v.license_id,
            "qa": v.qa,
            "history": v.history,
            "imported_by": v.imported_by,
            "approved_by": v.approved_by,
            "published_by": v.published_by,
        }
    return out


def _move(uow: UnitOfWork, v: AssetVersion, to: AssetState, actor: str, **extra: Any) -> None:
    v.history = [*v.history, {"to": to.value, "by": actor, "at": uow.now.isoformat(), **extra}]
    v.state = to.value


async def _version(uow: UnitOfWork, asset_id: str, version: str, lock: bool = False) -> AssetVersion:
    stmt = select(AssetVersion).where(AssetVersion.asset_id == asset_id, AssetVersion.version == version)
    if lock:
        stmt = stmt.with_for_update()
    v = await uow.session.scalar(stmt)
    if v is None:
        raise NotFound("asset")
    return v


async def _by_ref(uow: UnitOfWork, r: str) -> AssetVersion | None:
    asset_id, _, version = r.partition("@")
    return await uow.session.scalar(
        select(AssetVersion).where(AssetVersion.asset_id == asset_id, AssetVersion.version == version)
    )


def automated_checks(m: AssetManifest, lic: AssetLicenseRow | None) -> list[str]:
    """Rights + manifest checks that need no human. Returns failure codes (empty = pass)."""
    fails: list[str] = []
    if lic is None:
        return ["license_missing"]
    rights = Rights.model_validate(lic.rights or {})
    if lic.review_status != "approved":
        fails.append("license_not_reviewed")
    if rights.noncommercial_only:
        fails.append("license_noncommercial")
    fails += [f"license_lacks_{r}" for r in PUBLISH_RIGHTS if not getattr(rights, r)]
    if rights.attribution_required and not lic.attribution:
        fails.append("attribution_missing")
    if m.kind in NEEDS_FAMILY and not m.family_ids:
        fails.append("family_missing")
    if m.kind in {AssetKind.garment, AssetKind.rigid_prop} and m.slot is None:
        fails.append("slot_missing")
    if m.kind == AssetKind.rigid_prop and m.attachment is None:
        fails.append("socket_missing")
    if m.family_ids and m.rig_version is None and m.kind != AssetKind.furniture:
        fails.append("rig_version_missing")
    budget = TRIANGLE_BUDGET.get(m.kind)
    if budget is not None and (m.triangles is None or m.triangles > budget):
        fails.append("triangle_budget")
    size_cap = SIZE_BUDGET.get(m.kind)
    if size_cap is not None and m.size_bytes > size_cap:
        fails.append("size_budget")
    return fails


# ---- licences ----------------------------------------------------------------------------------------


@router.post("/v1/admin/assets/licenses", status_code=201)
async def register_license(
    body: AssetLicense, acc: Account = Depends(current_account), c: Container = Depends(get_container)
):
    require_role(c, acc, "asset_importer")
    async with c.uow() as uow:
        if await uow.session.get(AssetLicenseRow, body.id) is not None:
            raise Conflict("license_exists", license=body.id)
        row = AssetLicenseRow(
            id=body.id,
            supplier=body.supplier,
            source_url=body.source_url,
            terms_url=body.terms_url,
            spdx_or_custom=body.spdx_or_custom,
            attribution=body.attribution,
            rights=body.rights.model_dump(),
            review_status="pending",
            captured_at=uow.now,
        )
        uow.session.add(row)
        await uow.session.flush()
        return {"id": row.id, "review_status": row.review_status, "rights": row.rights}


@router.post("/v1/admin/assets/licenses/{license_id}/review")
async def review_license(
    license_id: str,
    body: LicenseReviewIn,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    require_role(c, acc, "asset_reviewer")
    async with c.uow() as uow:
        row = await uow.session.get(AssetLicenseRow, license_id, with_for_update=True)
        if row is None:
            raise NotFound("license")
        row.review_status = body.status
        row.reviewer = acc.subject
        return {"id": row.id, "review_status": row.review_status}


# ---- versions ----------------------------------------------------------------------------------------


@router.post("/v1/admin/assets/import", status_code=201)
async def import_asset(
    body: AssetManifest, acc: Account = Depends(current_account), c: Container = Depends(get_container)
):
    """Register an asset version in quarantine. Versions are immutable: re-importing is a conflict."""
    require_role(c, acc, "asset_importer")
    async with c.uow() as uow:
        if await uow.session.get(AssetLicenseRow, body.license_id) is None:
            raise AppError("license_missing", 422, license=body.license_id)
        asset = await uow.session.get(Asset, body.id)
        if asset is None:
            uow.session.add(Asset(id=body.id, kind=body.kind.value))
            await uow.session.flush()
        elif asset.kind != body.kind.value:
            raise AppError("asset_kind_mismatch", 422, kind=asset.kind)
        existing = await uow.session.scalar(
            select(AssetVersion.id).where(
                AssetVersion.asset_id == body.id, AssetVersion.version == body.version
            )
        )
        if existing is not None:
            raise Conflict("asset_version_exists", ref=f"{body.id}@{body.version}")
        v = AssetVersion(
            asset_id=body.id,
            version=body.version,
            kind=body.kind.value,
            sha256=body.blob_sha256,
            size_bytes=body.size_bytes,
            manifest=body.model_dump(mode="json", by_alias=True),
            license_id=body.license_id,
            state=AssetState.quarantine.value,
            qa={},
            history=[],
            imported_by=acc.subject,
            created_at=uow.now,
        )
        _move(uow, v, AssetState.quarantine, acc.subject)
        uow.session.add(v)
        await uow.session.flush()
        for d in body.dependencies:
            uow.session.add(AssetDependency(version_id=v.id, dependency_ref=d))
        for fam in body.family_ids:
            uow.session.add(
                AssetCompatibility(
                    version_id=v.id,
                    family_id=fam.value,
                    rig_version=body.rig_version,
                    slot=body.slot.value if body.slot else None,
                )
            )
        await uow.session.flush()
        return present(v, admin=True)


@router.post("/v1/admin/assets/{asset_id}/{version}/validate")
async def validate_asset(
    asset_id: str,
    version: str,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    """Automated rights + manifest checks. Pass -> `validated`; fail -> stays, with the reasons in `qa`."""
    require_role(c, acc, "asset_importer")
    async with c.uow() as uow:
        v = await _version(uow, asset_id, version, lock=True)
        if v.state not in {AssetState.quarantine, AssetState.rights_review, AssetState.normalized}:
            raise Conflict("asset_bad_state", state=v.state)
        m = AssetManifest.model_validate(v.manifest)
        lic = await uow.session.get(AssetLicenseRow, v.license_id)
        fails = automated_checks(m, lic)
        for d in m.dependencies:
            dep = await _by_ref(uow, d)
            if dep is None or dep.state in {AssetState.revoked, AssetState.retired}:
                fails.append(f"dependency_unavailable:{d}")
        v.qa = {"automated": "failed" if fails else "passed", "failures": fails, "suite": m.qa.suite}
        if not fails:
            _move(uow, v, AssetState.rights_review, acc.subject, result="passed")
            _move(uow, v, AssetState.normalized, acc.subject)
            _move(uow, v, AssetState.validated, acc.subject)
        return present(v, admin=True)


@router.post("/v1/admin/assets/{asset_id}/{version}/approve")
async def approve_asset(
    asset_id: str,
    version: str,
    body: ReviewIn,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    """Art review sign-off. Separation of duties: the importer cannot approve their own import."""
    require_role(c, acc, "asset_reviewer")
    async with c.uow() as uow:
        v = await _version(uow, asset_id, version, lock=True)
        if v.state != AssetState.validated:
            raise Conflict("asset_bad_state", state=v.state)
        if v.imported_by == acc.subject:
            raise AppError("reviewer_is_importer", 403)
        _move(uow, v, AssetState.art_review, acc.subject, note=body.note)
        _move(uow, v, AssetState.approved, acc.subject)
        v.approved_by = acc.subject
        return present(v, admin=True)


@router.post("/v1/admin/assets/{asset_id}/{version}/publish")
async def publish_asset(
    asset_id: str,
    version: str,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    """Publish an approved version. Every dependency must already be published (closure rule)."""
    require_role(c, acc, "asset_publisher")
    async with c.uow() as uow:
        v = await _version(uow, asset_id, version, lock=True)
        if v.state != AssetState.approved:
            raise Conflict("asset_bad_state", state=v.state)
        deps = await uow.session.scalars(select(AssetDependency).where(AssetDependency.version_id == v.id))
        for d in deps.all():
            dep = await _by_ref(uow, d.dependency_ref)
            if dep is None or dep.state != AssetState.published:
                raise AppError("dependency_not_published", 422, ref=d.dependency_ref)
        lic = await uow.session.get(AssetLicenseRow, v.license_id)
        if automated_checks(AssetManifest.model_validate(v.manifest), lic):
            raise AppError("asset_rights_changed", 422)  # licence was rejected after validation
        _move(uow, v, AssetState.published, acc.subject)
        v.published_by = acc.subject
        asset = await uow.session.get(Asset, v.asset_id)
        assert asset is not None
        asset.active_version_id = v.id
        await uow.publish(
            DomainEvent(
                "asset.published",
                uuid.uuid5(uuid.NAMESPACE_URL, f"tla:asset:{v.asset_id}"),
                payload={"ref": ref(v), "kind": v.kind},
                durable=False,
            )
        )
        return present(v, admin=True)


@router.post("/v1/admin/assets/{asset_id}/{version}/{action}")
async def withdraw_asset(
    asset_id: str,
    version: str,
    action: str,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    """`retire` hides it from new use; `revoke` withdraws it (rights problem). History is kept."""
    if action not in {"retire", "revoke"}:
        raise NotFound("action")
    require_role(c, acc, "asset_publisher")
    async with c.uow() as uow:
        v = await _version(uow, asset_id, version, lock=True)
        if v.state in {AssetState.retired, AssetState.revoked}:
            raise Conflict("asset_bad_state", state=v.state)
        _move(uow, v, AssetState.retired if action == "retire" else AssetState.revoked, acc.subject)
        asset = await uow.session.get(Asset, v.asset_id)
        if asset is not None and asset.active_version_id == v.id:
            asset.active_version_id = None
        return present(v, admin=True)


@router.get("/v1/admin/assets/{asset_id}/{version}")
async def get_asset_admin(
    asset_id: str,
    version: str,
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    roles = set(c.settings.admin_roles.get(acc.subject, []))
    if not roles & {"asset_importer", "asset_reviewer", "asset_publisher"}:
        raise AppError("forbidden_role", 403, role="asset_*")
    async with c.uow() as uow:
        return present(await _version(uow, asset_id, version), admin=True)


@router.get("/v1/assets/search")
async def search_assets(
    kind: AssetKind | None = None,
    family: str | None = None,
    slot: str | None = None,
    limit: int = Query(50, ge=1, le=200),
    acc: Account = Depends(current_account),
    c: Container = Depends(get_container),
):
    """Published, compatible assets only (spec §22). Unapproved and withdrawn versions never appear."""
    async with c.uow() as uow:
        stmt = select(AssetVersion).where(AssetVersion.state == AssetState.published.value)
        if kind is not None:
            stmt = stmt.where(AssetVersion.kind == kind.value)
        if family is not None or slot is not None:
            stmt = stmt.join(AssetCompatibility, AssetCompatibility.version_id == AssetVersion.id)
            if family is not None:
                stmt = stmt.where(AssetCompatibility.family_id == family)
            if slot is not None:
                stmt = stmt.where(AssetCompatibility.slot == slot)
        rows = await uow.session.scalars(
            stmt.order_by(AssetVersion.asset_id, AssetVersion.version).limit(limit)
        )
        return {"items": [present(v) for v in rows.unique().all()]}


module = Module(
    name="assets",
    router=router,
    requires=("account",),
    models=("tla_api.modules.assets.models",),
)
