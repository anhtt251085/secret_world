"""Character assembly endpoints and the server-side DNA check (spec v0.4 §19)."""

from __future__ import annotations

from .conftest import H, onboard


async def _settings(client, user="alice"):
    r = await client.put(
        "/v1/account/settings",
        headers=H(user),
        json={"country": "US", "ui_locale": "en", "timezone": "Asia/Tokyo", "age_confirmed": True},
    )
    assert r.status_code == 200


async def test_parts_library_reports_real_coverage(client):
    r = await client.get("/v1/characters/parts/chibi_biped_v1", headers=H("alice"))
    assert r.status_code == 200
    lib = r.json()
    assert lib["schema"] == "tla.partlib.v1"
    assert {s["id"] for s in lib["species"]} == {"cat", "bunny", "bear", "dog"}
    assert all(n > 100 for n in lib["coverage"].values())
    r = await client.get("/v1/characters/parts/pet_cat_v1", headers=H("alice", "ja"))
    assert r.status_code == 422 and r.json()["error"]["code"] == "family_has_no_parts"


async def test_assemble_then_create_with_dna(client):
    await _settings(client)
    body = {
        "hints": {"species": "bunny", "tags": ["cute", "sleepy"], "colors": ["#c8b0ff"], "seed": 7},
        "count": 3,
    }
    r = await client.post("/v1/characters/assemble", headers=H("alice"), json=body)
    assert r.status_code == 200, r.text
    looks = r.json()["looks"]
    assert len(looks) == 3 and all(lk["species"] == "bunny" for lk in looks)
    assert (
        looks == (await client.post("/v1/characters/assemble", headers=H("alice"), json=body)).json()["looks"]
    )

    ch = await onboard(client, "alice", family_id="chibi_biped_v1", appearance={"dna": looks[1]})
    assert ch["appearance"]["dna"]["parts"] == looks[1]["parts"]

    # Patching with a broken record is refused with a localised reason.
    bad = {**looks[0], "parts": {**looks[0]["parts"], "ears": "ears_cat_01@1"}}
    r = await client.patch(
        f"/v1/characters/{ch['id']}",
        headers=H("alice", "vi"),
        json={"version": ch["version"], "appearance": {"dna": bad}},
    )
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "dna_part_incompatible" and "ears_cat_01@1" in err["message"]


async def test_create_rejects_dna_for_other_family_and_bad_hints(client):
    await _settings(client)
    look = (await client.post("/v1/characters/assemble", headers=H("alice"), json={})).json()["looks"][0]
    r = await client.post(
        "/v1/characters",
        headers=H("alice", "ja"),
        json={"name": "Mochi", "family_id": "pet_cat_v1", "appearance": {"dna": look}},
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "dna_family_mismatch"
    r = await client.post(
        "/v1/characters/assemble", headers=H("alice"), json={"hints": {"tags": ["gorgeous"]}}
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "style_tag_unknown"
    r = await client.post(
        "/v1/characters",
        headers=H("alice"),
        json={
            "name": "M",
            "family_id": "chibi_biped_v1",
            "appearance": {"dna": {**look, "morphs": {"eye_size": 0.99}}},
        },
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "dna_morph_out_of_range"


async def test_v2_looks_have_hair_and_skin_and_v1_looks_still_load(client):
    await _settings(client)
    body = {"hints": {"species": "cat", "seed": 11}, "count": 3}
    looks = (await client.post("/v1/characters/assemble", headers=H("alice"), json=body)).json()["looks"]
    assert all(lk["parts"]["hair"].startswith("hair_") for lk in looks)
    assert len({lk["parts"]["hair"] for lk in looks}) > 1, "the three looks show different hair"
    assert all(lk["palette"]["skin"] for lk in looks)

    # A look saved by v1.0 (no hair part, no skin colour) is still accepted.
    v1 = {**looks[0], "parts": {k: v for k, v in looks[0]["parts"].items() if k != "hair"}}
    v1["palette"] = {k: v for k, v in v1["palette"].items() if k != "skin"}
    ch = await onboard(client, "alice", family_id="chibi_biped_v1", appearance={"dna": v1})
    assert "hair" not in ch["appearance"]["dna"]["parts"]
