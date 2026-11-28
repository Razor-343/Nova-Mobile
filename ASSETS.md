# Assets and sources

## Audio (ISL-31)

**Procedural, no third-party audio.** Every sound effect and all music in Driftline is synthesised at runtime from
code. No audio file is downloaded, bundled or licensed from anyone; the audio download budget is 0 bytes.
No new runtime dependency was added (no Howler).

- Sound effects: `src/audio/catalogue.ts` is the catalogue as data (id, category, synth recipe, priority, max
  concurrency, variations, loudness, bus). `src/audio/synth.ts` renders a recipe to samples (oscillators, FM, filtered
  noise, envelopes, shaping) at 24 kHz, peak-normalised, deterministic per (id, variation). The engine renders each
  sound lazily on first use and caches the buffer. There are 150+ distinct entries covering every design 5.2 category:
  ship, weapons (10 families x 3 variants plus beam/charge/empty/turret), impacts, explosions (small/medium/large/capital,
  each with distant and debris-tail variants), mining, world ambience, UI and expedition stingers.
- Music: `src/audio/musicPlan.ts` (pure state logic, faction motifs, per-bar note schedules) and `src/audio/music.ts`
  (live Web Audio oscillators/noise). Layered stems crossfade by state; each faction has a 4-8 note motif.
- Haptics: `src/haptics/haptics.ts`, `navigator.vibrate` only (Android Chrome); no iOS web API exists.
- Original IP only; nothing is sampled, traced or derived from existing recordings.

Adding a sound: append an `add(...)`/`fam3(...)` entry in `catalogue.ts`; `tests/audio.test.ts` checks the count (>=120),
category coverage and that every sound renders without NaN, silence or clipping.
