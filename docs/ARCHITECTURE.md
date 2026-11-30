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

## Story engine (ISL-50, M5)

Data-driven and deterministic; everything under `src/sim/game`, no DOM or three.js. The tables are the M5 types in `content/schema.ts`
(`Requires`, `Effects`, `Character`, `DialogueNode`, `CampaignMission`, `CodexEntry`, `RivalDef`, `ChainTemplate`); the engine reads
them through `storyContent.ts` (`story()`, defaulting to the authored pack; `setStoryContent(partial)` swaps them for tests and mods).

| Module | Role |
|---|---|
| `storyState.ts` | `StoryState` (the save field), `storyDefaults()`, `repCeiling()` (the patron lock). No sim imports. |
| `story.ts` | `meets(req, player)`, `unmet(req, player)` (reasons), `applyEffects(fx, player = P)` -> `EffectReport`, `lockPatron(f)`. |
| `campaign.ts` | The runner: offers, dialogue, accept/complete/abandon, act advance, objective hooks, `storySpawns(sys)`. |
| `storyPlaces.ts` | `resolveSys(SysRef, from, seed)`, `resolveSite(SiteRef, from, giverFaction)`, `gateRegion()` (12 seeded systems). |
| `endings.ts` | `applyEnding(e)`: records the ending and writes the galaxy diff through `war.claimSystems`. |
| `arenaStory.ts` | Arena glue: spawns objective ships and rivals with `Arena.spawn`, reports kills, boarding, waves, escorts. |
| `rivals.ts` | Seeded rival instances, encounters, memory (`noteRivalEvent`), grudge-driven `rivalBehaviour`. |
| `chains.ts` | Chain runtime: offers (authored first, then `expandChains` variants), `requires`, outcome `effects`, persistence. |
| `codex.ts` | Unlock rules (`start`, `scan`, `relic`, `faction`, `visit`, `campaign`), bus hooks, `codexView()`. |

**Semantics.** `Requires`: every present key must hold; `act` means reached or passed; `rank` is `progression.rankOf`. `Effects`
apply once in this order: flags, rep (`adjustRep`), credits (`addCredits`, never below 0), codex, rival, then patron and ending
(campaign only; the validator rejects them elsewhere). Choosing a patron caps the other three patron candidates
(`PATRON_FACTIONS` = concord, hegemony, combine, freehold) at `PATRON_CEILING` (10) while `act <= 2`; `adjustRep` enforces it.

**Mission flow.** A mission is offerable when it is not done, running or failed for good (`noRetry`), its act is reached
(`max(1, act)`), every lower `order` in its act has a done mission, no alternative at the same act and order is done or running,
its `requires` hold, and a `deliver` consignment fits the hold. `startDialogue(id)` opens the brief; when the brief ends the
mission is accepted, its objective is resolved to a seeded place (seed `hash(GALAXY_SEED|missionId)`, origin the player's current
system) and a `deliver` consignment is loaded. `dialogue` missions go straight from brief into debrief. When the objective is
met, `startDialogue(id)` opens the debrief; when it ends the mission completes: reward credits, rep and XP, then `onComplete`.
The act advances when every order of the current act has a done mission. Objective hooks: `missions.arriveAt` calls
`campaignArrive(site)` (deliver, go, blockade: dock in the system); the explore action should call `campaignExpedition(sys)` and
run `expeditionChain(sys)`; the arena reports `targetDown`, `boarded` (disabled prize within 400 gu), `escortDone` (every raider
gone, one convoy ship alive), `convoyLost` (all lost = mission fails) and `waveCleared` (next, larger wave spawns).

**Endings.** `seal`: the gate system goes to the Ashen Court. `open`: the 12 gate systems go to `independent`. `faction`: they go
to the Act II patron (Hegemony if none). Diff `owner` + full control, news item, log line. Idempotent.

**Rivals.** Instance (fit, skill 4..8, home system) from `hash(rival|GALAXY_SEED|id)`; only memory is saved. Encounter on arrival:
living rivals whose `patrols` include the system's current owner, not seen for 3 days, 30% seeded roll per (rival, system, day).
Grudge per event: spared -20, helped -30, fled +10, robbed +30, insulted +15. `aggression = 0.5 + grudge/200`,
`fleeAt = 0.3 - grudge/500` (0.1..0.5), hostile unless grudge <= -40. Lines: first meeting `first`; then `killedAlly` (rival's
faction at <= -30 with you), `robbed` (grudge >= 40), `helped` (grudge <= -30), `spared`, `fled`, else `first`; `beaten` when they
break off. The line index is seeded per meeting. Killed (by anyone) stays dead; a bounty on a dead rival is met at accept.

