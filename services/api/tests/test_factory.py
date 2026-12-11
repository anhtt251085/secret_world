from __future__ import annotations

import base64
import json

import httpx
import pytest
from tla_api.adapters.character_gen.fake import FakeCharacterGenerator
from tla_api.adapters.character_gen.fal import FalCharacterGenerator
from tla_api.main import create_app, default_registry
from tla_api.modules.factory.assets import glb_stats, tiny_glb, tiny_png
from tla_api.ports.character_gen import EXPRESSIONS

from .conftest import H, make_settings, reset_db

PHOTO = base64.b64encode(tiny_png((200, 120, 60))).decode()


async def adult(client: httpx.AsyncClient, user: str = "alice") -> dict[str, str]:
    h = H(user)
    r = await client.put("/v1/account/settings", headers=h, json={"age_confirmed": True})
    assert r.status_code == 200
    return h


def runner(app):
    return app.state.container.service("factory_runner")


async def new_job(client, h, **kw) -> dict:
    r = await client.post(
        "/v1/factory/jobs", headers=h, json={"photo": PHOTO, "subject": "pet", "consent": True, **kw}
    )
    assert r.status_code == 202, r.text
    return r.json()


async def test_photo_to_character_end_to_end(app, client):
    h = await adult(client)
    job = await new_job(client, h)
    await runner(app).wait_idle()
    job = (await client.get(f"/v1/factory/jobs/{job['id']}", headers=h)).json()
    assert job["status"] == "awaiting_choice"
    assert [c["brief"] for c in job["concepts"]] == ["faithful", "bolder", "wild"]
    assert job["mesh"] is None

    r = await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 1})
    assert r.status_code == 202
    await runner(app).wait_idle()
    job = (await client.get(f"/v1/factory/jobs/{job['id']}", headers=h)).json()
    assert job["status"] == "ready", job
    assert job["chosen"] == 1
    assert job["mesh"]["triangles"] == 8
    assert set(job["expressions"]) == set(EXPRESSIONS)
    assert job["attempts"] == [
        {"attempt": 1, "pass": True, "reason": None, "triangles": 8, "bytes": job["mesh"]["bytes"]}
    ]
    assert job["cost_usd_micros"] == 3 + 1 + len(EXPRESSIONS)

    # The customer's photo is gone once concepts exist.
    storage = app.state.container.storage
    with pytest.raises(FileNotFoundError):
        await storage.get(f"factory/{job['id']}/photo")
    gen = app.state.container.adapter("character_gen")
    assert gen.calls[:4] == ["concept:faithful", "concept:bolder", "concept:wild", f"mesh:{gen.calls[3][5:]}"]


async def test_requires_adult_consent_and_a_real_image(client):
    h = H("bob")
    r = await client.post(
        "/v1/factory/jobs", headers=h, json={"photo": PHOTO, "subject": "pet", "consent": True}
    )
    assert r.status_code == 403
    h = await adult(client, "bob")
    r = await client.post(
        "/v1/factory/jobs", headers=h, json={"photo": PHOTO, "subject": "pet", "consent": False}
    )
    assert r.json()["error"]["code"] == "photo_consent_required"
    bad = base64.b64encode(b"<svg>not a photo</svg>").decode()
    r = await client.post(
        "/v1/factory/jobs", headers=h, json={"photo": bad, "subject": "self", "consent": True}
    )
    assert r.json()["error"]["code"] == "photo_invalid"


async def test_daily_limit_and_ownership(app, client):
    h = await adult(client)
    jobs = [await new_job(client, h, briefs=["faithful"]) for _ in range(3)]
    r = await client.post(
        "/v1/factory/jobs", headers=h, json={"photo": PHOTO, "subject": "pet", "consent": True}
    )
    assert r.status_code == 429
    assert r.json()["error"]["params"]["limit"] == "3"
    await runner(app).wait_idle()
    other = await adult(client, "eve")
    assert (await client.get(f"/v1/factory/jobs/{jobs[0]['id']}", headers=other)).status_code == 404
    r = await client.post(f"/v1/factory/jobs/{jobs[0]['id']}/choose", headers=other, json={"index": 0})
    assert r.status_code == 404


async def test_choose_rules(app, client):
    h = await adult(client)
    job = await new_job(client, h, briefs=["wild"])
    await runner(app).wait_idle()
    r = await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 2})
    assert r.json()["error"]["code"] == "factory_bad_choice"
    assert (
        await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 0})
    ).status_code == 202
    await runner(app).wait_idle()
    r = await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 0})
    assert r.status_code == 409


@pytest.fixture
async def make_app(tmp_path, clock):
    apps = []

    async def build(gen, **settings):
        application = create_app(
            make_settings(tmp_path, **settings),
            overrides={"clock": clock, "character_gen": gen},
            registry=default_registry(load_plugins=False),
        )
        await reset_db(application)
        ctx = application.router.lifespan_context(application)
        await ctx.__aenter__()
        apps.append(ctx)
        client = httpx.AsyncClient(transport=httpx.ASGITransport(app=application), base_url="http://test")
        return application, client

    yield build
    for ctx in apps:
        await ctx.__aexit__(None, None, None)


async def test_quality_gate_retries_then_fails(make_app):
    app, client = await make_app(FakeCharacterGenerator(fail_mesh_times=1))
    h = await adult(client)
    job = await new_job(client, h, briefs=["faithful"])
    await runner(app).wait_idle()
    await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 0})
    await runner(app).wait_idle()
    job = (await client.get(f"/v1/factory/jobs/{job['id']}", headers=h)).json()
    assert job["status"] == "ready"
    assert [a["pass"] for a in job["attempts"]] == [False, True]
    assert job["attempts"][0]["reason"] == "not_glb"

    app, client = await make_app(FakeCharacterGenerator(fail_mesh_times=5))
    h = await adult(client)
    job = await new_job(client, h, briefs=["faithful"])
    await runner(app).wait_idle()
    await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 0})
    await runner(app).wait_idle()
    job = (await client.get(f"/v1/factory/jobs/{job['id']}", headers=h)).json()
    assert (job["status"], job["error"], len(job["attempts"])) == ("failed", "quality_gate", 2)


