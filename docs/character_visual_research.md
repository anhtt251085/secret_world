# Character visuals: how to reach business quality

Status: research and recommendation, 2026-12-10. Companion to `character_factory.md`.

## 1. Why the current characters fall short

Both our procedural animals (`render/animal.ts`) and the generator's parts GLBs (Piko and Mochi) are **assembled from primitives**: spheres, capsules and cones placed side by side. However good the rig, the look tops out at "toy made of balls":

| Gap | What premium characters have | What we have |
|---|---|---|
| Form | One sculpted, continuous surface. The head flows into the body. Shape language (squash, taper, overlap) is designed. | Separate primitives that intersect, with visible seams and uniform roundness. |
| Silhouette | Read-at-a-glance, asymmetric and exaggerated. | Symmetric, generic, and the same for every species. |
| Face | A designed eye and mouth set per character, drawn by an artist. Expressions are drawn, not scaled. | Spheres for eyes, and a flipped arc for the frown. |
| Surface | Painted textures, soft gradients, fur or plush sheen, subsurface warmth. | Flat vertex colour plus a toon ramp. |
| Motion | Keyframed animation with anticipation, overlap and follow-through. | Procedural sine curves. |

Code alone will not close these gaps. In this market the bar is set by artist-made characters (Animal Crossing, Pokémon Sleep, Duolingo, Finch, Talking Tom). Getting there takes an **art-directed asset pipeline**.

## 2. How commercial products do it

- **Template plus parametric variation.** Animal Crossing builds hundreds of villagers on a few artist-made body and head templates. Each villager changes colours, patterns, ears and tails, and its face. The face is a **texture-swapped eye and mouth set**: the head is split into the back of the head, the eye area and the mouth area, and the rig chooses which texture to show [V1]. This gives drawn, expressive faces with no facial rig, and it is the standard way to do expressive stylized faces cheaply [V2].
- **2D or 2.5D rigs on mobile.** Finch's characters are mostly flat, paper-doll rigs, which are light enough for a mobile app [V3]. Duolingo-style mascots run on Rive state machines with inputs such as `isSpeaking`, `mouthShape` and `isCorrect` [V4][V5]. Polish per dollar is very high, but it is 2D.
- **Keyframed 3D on a production rig.** Talking Tom is keyframed animation plus physics on a hand-made rig [V6].

## 3. Can AI generate the 3D model directly? (state at 2026-12)

| Tool | Notes | Licence or access |
|---|---|---|
| Meshy 7.x | Reviewers' pick for painted, stylized textures. API has **quadruped auto-rigging** with walk and run, plus 3 credits per animation [V7][V8]. Meshy-7 retires 2026-12-31 for image-to-3D. | Paid API (Pro plan or higher) |
| Tripo H3.1 | Clean, watertight meshes with quad topology, which helps rigging. Auto-rig is about $0.30 per run through resellers [V9][V10]. | Paid, commercial on Pro |
| Rodin Gen-2.5 | Best for a single flawless hero asset; photoreal-leaning [V11]. | Paid |
| TRELLIS.2 | Open, PBR output, needs a 24 GB GPU [V12]. | MIT, but the DINOv3 encoder has its own licence |
| Hunyuan3D 2.1 | Open, PBR, smooth bodies [V12]. | Community licence; **not valid in the EU, UK or South Korea** |
| UniRig | Open auto-rigger for humans, animals and creatures [V13]. | Open research |

Practitioner reports agree on the weak points. **Faces and eyes** are the main problem areas. Big heads and exaggerated eyes, which is exactly our style, are harder to lift from one image. Fused limbs and melted accessories turn into rigging problems, and most of the cleanup is still manual [V14][V15]. AI 3D can therefore deliver the **body and the uniqueness**, but not the **face quality or the expressions**. Those have to come from our own face system.

## 4. Options

| | A. Artist templates + parametric DNA | B. AI image-to-3D per user + auto-rig | C. 2D or 2.5D (Rive) | D. Better procedural (SDF blend, sheen) |
|---|---|---|---|---|
| Visual ceiling | **High.** We control it. | Medium-high for the body; low for the face without D-face. | **High**, but 2D | Medium. Still a toy. |
| Uniqueness per user | Medium-high (colours, patterns, proportion blendshapes, ears, tails, accessories) | **Highest** | Medium | Medium |
| Expressions and animation | **Full.** Shared clips plus a texture-swap face. | Generic clips; the face needs an overlay. | **Full** | Procedural only |
| Shop items fit | **Guaranteed.** Same template, same sockets. | Hard. Every mesh is different. | Good | Good |
| Cost to start | One artist, about 2–4 weeks per template (estimate) | API credits, about $0.3–1 per character, plus cleanup | One Rive artist | Engineering time only |
| Risk | Low | Quality varies; not every output is shippable. | Moves away from the 3D room | Will not reach the bar |

