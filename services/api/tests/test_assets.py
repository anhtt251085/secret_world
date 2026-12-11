"""Asset registry (spec v0.4 §18.3) and gate A0: unknown or non-commercial rights never publish."""

from __future__ import annotations

import httpx
import pytest
from tla_api.main import create_app, default_registry

from .conftest import H, make_settings, reset_db

ROLES = {  # identity subjects as the dev header adapter reports them
    "dev:importer": ["asset_importer"],
    "dev:artlead": ["asset_reviewer"],
    "dev:ops": ["asset_publisher"],
}


@pytest.fixture
async def aclient(tmp_path, clock):
    app = create_app(
        make_settings(tmp_path, admin_roles=ROLES),
        overrides={"clock": clock},
        registry=default_registry(load_plugins=False),
    )
    await reset_db(app)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://test") as cl,
    ):
        yield cl


CC0 = {
    "id": "kenney-furniture-cc0",
    "supplier": "Kenney",
    "spdx_or_custom": "CC0-1.0",
    "rights": {
        "commercial_game": True,
        "client_delivery": True,
        "in_game_sale": True,
        "modification": True,
        "standalone_redistribution": True,
        "model_training": True,
    },
}
NC = {
    "id": "some-nc-pack",
    "supplier": "X",
    "spdx_or_custom": "CC-BY-NC-4.0",
    "rights": {"noncommercial_only": True},
}


def manifest(id_="furniture.chair_round", version="1.0.0", license_id="kenney-furniture-cc0", **kw):
    return {
        "schema": "tla.asset.v1",
        "id": id_,
        "version": version,
        "kind": "furniture",
        "blob_sha256": "a" * 64,
        "size_bytes": 120_000,
        "triangles": 2_400,
        "license_id": license_id,
        "provenance": "cc0_pack",
        **kw,
    }


async def _license(c, body, status="approved"):
    assert (await c.post("/v1/admin/assets/licenses", headers=H("importer"), json=body)).status_code == 201
    r = await c.post(
        f"/v1/admin/assets/licenses/{body['id']}/review", headers=H("artlead"), json={"status": status}
    )
    assert r.status_code == 200


async def _step(c, ref, action, user, **kw):
    aid, ver = ref.split("@")
    return await c.post(f"/v1/admin/assets/{aid}/{ver}/{action}", headers=H(user), **kw)


async def test_full_lifecycle_and_search(aclient):
    c = aclient
    await _license(c, CC0)
    r = await c.post("/v1/admin/assets/import", headers=H("importer"), json=manifest())
    assert r.status_code == 201 and r.json()["state"] == "quarantine"
    ref = r.json()["ref"]

    # Not visible to players before publishing.
    assert (await c.get("/v1/assets/search", headers=H("player"))).json()["items"] == []

    assert (await _step(c, ref, "validate", "importer")).json()["state"] == "validated"
    # Separation of duties.
    assert (await _step(c, ref, "approve", "importer", json={})).status_code == 403
    r = await _step(c, ref, "approve", "artlead", json={"note": "fits the cozy palette"})
    assert r.json()["state"] == "approved" and r.json()["approved_by"] == "dev:artlead"
    assert (await _step(c, ref, "publish", "artlead")).status_code == 403  # wrong role
    r = await _step(c, ref, "publish", "ops")
    assert r.status_code == 200 and r.json()["state"] == "published"
    states = [h["to"] for h in r.json()["history"]]
    assert states == [
        "quarantine",
        "rights_review",
        "normalized",
        "validated",
        "art_review",
        "approved",
        "published",
    ]

    found = (await c.get("/v1/assets/search?kind=furniture", headers=H("player"))).json()["items"]
    assert [a["ref"] for a in found] == [ref] and "history" not in found[0]

    # Versions are immutable.
    r = await c.post("/v1/admin/assets/import", headers=H("importer"), json=manifest())
    assert r.status_code == 409 and r.json()["error"]["code"] == "asset_version_exists"

    # Revoking hides it again.
    assert (await _step(c, ref, "revoke", "ops")).json()["state"] == "revoked"
    assert (await c.get("/v1/assets/search", headers=H("player"))).json()["items"] == []


async def test_gate_a0_rights_and_dependency_closure(aclient):
    c = aclient
    await _license(c, CC0)
    await _license(c, NC)
    unreviewed = {**CC0, "id": "pending-pack"}
    assert (
        await c.post("/v1/admin/assets/licenses", headers=H("importer"), json=unreviewed)
    ).status_code == 201

    for lic, reason in (("some-nc-pack", "license_noncommercial"), ("pending-pack", "license_not_reviewed")):
        r = await c.post(
            "/v1/admin/assets/import", headers=H("importer"), json=manifest(id_=f"x.{lic}", license_id=lic)
        )
        r = await _step(c, r.json()["ref"], "validate", "importer")
        assert r.json()["state"] == "quarantine" and reason in r.json()["qa"]["failures"]

    # Over budget.
    r = await c.post(
        "/v1/admin/assets/import", headers=H("importer"), json=manifest(id_="x.heavy", triangles=90_000)
    )
    r = await _step(c, r.json()["ref"], "validate", "importer")
    assert "triangle_budget" in r.json()["qa"]["failures"]

    # A theme cannot publish before what it depends on.
    await c.post("/v1/admin/assets/import", headers=H("importer"), json=manifest(id_="furniture.lamp"))
    theme = manifest(id_="theme.cozy", kind="theme", dependencies=["furniture.lamp@1.0.0"], triangles=None)
    ref = (await c.post("/v1/admin/assets/import", headers=H("importer"), json=theme)).json()["ref"]
    await _step(c, ref, "validate", "importer")
    await _step(c, ref, "approve", "artlead", json={})
    r = await _step(c, ref, "publish", "ops")
    assert r.status_code == 422 and r.json()["error"]["code"] == "dependency_not_published"

    # Players and unknown users have no admin access.
    r = await c.post("/v1/admin/assets/import", headers=H("player", "vi"), json=manifest(id_="y.z"))
    assert r.status_code == 403 and "quyền" in r.json()["error"]["message"]
