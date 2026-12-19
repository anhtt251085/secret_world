# Releases

## v2.0 (in progress)

Chibi anime characters and a 2.5D world. See `docs/v2_plan.md`.

- Characters (`render/chibi2d.ts`): chibi anime kids with the species' animal ears and tail, drawn as
  layered SVG: six hair styles, anime eyes, seven expressions with blink and talking, manga emotes.
  Skin tone is the user's pick from curated swatches and is saved with the look (`palette.skin`).
- Look picker: live chibi preview whose hair, ears, tail and ahoge follow on springs; a tap plays a
  reaction (wave, surprise jump, curious tilt, happy hop).
- Room (`render/chibiAvatar.ts`): the chibi as a cut-out puppet with a card per bone, squash and
  stretch, anticipation hops, a bouncy walk, face swaps per expression and emotes for emotions and
  gestures.
- World (`render/cozyRoom25d.ts`): the cozy starter room painted in 2.5D, with illustrated walls and
  floor, furniture and toys as painted cut-out cards, and one fixed three-quarter view (zoom only).
  Walking rules are the same as v1. The neon districts are still the v1 3D city.
- Lively poses: a wink, leg kicks on hops, a hand held out (preview reactions and room idle poses).
- The "halloween" set: little bat wings on their own bones (they flutter, and flap fast in the air)
  and a round pumpkin hat with a curly stem and a tiny smile.
- The wardrobe (`render/chibiWardrobe.ts`, design brief in `docs/v2_wardrobe.md`): 31 new items in
  eight sets, each with a hero colour and a silhouette that reads at a glance:
  - Little Devil: soft horns, spiky wings with a cherry lining, a black heart dress, a heart lollipop.
  - Fairy Garden: rainbow see-through wings, a butterfly mask (eyes stay visible), a flower crown, a
    petal dress, a star wand, petal slippers, star face stickers.
  - Angel: a floating halo, feathered wings, a cream dress with gold trim.
  - Summer Festival: a yukata (left over right) with an obi bow, a fox mask worn on the side of the
    head, a goldfish uchiwa fan, geta.
  - Tết & Mid-Autumn: a red áo dài over white trousers, a nón lá, a lucky red envelope, a star lantern.
  - Seaside: a sailor dress, a sailor cap, heart sunglasses.
  - Cosy Winter: a pompom beanie, a knit scarf, fluffy boots, a mug of cocoa.
  - Royal: a little tiara, a red cape with a fluffy trim.
- Two new wearable slots: `back` (wings and capes, one at a time) and `hand` (props held in the right
  hand that move with the arm). The hooded cape and bat wings moved to `back`.
- Look picker: try-on chips grouped by set, with a "whole set" button that puts on one item per slot.
- Nine new painted rooms (`render/rooms25d.ts`, notes in `docs/v2_rooms.md`), sold in the room picker:
  Starlight Bedroom, Sakura Tea Room, Under the Sea, Candy Café, Snowy Cabin, Star Station, Wizard's
  Library, Tết Home and Treehouse. Each has its own walls, window view, door and floor, plus something
  drifting in the air (fireflies, petals, bubbles, sprinkles, snow, stardust, sparkles, leaves). They share
  the starter room's layout, walking rules and furniture cards.
- Conversation tone (`docs/v2_dialogue_tone.md`): replies mirror how the user writes (casual or polite,
  calm or excited, emoji or not), comfort a user who sounds down, take on the vibe of the room or world the
  character is in, and stay short and speakable when the user talks. The tone also sets the character's motion
  tempo and the voice's rate and pitch.
- Talking: a microphone button (speech-to-text on the device) and spoken replies (speech synthesis in EN, JA
  and VI), on for spoken turns or for every reply with the "Voice replies" toggle.
- Eight painted open worlds (`render/worlds25d.ts`, notes in `docs/v2_rooms.md`): Sakura Hills, Candy
  Kingdom, Coral Reef Garden, Lantern Old Town, Snowy Village, Moonlit Mushroom Forest, Cloud Kingdom and
  Sunset Beach. Each is a walkable plaza in a painted world that runs out to a 360° panorama, with scenery
  cut-outs that face the camera (fading when they come too close), drifting air and a follow camera.
- Motion library (`render/chibiMotion.ts`), shared by the preview and the room: 14 clips (wave, jump,
  hop, kick, offer, tilt, twirl, cheer, dance, shy, bow, clap, stretch with a yawn, glance) that ease in
  and out of the rest pose. They include eye glances, new shy and sleepy expressions, and a "zzz" emote.
  The preview cycles through all of them on taps. In the room the character plays idle routines when
  left alone (stretch, glance, twirl, dance, shy) without repeating one twice in a row, glances around,
  shifts her weight, hops when she turns round, and skips when happy.
- Dialogue gestures: the contract adds dance, cheer, bow, twirl, shy and clap. The offline scripted LLM
  bows to thanks, goes shy at compliments, cheers at "yay"/"すごい"/"tuyệt", twirls when asked to spin,
  and dances when asked to dance.
- The "magic" outfit set (catalog collection `magic`): the little witch dress (starry purple, lilac
  petticoat), the floppy witch hat with a star charm, and a hooded cape on its own bone that sways and
  flares. The hood goes up when no hat is worn and leaves openings for the animal ears; with a hat it
  folds down behind the neck. v1 renderers do not draw these items and do not list them.
