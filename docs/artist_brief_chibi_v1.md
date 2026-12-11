# Artist commission brief: `chibi_biped_v1` character family and `room.cozy.v1` room kit

**Version:** 1.0, 2026-12-11 | **Issued by:** TLA | **Contact:** [TLA contact]
**Basis:** TLA Living World spec v0.4, §6 (asset contract), §18.2 (bill of materials), §19 (character authoring), §20 (room), gate A1.

---

## 1. Project and goal

TLA Living World is a browser-based 3D virtual-life app. It runs on phones and desktops and is available in English, Japanese and Vietnamese.

Each user gets one cute character that lives in a cozy room. The character walks around, sits, sleeps, reads and talks. Users dress the character and decorate the room with items bought in a shop. Every user's character is **assembled automatically** from a shared library of modular parts (heads, eyes, ears, tails, tufts, palettes), so every part and every wearable must fit every character.

We are commissioning:
- the **base character family** (body, rig, face and animation);
- the first **modular parts and wearables**;
- the first **room kit**.

Together these set the visual identity of the product. **Appeal is a release gate:** if the character is not beautiful, we do not ship.

## 2. Style: "beautiful chibi"

### What we want
- **Upright animal-like mascot:** a cat, fox, bunny, bear or similar, standing on two legs. The first prototype is orange-cat inspired.
- **Proportions:** about **2 to 2.5 heads tall**, with a large head and a small, soft, rounded body.
- **Eyes:** big and expressive, with bright catchlights and clear iris shapes. The face must read at 200 px tall on a phone.
- **Forms:** soft and rounded, with simplified fur clumps and tufts and clean, readable silhouettes from front, side and back.
- **Colour:** rich but soft, with warm accents. The palette must survive recolouring, because users choose fur colours and patterns.
- **Finish:** a stylized 3D animated-film look under real-time lighting. Our renderer adds:
  - a warm key light, soft fill and coloured rim light;
  - ambient occlusion;
  - gentle bloom on light sources;
  - neutral tone mapping.

  Materials must look good under this setup. Do not paint the lighting in.
- **The room:** warm, cozy, slightly toy-like. Soft bevels, chunky proportions matching the character's scale, and warm lamp light against a cool window view.

### What we do not want
- No copying, tracing or close imitation of any existing franchise, studio, game, mascot or character. **All designs must be original.** If a design is recognisably "X but recoloured", it will be rejected.
- No realistic anatomy, uncanny realism, or adult or sexualised styling.
- No crude primitive shapes such as sphere-and-capsule bodies or untextured blobs.
- No hard, noisy detail thinner than about 1 cm at 1 m character height, because it flickers on phones.
- No text, logos or brand marks baked into textures. All text is localized in the UI.

### Reference set (delivered in M0)
- **12 positive reference designs:** original concept paintings or quick renders covering species variety, palettes, expressions and wearables.
- **6 negative examples:** designs that miss the target, each with a one-line note on why. Examples: too realistic, eyes too small, silhouette unreadable, too close to an existing IP.

We use the reference set for art review of every later milestone, and to train our own style consistency models (see §7).

## 3. Scope and milestones

Each milestone is quoted, delivered and accepted separately. A milestone is accepted when its deliverables pass the tests in §6.