## 5. Recommendation

Use **A as the base, and add B and the face system on top**. This is the Factory's "Approach B, template" from spec v0.3, executed with real art in place of primitives:

1. **Commission three hero templates** from a stylized 3D character artist: `anthro_animal_v1` (cat first), `round_creature_v1` and `humanoid_v1`. Each template is:
   - one sculpted, retopologised mesh, 8–15k triangles;
   - a shared skeleton;
   - a UV layout with **separate eye and mouth texture slots**;
   - 5–8 proportion blendshapes (head size, chubbiness, ear shape, snout length and so on);
   - sockets for hat, glasses, back, hand and tail items;
   - a library of about 30 keyframed clips.
2. **Face system (D-face):** an atlas of drawn eye and mouth sets. There are about 10 expressions × several "eye styles", which become a DNA field. Expressions swap textures, as in Animal Crossing. Our emotion and gesture contracts already match this.
3. **The Factory decides only parameters.** For each interpretation, DNA picks the template, blendshape weights, palette, pattern texture, eye style and accessories. AI (VLM plus image models, with the style LoRA later) produces the concept art and the **pattern and fur textures**. Every result therefore stays on-model and works with every shop item.
4. **AI 3D (B) as an experiment, not the base.** Run a bake-off (Meshy, Tripo, TRELLIS.2) on the same three concepts. Score it with the same blind test as A. Ship it only for premium "collectible statue" items until it passes.
5. Keep **C (Rive)** as the fallback for 2D UI surfaces, such as notifications and widgets, which a 3D room cannot cover.
6. Rendering upgrade for any path:
   - `MeshPhysicalMaterial` sheen for plush fur [V16], used sparingly on mobile because it costs more per pixel;
   - environment lighting, soft contact shadows and AgX tone mapping;
   - keep the ink outline as a style option.

## 6. Two-week spike plan

| Day | Work | Output |
|---|---|---|
| 1–2 | Art direction: a mood board and 3 turnaround sheets (front, side, back, expressions) for the cat template. AI concept images may help, but an artist finalises. | Style guide v1 |
| 1–10 | Freelance artist models, rigs and animates the cat template (sculpt, retopology, UV, rig, 6 clips, 10 eye/mouth sets). | `cat_template.glb` |
| 3–5 | Engineering: a `TemplateAvatar` loader (glTF skin and clips, blendshapes, face-atlas swap, sockets), wired to the DNA. | Code |
| 3–6 | AI-3D bake-off: the same 3 concepts through Meshy, Tripo and TRELLIS.2, then auto-rig and render in our viewer. | Comparison sheet |
| 8–10 | Blind test with 20+ target users: our template vs AI-3D vs current vs 2 market references. Acceptance bar: ≥ 70% rate "would keep / would pay" and no worse than the references on "cute". | Go/no-go |

**Needs from the business:**
- an artist (or studio) and a budget;
- paid API access for the bake-off (Meshy Pro or Tripo credits), or a Hugging Face account with ZeroGPU quota for TRELLIS.2 and Hunyuan;
- 3–5 reference characters that define "acceptable" for us.

## 7. Requirement update: fully automatic generation from the customer's photo

Decision (product): every customer character is **generated automatically from their photo**. No human works on a customer's character. Artists may only make one-off, shared assets: the style guide, the face sprite style and shop items. The pipeline below meets that requirement, and section 5 changes as follows. Templates become optional, there for fallback and for socket fitting. They are not the source of each character.

