# v2 rooms and worlds: design notes

Every room shares one layout space (the 6 x 6 m `room.cozy.v1` template), the same walking rules and the
same painted furniture cards, so a player can switch rooms without moving anything. A room is a
`RoomTheme` (`apps/web/src/render/rooms25d.ts`): two painted walls (window and door included), a painted
floor, the diorama's cut edge and something drifting in the air.

Principles:

- **One idea per room, readable in a thumbnail.** Each room has a hero colour and one signature view
  through its window (a moon, a cherry tree, a reef, a ringed planet).
- **Something always moves.** Fireflies, petals, bubbles, sprinkles, snow past the window, stardust, leaves.
- **Warm, safe, cosy.** No scary or violent props; magic is friendly (the library rug is a moon-and-stars
  charm, not a spell circle).
- **Real places, respectfully.** The tea room has tatami, a shoji door and a round window; the Tết home has
  red lanterns, apricot blossoms, a five-fruit tray, red couplet scrolls and a "Chúc Mừng Năm Mới" banner.
- **The window ties it to the world outside.** Rooms come in pairs with the open worlds (sakura, sea, snow,
  candy, lanterns) so a story can move from a room to a world.

| SKU | Room | Air |
| --- | --- | --- |
| env_starlight_bedroom | Starlight Bedroom: constellations, a moon night-light | fireflies |
| env_sakura_tearoom | Sakura Tea Room: tatami, shoji, a round window | petals |
| env_under_sea | Under the Sea: a brass porthole, coral, jellyfish lamps | bubbles |
| env_candy_cafe | Candy Café: dripping icing, a chocolate dado, a donut clock | sprinkles |
| env_snow_cabin | Snowy Cabin: logs, a fireplace with stockings, a wreath | snow past the window |
| env_star_station | Star Station: a viewport onto a ringed planet, a control panel | stardust |
| env_wizard_library | Wizard's Library: bookcases, floating candles, potions | golden sparkles |
| env_tet_home | Tết Home: lanterns, apricot blossoms, a five-fruit tray | golden petals |
| env_treehouse | Treehouse: a leafy window, vines, jar lanterns, a rope ladder | leaves |

The art is painted in code to fix structure and scale; an illustrator's paintings can replace a theme's
painters one at a time.

## Open worlds (v2.0)

The open worlds are the rooms' outdoor partners: a painted 2.5D world (`apps/web/src/render/worlds25d.ts`)
round a walkable plaza (radius 9 m). They are sold beside the rooms and the neon districts, and the server
compiles them as `district` scenes with the `world.follow.v1` camera. A world is a `WorldTheme`:

- **Painted ground**: 56 m square at 24 px/m, with the plaza, its border and paths in the middle and the
  world's ground fading out to the horizon.
- **Panorama**: a painted 360° strip on a cylinder 75 m out (sky, sun or moon, far hills and silhouettes),
  so the world goes on in every direction as the camera orbits.
- **Scenery cut-outs**: SVG cards that turn to face the camera, scattered in rings round the plaza. A few
  stand on the plaza (a Christmas tree, a treasure chest) and the character walks round them. Cards that
  come close to the camera fade so they never hide the character.
- **Air**: drifting particles in a box that travels with the character.
- **Follow camera**: like the neon district, the camera glides after the character and orbits freely.

| SKU | World | Air |
| --- | --- | --- |
| env_sakura_hills | Sakura Hills: a red gate, a red bridge, stone lanterns, cottages, a snowy peak | petals |
| env_candy_kingdom | Candy Kingdom: a checkerboard plaza, cupcake houses, lollipop trees, a rainbow | sprinkles |
| env_coral_reef | Coral Reef Garden: coral, kelp, giant shells, a treasure chest, light rays | bubbles rising |
| env_lantern_town | Lantern Old Town: golden houses by the river, silk lanterns, paper boats at dusk | lanterns rising |
| env_snow_village | Snowy Village: a festive tree, a snowman, log cabins, pine woods | snow |
| env_mushroom_forest | Moonlit Mushroom Forest: glowing giant mushrooms, a fairy ring, ferns | fireflies |
| env_cloud_kingdom | Cloud Kingdom: a pearl palace, floating islands, star lamps, a rainbow road | sparkles |
| env_sunset_beach | Sunset Beach: a beach-towel plaza, parasols, palms, a sandcastle, a glittering sea | sun glints |

Scenery cards are shared between worlds (`SCENERY`), so a new world is mostly a panorama painter, a ground
painter and a scenery list.
