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

- `render/scene.ts` (`World`, about 700 lines) still owns the frame update: player control, NPC steering, beam and bolt firing, pickups, asteroids, system loading and camera. It runs on the old variable-dt loop. Its `Ship`, `Roid`, `Shot` objects carry meshes. The rules were extracted (`sim/game/combat.ts`, `ai.ts`, `navigation.ts`, `economy.ts`); the frame code was not, because it mutates meshes in the same statements. Follow-up: split `World` into a `sim/game/system.ts` (entities as plain data, driven by the fixed-step core and `sim/world.ts`) and a view that mirrors entities to meshes, subscribing to the bus.
- `ui/panels.ts` (about 560 lines) mixes markup and handlers. Transactions moved to `sim/game/economy.ts`; mission accept/abandon to `missions.ts`. Remaining direct mutations: scan/skim/drill, expedition event outcomes (`acts.choose`), bar actions. Follow-up: move to `sim/game/exploration.ts`.
- `P` (the player) is a module-level mutable singleton in `sim/game/state.ts`. Tests rely on it; replace with an injected game state when the worker split is attempted.
- Randomness in `World` uses `Math.random()` and `Date.now()` seeds; only `sim/` is deterministic.
- i18n: HUD buttons and toasts, title and death screens, menu and site tab names, site kinds, service names, the Game tab and save messages use `t()`. Not yet moved: market/outfitter/shipyard/mission card text, mission generation titles and descriptions (`sim/game/missions.ts`), `repLabel`, expedition event text (content), galaxy and station names templates, canvas labels, error strings in `state.ts`.
- Quality tiers: `core/quality.ts` defines budgets; only the pixel ratio is wired (renderer, live on change). The projectile, missile, ship and particle budgets are consumed by nothing until the new projectile pool replaces `World.shots`. High-tier numbers are provisional doubles of Medium.
- Galaxy diff (`Player.diff`) is saved and validated but nothing writes to it yet (needed by the faction war, 8.4).
- e2e: `npm run test:e2e` needs a Playwright Chromium install.
