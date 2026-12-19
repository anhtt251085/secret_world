# Sparkle Quest: game design (v2.0)

Sparkle Quest is the game inside the TLA living world: a cozy action-collecting game for the chibi characters,
their pets and the rooms and worlds the store sells. This document is the design; the numbers live in
`apps/web/src/game/rules.ts` (keep the two in step), the scene layer in `game/layer.ts`, the art in
`game/art.ts` and the HUD in `ui/GameHud.tsx`.

> **The story comes first.** Why the player plays (Wishlight: the Hush, Pip, the Guardians, Lull, Heartlight)
> is in `docs/v2_story.md`. In the story the Kings below are the islands' **Guardians**, stars are **Wish
> Stars**, and finishing the game is the finale, not a score screen. This document keeps the rules of play.

## 1. Pillars

1. **Cute first, never violent.** Monsters are *Grumbles*: grumpy little creatures. Magic doesn't hurt them, it
   **cheers them up**: they get a happy face, wiggle, go *poof* in a cloud of sparkles and hearts, and leave
   presents behind. No blood, no death animations, no scary sounds. This keeps the app safe for every age
   and on-brand with the chibi style.
2. **Your character is the hero.** The character from the Character Factory casts the spells with her own
   animation, in her own outfit, with her pet beside her. The game makes the character, the rooms and the
   worlds the user bought *more fun to own*.
3. **Short sessions, steady progress.** A world takes 3 to 6 minutes to clear a King. Progress (score, coins,
   level, stars, upgrades) is saved after every important moment, so closing the app never loses anything.
4. **One-thumb play.** Everything works with taps on a phone: tap the floor to walk, tap a Grumble to cast,
   tap a button for the area spell. Keyboard play is a bonus for desktop (WASD or arrows, 1 to 4, space).

## 2. Core loop

```
 home room ──(tap furniture: magic, hidden coins, rest on the bed)──┐
     │                                                              │
     ▼                                                              │
 open world ── Grumbles wander ── cast spells ── they cheer up ── rewards drop ── walk/pet collects
     │                                                    │
     │          enough cheered up → the King appears → slam rings, helpers → King cheers up → ⭐ star
     ▼                                                                                       │
 level up (new spells) · coins → magic shop (hearts, mana, power, pet treats) ◄──────────────┘
     │
     ▼
 10 stars (one per world) → victory, then chase a high score
```

## 3. Controls

The game is made for phones and tablets first, played with one thumb: **move to dodge, stand still to
cast**. Computers keep the keyboard and mouse. A device with a touch screen and no mouse gets the touch
layout (`detectTouch` in `game/store.ts`; `?touch=1` or `?touch=0` in the address forces it).

