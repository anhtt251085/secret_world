# Releases

## v2.0 (in progress)

Chibi anime characters and a 2.5D world. See `docs/v2_plan.md`.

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