| Step | Automatic stage | Model or tool (2026-12) | Why it raises quality |
|---|---|---|---|
| 1 | Consent and age check, then segment the subject | VLM plus a matting model | A clean input. Personality is never inferred. |
| 2 | **Stylize** into a 3D-friendly canonical concept: full body, front, A-pose, eyes open, mouth closed, plain background. Three briefs. | Qwen-Image-Edit-2511, then the TLA style LoRA (section 8 of the factory doc) | Image-to-3D quality depends most on a clean, consistent source image [V14][V15]. The LoRA makes every output on-brand. |
| 3 | **Multi-view** (back, left, right) from the concept | The same image editor | Multi-view input (Hunyuan3D 3.1, Tripo multiview) fixes the guessed back side. |
| 4 | **Mesh**: image or multi-view to textured GLB, 30–40k triangles | Meshy 7.1, Tripo H3.1, TRELLIS.2 or Hunyuan3D 3.1, behind one provider interface | Picked by the bake-off. Routing can be per species. |
| 5 | **Auto-rig** plus a shared clip library | Meshy or Tripo rig APIs (Meshy adds quadruped), or UniRig self-hosted | The same animations for every character. |
| 6 | **Face layer**: generate the expression sheet from the concept (joy, sad, surprise, angry, sleepy, wink), cut out the eye and mouth sprites, and project them as a swappable decal on the head | The image editor plus segmentation | Generated meshes bake the face in and cannot emote. This gives Animal Crossing-style drawn expressions with no rig [V1]. |
| 7 | **Sockets** for shop items: fit hat, glasses, back and hand anchors from rig bones and head bounds | Code | Universal shop items still fit. |
| 8 | **Quality gate**: render turntable frames, then a VLM scores on-model, cute, clean face, no fused limbs and the triangle budget. On a fail, retry with a new seed. After 2 fails, fall back to the nearest template coloured from the concept. | VLM plus code | No human, and no broken character reaches a customer. |

Cost per character, estimated from listed prices:
- Meshy textured + rig + animation is listed at $1.52 [fal].
- Image edits cost cents each.
- Expect about $1–3 for three concepts plus one chosen 3D model, if only the concept the customer picks goes to 3D.

Runner: `research/factory/auto3d.py`. Steps 2–4 and 6 are implemented, plus basic gate checks; providers are `meshy|tripo|trellis2|hunyuan` via fal.ai. First run (2026-12-10) was blocked: the fal.ai account balance is exhausted, and nothing was generated.

## Sources (checked 2026-12-10)

- [V1] 80.lv, Custom Animal Crossing villager rig in Blender: https://80.lv/articles/custom-animal-crossing-villager-3d-rig-built-in-blender
- [V2] Leadwerks forum, Facial expressions via texture swapping: https://www.leadwerks.com/community/topic/13209-facial-expressions-via-texture-swapping
- [V3] Contra, Expressive character animation for the Finch app: https://contra.com/p/seOAX3PZ-expressive-character-animation-for-finch-app
- [V4] DEV, Duolingo-style Rive mascots: https://dev.to/uianimation/how-duolingo-uses-rive-for-their-character-animation-and-how-you-can-build-a-similar-rive-mascot-5d19
- [V5] DEV, Rive character animation for mobile apps: https://dev.to/uianimation/rive-character-animation-for-mobile-apps-a-production-ready-design-and-state-machine-breakdown-5e3m
- [V6] Unity, Bringing My Talking Tom Friends 2 to life: https://unity.com/blog/bringing-my-talking-tom-friends-2-to-life
- [V7] Meshy API changelog (quadruped rigging): https://docs.meshy.ai/api/changelog
- [V8] Meshy API pricing: https://docs.meshy.ai/api/pricing
- [V9] WaveSpeed, Tripo3D Auto Rig API: https://wavespeed.ai/models/tripo3d/rig
- [V10] 3D Valley, AI 3D generators compared 2026: https://3dvalley.com/blog/best-ai-3d-model-generators
- [V11] Makerful, Tripo vs Hunyuan3D vs Rodin vs Meshy: https://www.makerful.ai/articles/ai-3d-model-generators-compared
- [V12] Open-source image-to-3D 2026 (TRELLIS.2 and Hunyuan3D licences): https://aitoolsdirectory.si/blog/best-free-open-source-image-to-3d-ai-models-2026
- [V13] UniRig (SIGGRAPH 2025): https://arxiv.org/abs/2504.12451
- [V14] Tripo, AI anime character to Blender cleanup: https://www.tripo3d.ai/blog/ai-anime-character-tripo-blender-workflow
- [V15] Tripo, Why your AI anime character breaks in 3D: https://www.tripo3d.ai/blog/tripo-pix-anime-3d-characters
- [V16] three.js docs, MeshPhysicalMaterial (sheen): https://threejs.org/docs/pages/MeshPhysicalMaterial.html.md