| ID | Milestone | Contents | Acceptance |
|---|---|---|---|
| **M0** | Concept sheet | Turnaround (front, ¾, side, back) of the base character; expression sheet (the 5 expressions + blink + visemes, §4.4); palette sheet with 5 fur palettes and 3 patterns; the 12 + 6 reference set; one room mood painting. | Signed off in art review before any modelling starts. |
| **M1** | Base body and rig `chibi_biped_v1` | One base body mesh, UV-unwrapped and skinned to the skeleton in §4.2; facial blendshapes per §4.4; sockets per §4.3. Body variants (`base`, `round`, `slim`) delivered later as morph targets or shape bands; leave topology room for them now. | Validator clean (§6); bind pose and extreme-pose contact sheet free of collapsing or candy-wrapper joints. |
| **M2** | Modular parts | Vertical slice: **3 eyes, 3 ears, 3 tails, 3 tufts/hair pieces**, all fitting M1. Later beta target (separate quote): 10 eyes, 8 ears, 5 tails, 5 tufts, 5 heads. | Every part works with every other part and with every M1 body variant, with no gaps or intersections in the certified poses. |
| **M3** | Wearables | **5 items, starting with 2 hats, 1 scarf, 1 bag, 1 more of your choice.** Rigid items attach to a socket; soft items are skinned to the same skeleton and bind pose. Each item declares which body regions it hides (e.g. `hides: ["ears"]`). | No visible clipping across all M1 variants and M4 clips; correct socket or skin binding. |
| **M4** | Animation and face | **8 clips:** `idle`, `walk`, `sit`, `sleep`, `wave`, `laugh`, `read`, `talk`. Locomotion is **in place** (the app moves the root). Loops are seamless. **5 expressions** + blink + A/I/U/E/O visemes as blendshapes (§4.4). | Clips play on every part combination with no foot sliding in place and no interpenetration with M3 wearables. |
| **M5** | Room kit `room.cozy.v1` | Room shell: floor, 2–3 walls, one window opening, one door. **8 furniture and activity props:** bed, chair, desk, floor or desk lamp, rug, bookshelf with books (books also as a separate holdable `book` prop), potted plant, toy. Each with anchors and colliders (§4.5). | Room loads within budget; character can reach and use every anchor with the M4 clips (sit on chair, sleep on bed, read at chair/desk). |
| **M6** | Window backdrops | **3 window backdrop themes:** `day`, `sunset`, `night`. Each is a set of 2–4 layered images (far sky, mid scenery, near foliage or frame) for mild parallax outside the window, plus a lighting note (key colour, intensity, rim colour). | Seamless layers at the target camera; no characters, logos or readable text; consistent with the room's light direction. |

## 4. Technical contract

### 4.1 General conventions

| Item | Requirement |
|---|---|
| Units | Metres. Character standing height about 0.9–1.1 m including ears. |
| Axes | +Y up, **+Z forward** (the character faces +Z), right-handed (glTF convention). |
| Origin | Root at ground level between the feet; room origin at floor centre. |
| Rest pose | A-pose (arms about 45° down), neutral face, eyes open. |
| Transforms | Applied and normalized; no negative scale; no unapplied modifiers in exports. |
| Format | glTF 2.0 binary (`.glb`); Blender source `.blend`. |
| Materials | PBR metallic-roughness: base colour, normal, ORM (occlusion/roughness/metalness). Skin and fur roughness 0.55–0.8, metalness 0. **No baked lighting or cast shadows in base colour.** Emissive only on light sources. |
| Textures | Power-of-two sizes (512, 1024, 2048), suitable for KTX2/Basis compression. sRGB for base colour; linear for normal/ORM. Recolourable areas (fur, pattern) on a separate mask channel or texture. |
| Naming | ASCII, lowercase, snake_case (see §9). Node names are part of the contract. |

### 4.2 Skeleton

| Item | Requirement |
|---|---|
| Bone set | **VRM 1.0 humanoid** bone names and hierarchy (`hips`, `spine`, `chest`, `upperChest`, `neck`, `head`, `leftEye`/`rightEye`, shoulders, arms, hands with fingers as needed, legs, feet, toes). Provide the mapping table even if names match. |
| Extra bones (optional per part) | `ear_L_01..02`, `ear_R_01..02`, `tail_01..04`, `tuft_01..02`. Parts may use only these extra bones. |
| Influences | Maximum **4 joint influences per vertex**, weights normalized. |
| Bind pose | One shared bind pose for the body, every part and every skinned wearable. |
| Versioning | Skeleton and mesh topology versioned separately (`rig_version`, `mesh_topology_version`); any change to either is a new version. |

### 4.3 Sockets

Empty nodes parented to the named bone. Use **exactly** these names:

| Socket | Parent bone | Use |
|---|---|---|
| `head` | `head` | hats, hair accessories |
| `neck` | `neck` | scarves, collars, necklaces |
| `hand_l` | `leftHand` | held props (left) |
| `hand_r` | `rightHand` | held props (right), e.g. `book` |
| `back` | `upperChest` | bags, wings, capes |

### 4.4 Face: blendshapes (morph targets)

Names are exact. Each target is valid alone and in the combinations listed.