| Action | Phone / tablet (one thumb) | Keyboard and mouse |
| --- | --- | --- |
| Walk | put the thumb anywhere and slide: a floating stick appears under it; let go to stop. A quick tap walks to a spot | WASD / arrow keys (relative to the camera), or click the floor |
| Cast | **automatic**: standing still for a moment casts the chosen spell at the target Grumble if it is in range, else the nearest one (a Grumble right next to the character first, then the Guardian) | space bar or the 🪄 button; auto-cast can be turned on in How to play |
| Pick the target | tap a Grumble (a tap just beside it counts too); the target stays chosen until it is cheered up | click a Grumble |
| Dash | flick the thumb fast: a 1.8 m hop that nothing can hit (longer than the Guardian ring's radius), then a short rest | — |
| Choose a spell | the spell wheel in the thumb's corner (the chosen spell is ringed) | 1 to 4, or the spell bar |
| Wish Burst | the big 💖 in the middle of the wheel (glows when Heartlight is full) | E |
| Turn and zoom the view | two fingers | drag, scroll |
| Shop, Wish Book, help, sound, settings | the ☰ button in the other bottom corner | the top-right buttons |

Auto-cast only fires casts that can happen right now: when the chosen spell is cooling down or short of
mana it uses Spark, and it never walks closer or shows "no target" messages. A light push on the stick
walks slowly, a full push at full pace. Phones buzz briefly when the character is bumped, dashes or
cheers a Grumble up (Android; quiet when sounds are off).

If a tapped target is out of range, the character walks toward it and casts as soon as it is close enough.

**Playing on a phone.** On touch devices the game first offers "Play full screen": the scene fills the
screen (the browser's full screen where it allows it, otherwise the page), with room left for the notch
and the home bar. Portrait (one hand) and landscape both work. The menu has a left-hand setting that
mirrors the wheel and the ☰ button, and an auto-cast switch. The page can be added to the home screen
(`public/manifest.webmanifest`, the app icons) and then opens without the browser bar. Code:
`game/touch.ts` (the gestures), `GameLayer.stick/dash/autoCast` (`game/layer.ts`), the wheel and menu in
`ui/GameHud.tsx`; checks in `e2e/mobile.e2e.cjs` (an emulated iPhone 13, held both ways, and an iPad).

## 4. The character

| Stat | Start | Upgrades |
| --- | --- | --- |
| Hearts | 5 | +1 per *Bigger heart* (up to 8) |
| Mana | 6, refills 0.6 per second | +1 per *Deeper well* (up to 9) |
| Spell power | ×1 | +25 % per *Stronger spells* (up to ×1.75) |

A bump costs one heart and gives 1.5 s of safety. At zero hearts the character **faints**: a dizzy spin, then
she wakes at the world's entrance with full hearts. Nothing is lost: only the combo ends, and a King that was
out comes back later just as cheered-up as she left him (for the rest of the visit).

Levels come from XP (calming Grumbles): level *n* needs 20·(n−1)·n XP in total (40, 120, 240, 400...). Every
level refills hearts and mana.

## 5. Spells

| # | Spell | Mana | Cooldown | Effect | Learned |
| --- | --- | --- | --- | --- | --- |
| 1 | ✨ Sparkle Bolt | 0 | 0.45 s | homing bolt, 1 damage, 7 m | level 1 |
| 2 | 🫧 Bubble Trap | 2 | 3 s | 1 damage and freezes one Grumble in a bubble for 3.5 s (Kings 1.4 s) | level 2 |
| 3 | 🌸 Bloom Burst | 3 | 5 s | 3 damage to every Grumble within 2.8 m | level 3 |
| 4 | 🌈 Rainbow Beam | 5 | 8 s | 8 damage to everything in a 9 m line | level 5 |

The free bolt is always available, so a player is never stuck without magic. The costly spells are for crowds
and Kings, and mana is the pacing resource.

## 6. Grumbles (monsters)

Each open world has its own Grumble, drawn to match the place, with four faces: grumpy (default), angry
(about to charge), hurt (>< eyes when hit) and happy (cheered up).

| World | Grumble | Body | Behaviour | Tier |
| --- | --- | --- | --- | --- |
| Sakura Hills | Petal Slime | blob with a petal | hopper | 1 |
| Candy Kingdom | Gummy Grumble | gummy bear | hopper | 1 |
| Sunset Beach | Sand Crab | crab | charger | 2 |
| Coral Reef | Puff Grumble | puffer fish | drifter | 2 |
| Mushroom Forest | Shroomling | walking mushroom | hopper | 3 |
| Snow Village | Snow Puff | fluffy snowball with earmuffs | charger | 3 |
| Lantern Old Town | Lantern Wisp | paper lantern | drifter | 4 |
| Cloud Kingdom | Storm Puff | cloud with a lightning tail | charger | 4 |
| Neon City | Glitchling | pixel cube | charger | 5 |
| Neon Rain | Drip Glitch | pixel cube | drifter | 5 |

Behaviours:
- **Hopper:** moves only while in the air (squash, stretch, land), so it is easy to read and dodge.
- **Drifter:** floats and glides smoothly, bobbing up and down.
- **Charger:** walks up, stops, shakes with an angry face and a "!" (0.85 s warning), then dashes 2 m in a
  straight line toward where the character stood. Step aside!
- All of them wander until they notice the character (4.5 m), and rest 2 s after a bump.

Grumbles take 3 to 8 bolts (about 1.5 to 4 s of the free spell): their health grows 10 % per tier above 1. The plaza keeps 4 to 6 Grumbles alive (more in harder worlds), and new ones
pop up out of the ground with sparkles, at least 4 m from the character when there is room.

**Lucky Grumble** (8 % of spawns): golden and sparkly. It runs away and vanishes after 12 s, but it drops
8 to 12 coins and two gems. Chasing it is a small, exciting side goal.

## 7. Kings (bosses; the Guardians of the story)

After 8 to 12 Grumbles are cheered up in a world (more in harder worlds), its **King** appears: the same
Grumble at twice the size, wearing a crown, with a health bar at the top of the screen.
- It keeps about 2.8 m away and circles, so Bloom Burst still reaches it. It never sits on the character, so she always stays visible.
- **Slam rings:** every 6 s a pink ring (1.5 m) appears where the character stands, then fills over 1.6 s. When
  it lands, anyone still inside loses a heart. Walk out of it!
- **Helpers:** every 14 s it calls two Grumbles. No other Grumbles appear while the King is out.
- Health: 8 + 8 × tier (16 to 48).
- Rewards: 12 to 16 coins, 3 gems, a heart, a mana drop and the world's **star**. A King can be met again for
  points (and a bonus star toast), but each world's star counts once.

## 8. Rewards and score

| Pickup | Effect | Score |
| --- | --- | --- |
| 🪙 Coin | +1 coin (spend in the shop) | 10 |
| 💎 Gem | +1 gem (rare: 6 % per Grumble) | 100 |
| ♥ Heart | +1 heart (12 %) | 5 |
| 💧 Mana | +3 mana (20 %) | 5 |
| ⭐ Star | the world's star (Kings only) | 1000 |

Calming a Grumble scores 50 × tier × combo (×10 for a King). The **combo** grows by one step for every two
Grumbles calmed within 4 s of each other, up to ×5. Rewards pop out in a little arc, bounce, and bob on the
ground for 26 s (they blink in the last few seconds). They are collected by walking within 1.2 m, or by the
pet's magnet.

## 9. Pets

A pet follows the character everywhere, at home and in the worlds: it hops when moving, leans the way it goes
(never mirrored) and is happy when tapped. There are four original pets: **Puffbun** (a cloud bunny),
**Kitsu** (a little fox), **Dragonling** (a hovering baby dragon) and **Piyo** (a round chick). The pet can
be changed in the shop at any time. Pet treats raise its level:

| Pet level | Skill |
| --- | --- |
| 1 | collects rewards within 1.6 m of itself |
| 2 | also casts a little sparkle (0.5 damage) at the nearest Grumble every 3 s |
| 3 | sparkles every 2 s, magnet 3.2 m |
| 4 | a shield every 20 s that blocks one bump (🛡️ in the HUD) |

## 10. Home: magic on furniture

Rooms have no Grumbles: home is safe. Every piece of furniture and every toy reacts to a touch of magic:
- the bed and the sofa float and wobble, and resting on them refills hearts and mana;
- the ball bounces;
- the moon lamp switches its glow on and off;
- books flutter with music notes;
- everything else floats and wobbles with sparkles.

Each object hides 3 coins **once a day**, a small reason to come home every day. In the open worlds, tapping
scenery makes it wobble and sometimes drops a coin (35 %, once per 20 s per object); treasure chests give 5
coins and a gem once per visit.

## 11. Shop (coins)

| Upgrade | Costs (3 steps) |
| --- | --- |
| Bigger heart (+1 ♥) | 60, 120, 200 |
| Deeper well (+1 mana) | 50, 100, 160 |
| Stronger spells (+25 %) | 80, 160, 260 |
| Pet treat (pet level +1) | 40, 90, 150 |

Total 1,470 coins: roughly the coins from clearing every world once, so a full build arrives around the end of
the quest. The in-game shop sells **only** game upgrades for game coins. Real-money purchases stay what the
store already sells (rooms, worlds, outfits), and every world sold adds its own Grumble and King, so new
content keeps the game growing.

## 12. Winning

Collect all 10 stars (one per open world), then go home to the Nest for the story's finale (Lull, see
`v2_story.md` §5.5); the celebration screen with the final score follows it. After that, play on for a higher
score (the best is kept), or start over from the shop. When a Guardian is cheered up, its song also cheers up
every Grumble still on the island, and no new ones come for 18 s. The game holds still while someone is
talking, a postcard is open or the shop, Wish Book or help card is open.

## 13. Look and feel

- **Volume:** all painted cut-outs (furniture, scenery, Grumbles, pets, rewards) get the same baked anime
  cel-shading (`render/volume.ts`). Each outlined part becomes a soft pillow lit from the upper left, with a lilac
  shadow band, a gloss highlight and a little floor occlusion. Flat cards now read as rounded 3D toys while
  keeping the painted style.
- **Feedback:** the cast pose (hand thrust with a hop and a wink), homing bolts with sparkle trails, hit
  flashes and hurt faces, damage numbers, the happy wiggle and poof, coins arcing out, toasts, combo pop-ups,
  and a pink edge glow when the character is bumped. Grumbles that come between the camera and the character
  turn see-through.
- **Sound:** short synthesised sounds (Web Audio) for casts, hits, cheering up, coins, gems, level up, stars,
  the King and the pet, with their own on/off button. The world's music keeps playing underneath.
- **Languages:** all HUD text is in English, Japanese and Vietnamese.

## 14. Technical notes

- `game/rules.ts`: pure data and functions (spells, worlds, Grumbles, drops, levels, upgrades, saved
  progress parsing), unit tested.
- `game/layer.ts`: the three.js layer that sits on top of `RoomScene` through a small host interface: avatar,
  environment, room items, walking. It owns monsters, pickups, bolts, effects and the pet.
- `game/store.ts`: the HUD state (zustand). Progress is saved in `localStorage` (`tla.game.v1`).
- **Next (server):** move progress to the API (a `game_progress` table per character) and make score and
  rewards server-authoritative. The client would send compact *calm events* (world, monster kind, time) that
  the server checks against plausible rates before it grants coins, so leaderboards can't be faked. Daily home
  coins move to the server clock.
- **Later:** more spells (a heal and a pet swap), a King per room theme for events (Halloween, Tết), co-op visits
  to friends' worlds, and pet hats from the wardrobe.
