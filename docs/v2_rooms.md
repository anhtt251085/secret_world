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