**Chains.** `expandChains(templates, seed, n = 3)` in `content/generators.ts` gives `tplId~0..n-1`, one seeded pick per pool per
chain (`{pool}` slots in titles, texts, labels and outcome texts). The runtime offers authored chains, then generated ones,
skipping `seen` and in-progress ones and those whose `requires` fail. The outcome roll is seeded from the chain's stored seed,
the step and the choice, so a reload cannot re-roll.

**Codex keys.** `scan`: body kind, planet type id or star class (from `economy.recordSurvey`). `relic`: buyer faction or none (from
`economy.sellCommodity`). `faction`: faction id, on bus `docked`. `visit`: owner faction, `sys:<id>`, `gate` or `frontier`, on bus
`jumpArrived` (both registered by `worldTick.registerWorldHandlers`). `start`: new game, and re-granted on load. `campaign`: `Effects.codex`.

**Save field (v7).** `Player.story` (validated field by field in `migrate.ts cleanStory`; a non-object falls back to defaults):

| Field | Type | Notes |
|---|---|---|
| `flags` | `string[]` | unique, max 1000 |
| `act` | `0..3` | 0 = not begun |
| `patron` | `string \| null` | one of `PATRON_FACTIONS` |
| `ending` | `'seal' \| 'open' \| 'faction' \| null` | |
| `missions` | `Record<id, 'offered'\|'active'\|'done'\|'failed'>` | an `active` entry without `obj` reloads as `offered` |
| `codex` | `string[]` | unlocked entry ids |
| `rivals` | `Record<id, RivalMemory>` | counts clamped, grudge -100..100 |
| `chains` | `Record<id, { step, seed }>` | chains in progress |
| `seen` | `string[]` | finished chain ids |
| `obj` | `Record<id, { sys, site, n, met }>` | engine detail: resolved objective place and counter per active mission |
| `talk` | `{ mission, phase, node } \| null` | open conversation, so a reload resumes it without re-applying earlier choices |

**Validator.** `validatePack` checks the M5 tables' schema (unknown keys in `Requires`/`Effects` are errors) and cross-references:
see the comment on `validateStory` in `content/validate.ts`. The win-ability proof is `tests/story/campaign-walk.test.ts`
(`tests/story/walker.ts`: depth-first over mission picks and dialogue choices with save snapshots, objectives met through the hooks
above, rep/rank/credit gates met by grinding). It fails while `CAMPAIGN` is empty; `STORY_ALLOW_EMPTY=1` skips that one check.

### UI contract (story)

All functions act on the active player `P` and return plain data. Import from `src/sim/game/*`.

- Campaign log: `campaignView()` -> `{ act, patron, ending, missions: CampaignMissionView[] }`;
  `CampaignMissionView = { id, act, order, title, summary, giver: SpeakerView, status: 'available'|'locked'|'active'|'done'|'failed', block, objective: ObjectiveView|null, reward }`.
  `offerable()` lists what can start now; `missionView(id)`, `objectiveView(id)` -> `{ kind, text, sys, sysName, site, siteName, progress, need, met }`.
- Dialogue: `startDialogue(id)` -> `DialogueView | null` (brief if offerable, debrief if active and met, resumes an open one);
  `currentDialogue()` on reload; `choose(index)` -> `DialogueStep = { view: DialogueView|null, effects: EffectReport|null, accepted, completed: CompletionReport|null, error }`.
  `DialogueView = { mission, phase, node, speaker: { id, name, title, faction, portrait, oneLine }, text, choices: { index, label, available, reason }[] }`;
  `speaker.id === 'narrator'` has an empty name and portrait -1. Show unavailable choices greyed with `reason`.
- Abandon / death: `abandon(id)`; on player death call `failActive()`.
- Expeditions: before running a site's events, `nextChain(where, expeditionChain(P.sys) ?? undefined)` gives a chain id (or null: use the
  one-step events); then `campaignExpedition(P.sys)` once per expedition. Chain screen: `startChain(id)` -> `ChainView = { chain, title, step, stepTitle, text, choices }`;
  `chooseChain(id, i)` -> `{ outcome: OutcomeReport, view: ChainView|null, finished }`; `OutcomeReport = { text, credits, cargo, hull, data, rep, days, fuel, effects }`
  (sync `app.world.player.hull = P.hull` after a hull loss).
