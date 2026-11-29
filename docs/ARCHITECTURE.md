# Architecture (ISL-20 M1 foundations)

## Layers and import rules

```
src/core/     events.ts (typed bus), util.ts, quality.ts, i18n.ts, rng.ts, fixedstep.ts   no three.js, no DOM
src/content/  schema, data tables, events, validation                                   no three.js, no DOM, no sim
src/sim/      deterministic physics (flight, collision, projectiles, ...)
src/sim/game/ game rules: state, galaxy, missions, economy, combat, ai, navigation        no three.js, no DOM
src/save/     schema, migrate, store (IndexedDB / localStorage)                           may use sim, never render/ui
src/render/   scene.ts (World), meshes.ts, dispose.ts, projectileRenderer.ts              three.js; may use sim, never ui
src/ui/       hud.ts, panels.ts, app.ts                                                   DOM; may use everything below
src/main.ts   boot and game loop
```

`tests/architecture.test.ts` and `tests/sim/purity.test.ts` enforce these. `src/data.ts` and `src/events.ts` are legacy shims over `src/content`.

## Events

`bus` in `src/core/events.ts`. The simulation emits `weaponFired`, `hit`, `shipDestroyed`, `docked`, `jumpStart`, `jumpArrived`, `cargoChanged`, `creditsChanged`, `repChanged`, `missionUpdated`. Nothing subscribes yet; audio, VFX and haptics should.
Credits must change through `addCredits()`, cargo through `addCargo/removeCargo`, reputation through `adjustRep`, so the events stay complete.
Known gaps: `weaponFired` is emitted for bolts and missiles but not for continuous beams; `hit` is emitted every frame a beam hits; `missionUpdated` never emits `offered`.

## Saves

Payload version `SAVE_VERSION` (sim/game/state.ts), ordered migrations in `save/migrate.ts` (`MIGRATIONS[i]` upgrades version i+1). Stored as an envelope per slot: `auto1..auto3` (rotating, at most once per 30 s) and `manual`. Invalid saves move to `driftline.save.corrupt.<timestamp>` and the newest valid slot is used. `save()` also writes the old `driftline.save.v1` key synchronously, as a copy that survives the page being hidden mid-write and as the pre-v2 import source. Export is `DLSAVE1.<checksum>.<base64>`.

## Remaining coupling and follow-ups

- `render/scene.ts` (`World`) is a mirror: it owns the camera, backdrop and meshes and reconciles them each frame with the `Arena` (`sim/game/arena.ts`), which owns ships, asteroids, pickups, AI, control and combat and steps them at a fixed 60 Hz (`core/fixedstep.ts`; main passes frame time, the sim runs whole 1/60 s steps; the camera and meshes interpolate). Remaining: cruise drive, the speed governor and the reaction-mass trickle are kinematic game rules rather than rocket thrust; beams are hit-scan.
- Live flight is Newtonian through `SimWorld` bodies: thrust, mass (hull + ammo + reaction mass), RCS torque, recoil from shots, reaction-mass burn and delta-v on the HUD (bar `ΔV`), flight assist toggle (button ASSIST / key Z; off = pure drift). Reaction mass refills on docking and by a slow scoop trickle (`SCOOP_REGEN`), so a drained ship is never stranded. Energy weapons recycle their ammo mass.
- Shots are pooled projectiles (`sim/projectiles.ts`) with swept collision through the spatial hash, drawn by one `InstancedMesh` per weapon (`render/projectileRenderer.ts`); the arena filters who may hit whom and steers homing missiles on the pool arrays.
- `ui/panels.ts` (about 560 lines) mixes markup and handlers. Transactions moved to `sim/game/economy.ts`; mission accept/abandon to `missions.ts`. Remaining direct mutations: scan/skim/drill, expedition event outcomes (`acts.choose`), bar actions. Follow-up: move to `sim/game/exploration.ts`.
- `P` (the player) is a module-level mutable singleton in `sim/game/state.ts`. Tests rely on it; replace with an injected game state when the worker split is attempted.
- All gameplay randomness (spawns, AI, spread, drops, point defence) comes from seeded RNGs in the arena; only cosmetic dust uses `Math.random()` in the renderer. Determinism is covered by `tests/arena.test.ts` (same hash at 30/60/144 fps) and `tests/sim/determinism.test.ts`.
- i18n: HUD buttons and toasts, title and death screens, menu and site tab names, site kinds, service names, the Game tab and save messages use `t()`. Not yet moved: market/outfitter/shipyard/mission card text, mission generation titles and descriptions (`sim/game/missions.ts`), `repLabel`, expedition event text (content), galaxy and station names templates, canvas labels, error strings in `state.ts`.
- Quality tiers: `profileOf(getQuality())` feeds the arena: projectile pool capacity (applied when a system loads), missile and ship caps, particle budget; pixel ratio applies live. High-tier numbers are provisional.
- Galaxy diff (`Player.diff`) is saved and validated but nothing writes to it yet (needed by the faction war, 8.4).
- e2e: `npm run test:e2e` needs a Playwright Chromium install and its system libraries (not available in the agent sandbox: run in CI).
- Coverage: `npm run test:coverage` gates >=80% line coverage over every file in `src/sim` (`@vitest/coverage-v8`, MIT, Vitest's official provider); CI runs it. Last local result 83.9% lines.
- Saves: `save()` writes a timestamped envelope as the synchronous emergency copy; `loadBest` takes the newest valid candidate across slots and that copy (unversioned v1 copies still import, as savedAt 0).