| Group | Names |
|---|---|
| Blink | `blink_L`, `blink_R` |
| Mouth | `jaw_open`, `smile`, `frown`, `cheek_puff` |
| Brows | `brow_up`, `brow_down` |
| Expression | `surprise` |
| Visemes | `aa`, `ih`, `ou`, `ee`, `oh` |

The **5 expressions** used by the app are built from these targets and named `neutral`, `joy`, `sadness`, `surprise` and `curious`. Deliver a table of target weights for each.

Required combinations:
- every viseme with `smile`;
- blink with every expression;
- `jaw_open` with `surprise`.

Eyes follow a gaze target through the `leftEye` and `rightEye` bones.

### 4.5 Room kit conventions

| Item | Requirement |
|---|---|
| Grid | Furniture footprints and anchor positions snap to a **0.25 m grid**. Rotations in 90° steps. |
| Anchors | Empty nodes with +Z facing the direction the character faces when using it: `spawn`, `door`, `anchor_sit_*`, `anchor_sleep_*`, `anchor_read_*`, plus `item_slot_*` for placeable spots (shelves, desk top). `*` is a 2-digit index, e.g. `anchor_sit_01`. |
| Colliders | Named box meshes `col_*` (axis-aligned, no render material), one or more per furniture item; hidden at runtime. Floor walk area as `col_floor`. |
| Separation | Each furniture item is its own `.glb`, because items are sold separately. The room shell contains no sellable furniture. |
| Window | The window opening has a named plane `window_backdrop` where the M6 layers render. |

### 4.6 Budgets

| Asset | Triangles | Materials | Textures | Compressed size |
|---|---|---|---|---|
| Character (body + default parts) | ≤ **25k** | ≤ **4** (excluding wearables) | ≤ **2 × 1024²** sets | ≤ **8 MB** hard cap, **~3 MB** goal |
| Single part (eyes/ears/tail/tuft) | ≤ 1.5k | shares body material or 1 own | atlas into body set where possible | ≤ 0.3 MB |
| Wearable | ≤ 3k | 1 | 1 × 512² or 1024² | ≤ 0.5 MB |
| Room shell | ≤ 8k | ≤ 3 | ≤ 2 × 1024² (trim sheet preferred) | ≤ 2 MB |
| Furniture / prop | ≤ 3k (bed/desk/shelf ≤ 5k) | 1–2 | 512² or 1024², shared atlas preferred | ≤ 0.6 MB |
| Window backdrop theme | n/a | n/a | 2–4 layers, 1536 × 1024 master, alpha where needed | ≤ 1.5 MB (WebP/AVIF) |
| **Starter scene total** (room + 8 props + 1 backdrop + avatar) | ≤ 120k on screen | ≤ 40 draw calls | | ≤ **20 MB** |

## 5. Deliverables per asset

1. **Blender source** (`.blend`) with all modifiers, rig and shape keys, plus a one-line note of the Blender version.
2. **Runtime export** (`.glb`) per asset, exported with the settings documented in a short readme.
3. **Textures:** source resolution (PNG/EXR) and runtime resolution.
4. **Rig mapping table** (CSV): our bone name ↔ your bone name, plus sockets and extra bones.
5. **Blendshape weight table** for the 5 expressions (M1/M4).
6. **QA contact sheet:** front, side and back at rest, plus **extreme poses**:
   - arms up, arms crossed;
   - deep sit, lying down;
   - head turned 60°;
   - every M4 clip at 4 timestamps;
   - each wearable on each body variant.
7. **Third-party declaration:** every component you did not create yourself (textures, brushes with licence terms, base meshes, fonts, scans), with source and licence. "None" must be stated explicitly.
8. **AI-use declaration:** any use of AI tools in concepts, textures or meshes, with tool name and purpose (see §7).
9. **Licence or assignment** document for the milestone (see §7).

## 6. Acceptance tests we run