- Docking: keep calling `missions.arriveAt(site)`; it returns campaign messages too. Emit bus `docked` as today (codex).
- Rivals: hails arrive as `arena.on.toast('Name: "line"')`; `rivalBehaviour(id)` and `rivalMemory(id)` for a hail panel; `spareRival(id)` when the player lets a beaten rival go.
  Arena ships carry `story?: { mission, role, rival }` for HUD markers.
- Codex: `codexView()` -> `{ id, category, title, text, unlocked }[]` (locked entries have title `???` and empty text).
- Bus: `missionUpdated` fires with id `story:<missionId>` and states `offered`, `accepted`, `complete`, `failed`.

## Remaining coupling and follow-ups

- `render/scene.ts` (`World`) is a mirror: it owns the camera, backdrop and meshes and reconciles them each frame with the `Arena` (`sim/game/arena.ts`), which owns ships, asteroids, pickups, AI, control and combat and steps them at a fixed 60 Hz (`core/fixedstep.ts`; main passes frame time, the sim runs whole 1/60 s steps; the camera and meshes interpolate). Remaining: cruise drive, the speed governor and the reaction-mass trickle are kinematic game rules rather than rocket thrust; beams are hit-scan.
- Live flight is Newtonian through `SimWorld` bodies: thrust, mass (hull + ammo + reaction mass), RCS torque, recoil from shots, reaction-mass burn and delta-v on the HUD (bar `ΔV`), flight assist toggle (button ASSIST / key Z; off = pure drift). Reaction mass refills on docking and by a slow scoop trickle (`SCOOP_REGEN`), so a drained ship is never stranded. Energy weapons recycle their ammo mass.
- Shots are pooled projectiles (`sim/projectiles.ts`) with swept collision through the spatial hash, drawn by one `InstancedMesh` per weapon (`render/projectileRenderer.ts`); the arena filters who may hit whom and steers homing missiles on the pool arrays.
- `ui/panels.ts` (about 560 lines) mixes markup and handlers. Transactions moved to `sim/game/economy.ts`; mission accept/abandon to `missions.ts`. Remaining direct mutations: scan/skim/drill, expedition event outcomes (`acts.choose`), bar actions. Follow-up: move to `sim/game/exploration.ts`.
- `P` (the player) is a module-level mutable singleton in `sim/game/state.ts`. Tests rely on it; replace with an injected game state when the worker split is attempted.
- All gameplay randomness (spawns, AI, spread, drops, point defence) comes from seeded RNGs in the arena; only cosmetic dust uses `Math.random()` in the renderer. Determinism is covered by `tests/arena.test.ts` (same hash at 30/60/144 fps) and `tests/sim/determinism.test.ts`.
- i18n: HUD buttons and toasts, title and death screens, menu and site tab names, site kinds, service names, the Game tab and save messages use `t()`. Not yet moved: market/outfitter/shipyard/mission card text, mission generation titles and descriptions (`sim/game/missions.ts`), `repLabel`, expedition event text (content), galaxy and station names templates, canvas labels, error strings in `state.ts`.
- Quality tiers: `profileOf(getQuality())` feeds the arena: projectile pool capacity (applied when a system loads), missile and ship caps, particle budget; pixel ratio applies live. High-tier numbers are provisional.
- Galaxy diff (`Player.diff`) is written by the faction war (`war.ts`) and the campaign endings (`endings.ts` via `war.claimSystems`).
- e2e: `npm run test:e2e` needs a Playwright Chromium install and its system libraries (not available in the agent sandbox: run in CI).
- Coverage: `npm run test:coverage` gates >=80% line coverage over every file in `src/sim` (`@vitest/coverage-v8`, MIT, Vitest's official provider); CI runs it. Last local result 83.9% lines.
- Saves: `save()` writes a timestamped envelope as the synchronous emergency copy; `loadBest` takes the newest valid candidate across slots and that copy (unversioned v1 copies still import, as savedAt 0).

## Exploration and endgame (ISL-60, M6c)

Content: `src/content/data/exploration.ts` (contacts, firsts, probes, void storms, strongholds, collection goals; `validateExploration` is checked in `tests/exploration.test.ts`). Rules: `sim/game/exploration.ts` and `sim/game/endgame.ts`. UI: `ui/frontierPanel.ts` (the Frontier tab of the flight menu).

- **Contacts** (anomaly, derelict, scan site) are seeded per system from the galaxy seed and never saved. A contact is revealed when `scanStrength() >= contact.scan` on arrival (bus `jumpArrived`, and when the tab opens), or by a probe (`launchProbe`: needs a Probe Launcher, 2 jumps, +1 strength, 60 cr). `investigate(id)` rolls from the contact's own seed, so a reload cannot re-roll it; the caller advances `Finding.days` and syncs hull.
- **Scan strength** = fitted scanner rating + `setScanStrengthBonus(fn)`. The crew hook defaults to 0; ISL-27 wires scientists with it.
- **Firsts** (`surveyFirsts(body, value)`, called by the survey action before `P.scanned` is set): first scan of a body, first body in a system, last body in a system. Paid once into `P.data`, sold at any cartographer.
- **Void storms**: the gate region has storms on a seeded 40% of days; `voidStormStep` (arena story tick) drains shields, never hull.
- **Endgame** opens when `P.story.ending` is set. Each week (`weekOf(day)`, 7 days) three Ashen Court strongholds sit in three dead systems (`strongholdsOfWeek(week)`, seeded, no server). With rank met, the arena spawns the boss and guards (`spawnStronghold`, via `arenaStory.spawnStory`); killing the boss clears it for the week and pays credits, relics, combat XP and a trophy (repeat clears of the same stronghold pay 40%).
- **Collection goals** (codex share, hulls flown, systems visited) are counted always and claimed once after the endgame opens. Hulls flown are noted on arrival and docking.
- **Save**: no version bump. State is kept in `P.looted` under the `xp:` prefix (a numeric record the save already round-trips); a save without those keys loads with nothing discovered. The ISL-27 integration may move it to a real field in the v9 step.

## Sensors and scanning (ISL-62, addendum C1)

One contact system. Rules in `src/sim/game/sensors.ts`, data in `src/content/data/sensors.ts` (validated by `validateSensors`, run in
`tests/content/sensors.test.ts`), objects gathered in `src/sim/game/sensorObjects.ts`, HUD in `src/ui/contactsHud.ts`. No save version
change: finds are numbers in `P.looted` (`sn:found:<object id>`, plus the ISL-60 `xp:seen:<contact>` for contacts).

- **Signature** (`SpaceObject.sig`): heat, radar cross-section, emission, metal, radiation, transponder. Templates in `SIGS`.
  `hard` (1..3, the ISL-60 scan level) scales every signature down and raises the clarity needed to resolve.
- **Sensor profile** (`sensorProfile(mods, scan)`): per channel (`ir`, `emission`, `radar`, `mag`, `gamma`) a passive range and a ping
  multiplier from the fitted modules (`SENSOR_MODULES`: survey scanner, telescope, SAR, gamma-ray spectrometer, SIGINT, magnetometer).
  `scan` is `scanStrength()`, so the crew hook `setScanStrengthBonus` feeds the ping.
- **Passive** (4 Hz, `Arena.senseNow`): transponder objects and mission sites always; hot or emitting objects inside passive range as
  unidentified contacts; cold objects not at all (until seen within `NARROW.visual`, or pinged).
- **Ping** (`Arena.ping`, HUD button / `P`): energy, cooldown, a sweep ring (`render/sweepRing.ts`), the `scannerPing` sound, and a rise in
  the player's own signature (`SensorSuite.sigBoost()` on IR and radar, `emission()` on the new `EM` channel of `ai/sensors.detect`),
  which the AI sweep (`Arena.sensorSweep`) uses, so AI ships notice a pinging player.
- **Narrowing**: each sighting has `ratio = range / distance`. At the object's `easyRatio` it resolves outright; below that the track keeps
  a bearing, a distance band (`err`) and a signal %. The band shrinks by closing in (a held contact is sharpened out to `NARROW.hold` of the
  ping reach) and by sensing again from a second position (triangulation). The truth always stays inside the band.
- **Objects**: system stations, asteroid fields (resources), galaxy derelicts; ISL-60 contacts at seeded positions (`contactPos`); ships;
  combat wrecks (`Arena.wrecks`, added in `kill`); mission sites. Ids are stable (`b:`, `s:`, `x:`, `w:`, `m:`).
- **Mission sites**: `registerMissionSites(provider)` in `sensorObjects.ts`. Built in: contract surveys and delivery destinations, active
  campaign objectives that point at a site. ISL-61 registers its guaranteed sites (for example the courier wreck) through the same hook;
  they show as mission markers from accept, with no scan.
- **UI**: fixed-size markers (min 22 px) and edge indicators in flight, contact dots and the ring on the radar, the contact list (sorted by
  distance, six filters: stations, ships, derelicts, anomalies, resources, mission), the system map's Contacts section, and the Frontier tab
  as the found-contact log. Tapping a ship targets it; tapping anything else sets the destination, and a second tap or Go flies there.
- **Investigating** an ISL-60 contact needs the ship within `CONTACT_REACH` (500 gu); the context button shows INVESTIGATE there.