- v1 for comparison: `?look=v1-2d` (layered animal) or `?look=v1-3d` (3D placeholder, 3D room).
- The character's voice (`docs/v2_voice.md`): replies are spoken in a small, cute voice of the character's own
  (sweet, bright or soft; picked at onboarding with a sample, or following the personality) in EN/JA/VI,
  instead of the device voice. A new `tts` port: `neural` (Kokoro-82M + Piper vi, on-server, pitch-and-formant
  "cute" pass), `chirp` (procedural babble) and `auto`. `GET .../messages/{turn}/voice` is metered by a daily
  character budget; the web plays the clip with lip flaps for its real length and falls back to the device
  voice. `make voice-models` fetches the pinned models.
- A static Character Factory demo (`apps/web/factory.html`, `npm run build:factory`): the real look picker,
  wardrobe try-on and chibi preview with no server. `scripts/build_factory_demo.py` records the assembled looks
  (every species x style, 12 shuffle batches) and the catalogue from the real API into `var/factory-demo`.
  The demo also takes the character into all 20 rooms and open worlds (recorded rooms and EnvironmentDNA),
  wearing the clothes being tried on: walk by tapping the floor, tap the character for a reaction.
- Music for every place (`docs/v2_music.md`): each of the 20 rooms and worlds has its own cute tune,
  composed in code and played with Web Audio (music box, koto, steel drum, chiptune...), with rain, waves,
  bubbles, snow and birds. 🎵 toggle; it ducks while the character talks. In the app and the factory demo.
- Softer cut-outs: prop contact shadows are round soft ellipses (they used to be clipped into a visible
  box), and the window sunbeam fades at its edges. The walking chibi is never mirrored any more (the flip
  squashed her to a paper-thin card): her eyes, head, lean, hair and tail show which way she walks, with a
  small hop when she turns.
- Rounder furniture: every painted part is shaded like a soft cushion (a cel shadow, a gloss highlight and
  floor shade, baked once per picture in `render/volume.ts`), and taps pass through a card's empty corners.
- Sparkle Quest, a complete little game (`docs/v2_game.md`, rules in `game/rules.ts`): in the open worlds,
  grumpy Grumbles wander about and the character casts four spells (Star Spark, Bubble Trap, Bloom Burst,
  Rainbow Beam) to cheer them up. Calmed Grumbles poof into coins, gems, hearts and mana. Score, combos,
  levels, Kings with slam rings and helpers, a star per world (all 10 to win), a pet that follows, collects,
  sparkles and shields (Puffbun, Kitsune, Dragonling, Chick), a shop with upgrades, home magic on the
  furniture, sound effects, and a HUD in English, Japanese and Vietnamese. Saved on the device. Walk with
  WASD or arrows, spells 1 to 4, Space to cast, or tap. In the app and the factory demo.
- Made for phones and tablets, played with one thumb: a floating thumb stick, auto-cast when standing
  still, a flick to dash out of danger, taps beside a Grumble that still count, a spell wheel in the
  thumb's corner with Wish Burst in its middle, one ☰ menu (with left-hand and auto-cast settings),
  two-finger camera, full-screen play that fits around notches in portrait and landscape, short buzzes,
  and a home-screen app icon. Keyboard and mouse play is unchanged (`docs/v2_game.md` §3).
- Wishlight, the story of the game (`docs/v2_story.md`: who it is for, the values and selling points, the
  world, the cast, the first 15 minutes, money and metrics). Your little self wakes in the Nest, you name it
  and tell it your name, a fallen wish-star called Pip crashes in, and the grey Hush drains the room; your
  kind words light up its heart (Heartlight) and the colour and music come back. Each island starts grey and
  muffled and brightens with every Grumble cheered up; its named Guardian's song returns with a colour
  sweep, then a thank-you, a postcard and a Wish Star. A wish egg hatches the pet; a mystery about Lull, a
  lonely grey moth, unfolds at 2, 5 and 8 stars; the finale is won with kind words and a colour you choose
  for Lull. Heartlight fills from chatting and pats and powers Wish Burst (E). A Wish Book keeps chapters,
  Lull's pages and postcards. All text in English, Japanese and Vietnamese (draft; native review needed).

## v1.0 (2026-12-18) — commit `b5a47f0`

The first complete loop, kept as a reference point while v2.0 is built.

- Onboarding: AI-labelled character with name, personality, dialogue locale (English, Japanese, Vietnamese).
- Assembled looks (CharacterDNA `tla.character.v1`) from the placeholder part library, with a look picker:
  2D layered preview (default) or 3D turntable, three options, style words, shuffle, clothes try-on.
- Room: the character as a 2D cut-out (or the 3D placeholder) in the cozy starter room and the paid neon
  districts; walking around furniture, taps, gestures, emotions, speech bubbles, clothes from the shop.
- Shop with fake-store checkout in development; owned and purchasable environments.

Git tag `v1.0` points at this commit. The tag could not be pushed from the build session; create it on
GitHub (Releases → Draft a new release → tag `v1.0`, target `b5a47f0`) or run
`git tag v1.0 b5a47f0 && git push origin v1.0` from a machine with push rights.