| Test | Pass condition |
|---|---|
| Khronos glTF Validator | Zero errors; warnings explained. |
| TLA asset validator | Bone, socket, blendshape, anchor and collider names exactly as §4; budgets in §4.6; ≤ 4 weights per vertex, normalized; no zero-weight vertices; finite transforms; power-of-two textures; no external URIs. |
| Fit test | Every part × every body variant × every wearable × every M4 clip: no visible major clipping in certified poses (target ≥ 98% of combinations, 0 broken rigs). Failing combinations must be fixed or explicitly marked incompatible. |
| In-engine render | Rendered in our three.js viewer with our lighting rig on desktop and a mid-range phone; checked for shading seams, flicker and colour shifts. |
| Room usability | Character reaches every anchor from `spawn` on the 0.25 m grid without passing through `col_*`; sit/sleep/read clips align with their anchors. |
| Art review | Compared against the M0 reference set by the TLA art owner. Appeal, silhouette and expression readability are judged at phone size. |

We report failures within 5 working days of delivery with screenshots. One round of fixes per milestone is included in the quote. Further rounds are agreed separately.

## 7. Rights and contract terms

- **Ownership.** Either a full assignment of copyright (work made for hire where applicable), or an exclusive, perpetual, irrevocable, worldwide licence, transferable and sublicensable. Either form must cover:
  - commercial use in games and apps on any platform;
  - delivery of runtime files to end-user devices;
  - sale of individual items in-app (in-game entitlements);
  - modification, recolouring, derivatives and new variants made by us or other contractors;
  - marketing use: screenshots, trailers, store pages.
- **Reference and training use (preferred, please state if excluded).** Use of the delivered artwork and renders as reference and training data for TLA's own internal style-consistency models, used only to generate TLA assets. If you exclude this, quote both options.
- **Third-party content.** No third-party assets, scans or base meshes without prior written disclosure and our approval, including their licence. Non-commercial (NC) and "no redistribution" licences are not acceptable.
- **AI-generated content.** Allowed only with prior disclosure and our approval, per use. Undisclosed AI-generated content is grounds for rejection.
- **Originality.** You warrant the work is original and does not imitate an existing character, franchise or brand.
- **Moral rights.** Waived, or agreed not to be asserted, where the law allows. Credit in the app's credits screen is offered by default; tell us how you want to be credited, or if you prefer no credit.
- **Source files.** All source files (§5) are delivered and covered by the same rights.
- **Confidentiality.** Designs, this brief and unreleased plans are confidential until we publish them.

## 8. Timeline and quote request

Please send:
1. A **quote per milestone (M0–M6)**, separately priced, plus the M2 beta-target extension as an option.
2. **Estimated duration** per milestone and which milestones can run in parallel. M0 must finish before M1–M3; M5 and M6 can start after M0.
3. **Portfolio links** showing stylized/chibi characters, real-time rigging with blendshapes, and game-ready props.
4. Your **revision policy** and the **rights options** you offer (§7), including the price difference if training use is excluded.
5. Any **budget or contract-term deviations** from §4.6 or §7 you would recommend, with reasons.

We do not publish a budget in this brief; please quote. Questions to **[TLA contact]**.

## 9. Appendix: naming and folder layout

### File naming
```
chibi_biped_v1_body_<variant>_v<major>.<minor>.<ext>      e.g. chibi_biped_v1_body_base_v1.0.glb
chibi_biped_v1_<part>_<name>_v<major>.<minor>.<ext>       part ∈ eyes|ears|tail|tuft|head
wear_<slot>_<name>_v<major>.<minor>.<ext>                 slot ∈ head|neck|back|hand
anim_chibi_biped_v1_<clip>_v<major>.<minor>.glb           clip ∈ idle|walk|sit|sleep|wave|laugh|read|talk
room_cozy_v1_shell_v<major>.<minor>.glb
furn_<name>_v<major>.<minor>.glb                          e.g. furn_bed_v1.0.glb, prop_book_v1.0.glb
bg_<theme>_<layer>_v<major>.<minor>.png                   theme ∈ day|sunset|night; layer ∈ far|mid|near
```

### Delivery folder
```
TLA_<vendor>_<milestone>_<yyyymmdd>/
  README.md                  export settings, Blender version, known issues
  source/                    .blend files, source textures
  runtime/                   .glb files, runtime textures
  textures/
  qa/                        contact sheets (PNG/PDF), clip previews (MP4)
  tables/                    rig_mapping.csv, blendshape_weights.csv, anchors.csv
  legal/                     third_party.md, ai_use.md, licence_or_assignment.pdf
```
