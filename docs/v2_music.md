# v2.0 — Music for every place

Every room and open world has its own cute background tune. The tunes are composed in code and played with
Web Audio (`apps/web/src/audio/music.ts`). There are no audio files, so nothing needs a license and nothing
needs downloading. All of it is original.

## How a tune is made

- **A theme per environment** (`THEMES`, keyed by catalog SKU): key, scale, tempo, meter, lead and answering
  instruments, accompaniment style, bass, pad, drums and ambience. An unknown place gets the cozy tune.
- **`compose(sku)`** writes a 16-bar loop in AA′BA form:
  - a melody that walks the scale and lands on chord tones on strong beats;
  - phrase endings that come home to the tonic;
  - a B section played by the answering instrument;
  - accompaniment (arpeggio, waltz, strum or pad), bass, drums, and little ambient touches.
  It is seeded by the SKU, so a place always plays the same tune and every place plays a different one.
- **Instruments** are small synths: music box, celesta, marimba, pluck, koto, flute (with vibrato), steel
  drum, chiptune, FM bell, pad, bass and synth bass. Percussion: kick, snap, hat, shaker, sleigh bells,
  wood block and tom. Ambience: rain, waves, bubbles, snow twinkles and birds.

| Place | Feel |
| --- | --- |
| Cozy Home | Music box over a plucked arpeggio, light swing, shaker |
| Starlight Bedroom | Celesta lullaby waltz in 3/4, soft pad, twinkles |
| Sakura Tea Room / Sakura Hills / Lantern Old Town | Koto and flute on Japanese pentatonic scales, birds; lantern-festival drums |
| Candy Café / Candy Kingdom | Swung marimba with brushes / a bouncy chiptune march |
| Cloud Kingdom / Under the Sea | Dreamy Lydian music box and bells over pads; bubbles under the sea |
| Coral Reef / Sunset Beach | Steel drum and marimba, island swing, waves |
| Snowy Cabin / Snowy Village | Celesta waltz / bells, with sleigh bells and snow twinkles |
| Tết Home | Bamboo-flute melody, plucked strings, festive drums |
| Treehouse / Mushroom Forest / Wizard's Library | Marimba and flute with birds / a mysterious Dorian flute / a celesta waltz |
| Star Station / Neon District / Neon Rain | Spacey chiptune / cute synth-pop / lo-fi with rain |

## Playing it

- **Toggle:** `MusicToggle` (🎵 / 🔇) sits in the room header and in the factory demo's room section.
- **Starting:** music is on by default, but browsers only start sound after a user action, so it begins at the
  first tap or key press. The on/off choice is remembered on the device.
- **Changing place:** cross-fades to the new place's tune.
- **When the character talks:** the music ducks to 30% for the length of the voice clip, then comes back.
- **Shared audio:** it runs on the same AudioContext as the character's voice, and the player schedules notes
  slightly ahead of time.

## Checks

- **Unit tests** (`audio/music.test.ts`): every environment has a theme, each loop is 16 bars, the melody stays
  in the scale and range and ends on the tonic, and every place's tune differs. Playback is also tested against
  a fake AudioContext: it loops, switches place and stops.
- **Offline render:** all 20 tunes were rendered in Chromium (16 s each). None is silent, and peaks are
  0.15–0.3 at the default volume, so nothing clips.
- **Not judged by ear yet.** Like the voices, the tunes need a listening pass.