async def test_budget_is_checked_before_spending(make_app):
    gen = FakeCharacterGenerator()
    gen.estimate_usd_micros = {"concept": 1, "mesh": 10, "expression": 1}
    app, client = await make_app(gen, factory_max_cost_usd_micros=12)
    h = await adult(client)
    job = await new_job(client, h)  # 3 concepts = 3
    await runner(app).wait_idle()
    await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 0})
    await runner(app).wait_idle()
    job = (await client.get(f"/v1/factory/jobs/{job['id']}", headers=h)).json()
    # mesh: 3 + 10 > 12 is refused before the call is made
    assert (job["status"], job["error"]) == ("failed", "budget_exceeded")
    assert not any(c.startswith("mesh") for c in gen.calls)


async def test_account_deletion_removes_jobs_and_files(app, client):
    h = await adult(client)
    job = await new_job(client, h, briefs=["faithful"])
    await runner(app).wait_idle()
    exp = (await client.post("/v1/account/export", headers=h)).json()
    assert exp["factory"][0]["id"] == job["id"]
    assert (await client.delete("/v1/account", headers=h)).status_code == 202
    storage = app.state.container.storage
    with pytest.raises(FileNotFoundError):
        await storage.get(f"factory/{job['id']}/concept_0.png")


def test_glb_stats_and_gate():
    st = glb_stats(tiny_glb((10, 20, 30)))
    assert (st.ok, st.triangles, st.vertex_colors, st.textures) == (True, 8, True, 0)
    assert glb_stats(b"nope").reason == "not_glb"
    broken = tiny_glb((1, 2, 3))[:-4]
    assert glb_stats(broken).reason == "corrupt_glb"


async def test_fal_adapter_flow_and_key_isolation():
    """The key goes only to the queue host; result files are fetched without it."""
    seen: list[tuple[str, str | None]] = []
    glb = tiny_glb((5, 5, 5))

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append((str(req.url), req.headers.get("authorization")))
        url = str(req.url)
        if req.method == "POST":
            ep = url.removeprefix("https://queue.example/")
            body = json.loads(req.content)
            assert body["image_url"].startswith("data:image/png;base64,")
            return httpx.Response(
                200,
                json={
                    "status_url": f"https://queue.example/{ep}/requests/1/status",
                    "response_url": f"https://queue.example/{ep}/requests/1",
                },
            )
        if url.endswith("/status"):
            return httpx.Response(200, json={"status": "COMPLETED"})
        if url.startswith("https://queue.example/"):
            return httpx.Response(200, json={"model_glb": {"url": "https://files.example/m.glb"}})
        return httpx.Response(200, content=glb)

    gen = FalCharacterGenerator(
        "secret",
        mesh_model="trellis2",
        queue_url="https://queue.example",
        timeout_s=5,
        estimates={"concept": 1, "mesh": 2, "expression": 1},
        transport=httpx.MockTransport(handler),
    )
    asset = await gen.mesh(tiny_png((1, 2, 3)), seed=1)
    assert asset.data == glb and asset.cost_usd_micros == 2
    for url, auth in seen:
        assert (auth == "Key secret") == url.startswith("https://queue.example/"), url


async def test_fal_adapter_refuses_foreign_job_urls():
    def handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, json={"status_url": "https://evil.example/s", "response_url": "https://evil.example/r"}
        )

    gen = FalCharacterGenerator(
        "secret",
        mesh_model="meshy",
        queue_url="https://queue.example",
        timeout_s=5,
        estimates={"concept": 1, "mesh": 1, "expression": 1},
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(Exception, match="unexpected job url host"):
        await gen.mesh(tiny_png((1, 2, 3)), seed=1)


async def test_signed_urls_serve_assets_and_reject_tampering(app, client):
    h = await adult(client)
    job = await new_job(client, h, briefs=["faithful"])
    await runner(app).wait_idle()
    job = (await client.get(f"/v1/factory/jobs/{job['id']}", headers=h)).json()
    url = job["concepts"][0]["url"]
    assert url.startswith("/v1/dev/storage/factory/")
    r = await client.get(url)
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"
    assert r.content.startswith(b"\x89PNG")
    assert (await client.get(url.replace("sig=", "sig=0"))).status_code == 403
    assert (await client.get(url.replace("concept_0", "concept_1"))).status_code == 403


async def test_character_uses_only_own_ready_look(app, client):
    h = await adult(client)
    job = await new_job(client, h, briefs=["faithful"])
    await runner(app).wait_idle()
    body = {
        "name": "Tora",
        "dialogue_locale": "en",
        "family_id": "pet_cat_v1",
        "appearance": {"factory_job_id": job["id"]},
    }
    r = await client.post("/v1/characters", headers=h, json=body)
    assert r.json()["error"]["code"] == "factory_look_unavailable"  # still awaiting a choice
    await client.post(f"/v1/factory/jobs/{job['id']}/choose", headers=h, json={"index": 0})
    await runner(app).wait_idle()
    eve = await adult(client, "eve")
    assert (await client.post("/v1/characters", headers=eve, json=body)).status_code == 422  # not hers
    r = await client.post("/v1/characters", headers=h, json=body)
    assert r.status_code == 201, r.text
    assert r.json()["appearance"]["factory_job_id"] == job["id"]
