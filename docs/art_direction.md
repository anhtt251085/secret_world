# Art direction: 3D cartoon (production target)

> **Superseded in part by spec v0.4 (2026-12-11, founder decisions):** languages EN/JA/VI are all P0;
> the first environment is a **new art-directed room** (`room.cozy.v1`), not the Kenney room and not the
> neon city (the city stays as a later paid district); the character style is **beautiful chibi**
> (`chibi_biped_v1`), assembled automatically from commissioned modular parts rather than per-customer
> image-to-3D. Avatar budget: ≤ 25k triangles, ≤ 8 MB cap (~3 MB goal); starter room + avatar ≤ 20 MB.
> Where this document differs, `TLA_Living_World_Technical_Spec_v0.4.md` wins.

Status: agreed direction, December 2026. Owner: product.

## Target look

The production look is a stylized 3D cartoon, like a frame from an animated feature film.
The user's references show:

- appealing proportions, with a large head and big expressive eyes with bright catchlights;
- soft, smooth skin and fur with subsurface warmth, and hair in simplified clumps;
- rich but soft colours, with clean, readable silhouettes;
- film lighting: a warm key light, a soft fill, and a coloured rim light that separates the
  character from the background;
- contact shadows and ambient occlusion, plus a little glow on light sources.

Environments are open worlds, not rooms: a futuristic neon city at night, in the cyberpunk
genre. The district is an original design, with our own architecture, signs and names, built
procedurally. More districts and moods are sold later as catalog items.

## What the app does now

| Layer | Implementation | Notes |
|---|---|---|
| Lighting rig | `RoomScene`: hemisphere fill, a shadow-casting key light, and a rim light from behind | Colours and intensities come from the environment's mood. |
| Ambient light | `RoomEnvironment` PMREM, at low intensity | Gives PBR materials soft reflections. |
| Post | `render/postfx.ts`: MSAA → GTAO (ambient occlusion) → bloom on HDR highlights only → output (neutral tone mapping, sRGB) | `?fx=low` or a weak device skips it; `data-fx` shows which path is used. |
| Environments | `render/city.ts`: `ENVIRONMENTS[sku] = { kind: "city", city, mood }` | An open-world neon district with a camera that follows the character and tap-to-walk. Catalog slot `environment`; switched with `PUT /v1/rooms/{id}/environment`. |
| Starter district | `env_neon_city`: a clear neon night | Granted to everyone. |
| First paid district | `env_neon_rain`: rain, mirror-wet streets and denser haze | USD 4.99 / JPY 780 / VND 119,000. Shows that one district can be sold again as a mood. |
| Characters | Procedural animals (placeholder); Factory GLBs from photos (`generatedAvatar`) | The procedural animals cannot reach the target look. Production characters must be textured meshes (see below). |

Real-time limits: a phone browser cannot match an offline film render (hair cards, cloth
simulation, path tracing). With good assets and the pipeline above, it can reach the look of a
stylized mobile game. The quality ceiling is set by the character asset, not the renderer.

## Production character spec

These apply to Factory output, artist templates or bought assets alike.

- **Format:** glTF 2.0 binary (`.glb`).
- **Size:** 15k–40k triangles, and at most 60k (the Factory quality gate). One to three materials.
- **Textures:**
  - PBR: base colour, normal, and an ORM map (occlusion, roughness, metalness).
  - 1024² on mobile, 2048² on the high tier; KTX2 compressed when shipping.
- **Rig:** humanoid, or a quadruped with a humanoid upper body, with `idle`, `walk` and
  `wave` clips at minimum. The Factory uses Meshy's rig and animation option.
- **Face:** either blendshapes (joy, sad, surprise, angry, blink, aa/ih/ou visemes), or the
  face-sprite decal that `generatedAvatar` already supports (expression images from the concept).
- **Materials:** skin and fur roughness 0.55–0.8 and metalness 0. Avoid baked lighting in the
  albedo: the image-to-3D prompt asks for "soft even studio lighting, no cast shadow" for this
  reason.
- **Style prompt:** the Factory concept prompt (`adapters/character_gen/fal.py`, `STYLE`) now
  asks for a high-end 3D cartoon render with appealing proportions, catchlight eyes and soft
  subsurface shading, in place of the earlier clay look.

## Environment product spec (for selling more districts)

- **Catalog item:** slot `environment`, layer `room`, prices per market and a localized name and
  description. Starter environments carry `"starter": true`.
- **Client entry:** `ENVIRONMENTS[sku]` holds:
  - a city preset: seed (layout), rain, fog colour and density, street wetness;
  - a mood: hemisphere, key and rim lights, ambient reflections, bloom, exposure and backdrop.
- **Cheapest new products:**
  - A new mood or weather over the same district: dawn haze, snow, a festival with lanterns,
    sakura, Tết.
  - A new seed for a different block layout.
- **Next steps up:**
  - new districts with their own landmark (a harbour with flying ferries, a rooftop garden,
    a market street);
  - a whole-scene GLB per district (from an artist or AI), with named empties for the spawn
    point and walk bounds. `buildWorld` picks the builder by `kind`, and the character code stays
    the same.
- **Ownership:** the server checks the entitlement before switching. A purchased environment is
  an ordinary entitlement, so refunds revoke it.
- **Originality:** genre conventions are fine (neon, rain, holograms, flying cars). Copying a
  specific game's city, logos, sign text, vehicles or characters is not.
