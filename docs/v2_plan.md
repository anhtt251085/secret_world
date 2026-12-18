# v2.0 plan: chibi anime characters in a 2.5D world

Decided 2026-12-18: 2D characters and a 2.5D world are the right first commercial step. v1.0 is kept
as a reference (see `RELEASES.md`).

## Characters

- **Who:** chibi anime kids with animal ears and tails (cat, bunny, bear, dog). The species picks the
  ears and tail; everything else is a person. Characters are cute, never sexualised: child proportions,
  modest default clothes, no suggestive poses or expressions.
- **Look slots** (CharacterDNA keeps working; `hair` and the `skin` palette channel are new and
  optional, so v1 looks still load):
  - hair: bob, twin tails, long, short, ponytail, buns (colour = `fur`);
  - ears and tail: from the species parts (cat, fold, long, lop, round, small, flop, perk);
  - eyes: anime eyes (round, sparkle, sleepy, star), iris colour = `eye`;
  - tuft: ahoge (curl, spiky) or straight fringe;
  - mouth, cheeks, nose: small anime features;
  - pattern: ear and tail markings (stripes, tips, patch);
  - body and head shape and the four shape sliders;
  - skin: chosen by the user from curated tones, never inferred.
- **Expressions:** neutral, joy, surprise, sadness, curious, calm, dizzy, plus blink and talking.
- **Anime motion:** squash and stretch, anticipation before jumps, bouncy idle, spring physics on hair,
  ears, tail and ahoge, and manga emotes (heart, sparkle, sweat drop, "!", "?", music note, swirl).
- **Gestures:** wave, hop, nod, head shake, laugh, think, dizzy, walk.

## World (2.5D)

- The cozy starter room is drawn as an illustration: painted walls and floor on flat planes, furniture
  and toys as painted cut-out cards standing on the floor, a fixed three-quarter camera.
- Walking, tap-to-move, furniture placement and the server's EnvironmentDNA work as before; depth
  order comes from the 3D positions, so the character walks in front of and behind furniture.
- The neon districts follow the same approach (painted layers) in a later step.

## Art pipeline

The drawings are made in code to fix the structure (layers, joints, faces) and the motion. Shipping art
is painted by an illustrator to the same layers and replaces the drawings without other changes.

## Comparing with v1

`?look=v1-2d` and `?look=v1-3d` show the v1 animal renderers and the v1 3D cozy room.

## Progress

1. Data: optional `hair` slot and `skin` palette channel (done).
2. Chibi renderer and look picker with skin tones (done).
3. Chibi cut-out puppet in the room with spring physics and anime motion (done).
4. Painted 2.5D cozy room (done).
5. Next: the neon districts as painted 2.5D layers; illustrator art replacing the code drawings layer
   by layer; more hair and outfit parts.
