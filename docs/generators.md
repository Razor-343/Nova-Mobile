# Generators (ISL-144, Addendum E5)

Everything that is randomised across the million-star galaxy follows one rule: **a generator is a pure function of (galaxy seed, hierarchy path, game day, the world inputs it names)**. Nothing is stored except what the player changed, so a save needs only the seed plus small deltas, and every device sees the same world.

## Framework: `src/content/gen/`

| file | gives you |
|---|---|
| `rng.ts` | `genStream(seed, ...parts)` a seeded stream per key (inserting or removing another generator's draws never shifts yours); `pathKey` for the galaxy → sector → system → body → site path; `idOf`, `hashParts` |
| `tables.ts` | `pickWeighted`, `sampleDistinct` (weighted draws, with and without replacement) |
| `grammar.ts` | `expand(rng, template, grammar, vars)`: `{slot}` templating with `.cap`, `.a`, `.lc`, nested rules, depth cap; unknown slots throw so typos are caught by the validator; `slotsOf` |
| `cache.ts` | `GenCache`, a bounded LRU. Generators are pure, so eviction only costs a recompute |
| `registry.ts` | `defineGenerator({ id, version, make, extraKey, validate })` wraps a generator with a cache and registers it; `registeredGenerators()` lists them for docs and sample tests |
| `missions.ts` | the mission generator and its validator (below) |

The content layer is pure (no sim, no UI, no player state). A generator that needs the world takes a narrow view of it (`GenWorld` in `missions.ts`) that the sim builds, and asks for the details of a system only when it chooses that system, so cost scales with what the player looks at, never with galaxy size.

Existing generators (`makeName`/`uniqueSystemName`, `generateRealSystem`, `minorGroups`, hull variants) are untouched: their output is unchanged and the digests in `tests/world/galaxy-scale-large.test.ts` still pass. New generators (stations and settlements, derelicts, markets, space weather, codex text) should use `defineGenerator` and the shared stream, table and grammar helpers.

## Mission generator

`generateBoard(world, epoch)` returns the contracts one station posts for one board period (3 days, `BOARD_DAYS`). The seed is `(galaxy seed, site id, period)`, so the same request at two stations reads and plays differently and a station's board changes every three days. The sim glue is `src/sim/game/missionGen.ts`; the board is `offers()` in `src/sim/game/missions.ts` (the original six contract types still post as before).

A contract is built from:

- **Patron:** the site's faction plus a seeded NPC whose role fits the site (dockmaster, fixer, foreman, ...). Arc steps keep one contact.
- **Goal:** one of **44 archetypes** (`src/content/data/missionGen.ts`): haul (courier, bulk, rush, perishables, spares, two-hop chains, deliver-and-return), people (medevac, evacuation, pilgrims, VIP, refugees, rescue), industry (mine-to-order, ice, buy-and-bring, prospect, relic), exploration (survey, dark-system map, paired survey, signal, black box, beacon, census tour, lost colony lead), combat (bounty, patrol, assassination, warlord, defence, hunt the hunter, stolen cargo, blockade run), covert (smuggle, sabotage, infiltrate, intel courier, relays, convoy, envoy, salvage). Each is 1–4 steps of six kinds: `dock`, `carry`, `bring`, `pax`, `scan`, `kill`.
- **Location:** resolved from the real world: ports and outposts are real `Site`s of systems within four jumps, scan targets real planets and moons, kill targets real hulls sized by the site's tech. No step lands on the same place as the one before.
- **Complications (15, 0–3 per contract):** ambush, flare, betrayal, rival, tight deadline, hostile law, damaged gear, decoy, ion storm, cheap client, gunboats, crowd, quiet, mystery, fee. Each is a pay and time multiplier, a rank bump and a number of extra hostile ships the arena spawns at the step's system.
- **Twist (12):** revealed on completion; adjusts pay or reputation and adds a line to the payout message. Never blocks completion.
- **Reward:** see below.

### Reward curve

`reward = clamp(base × (1 + 0.45 × √jumps) × size × (1 + 0.06 × (tech − 1)) × Π complication pay + min(4% of target hull price, 6000), 300, 40000)`.

`jumps` is the estimated lane jumps over the whole route. The curve reads only jumps, cargo or passenger count, the site's tech level and the target hull's price. It never reads body radius, orbital distance or light-years, so the ISL-139 bug (`radius × 1.2` paying billions) cannot recur. `REWARD.cap` is `REWARD_CEILING` (40,000 cr), the single per-contract ceiling. Perks (`deliveryPay`, `bounty`, ...) and the twist multiply the result at payout, and the clamp `min(computed, REWARD_CEILING)` is applied after them (and after arc step/finale multipliers), so the credits actually awarded never exceed it. E-A1 owns global economy caps and can lower it. Sampled over 10,000 stations the median is a few thousand credits.

### Objective checker

`stepSatisfied(step, event)` in `missions.ts` is the one definition of "done" for a step: dock at the site (`dock`, `carry`, `pax`), dock with the cargo in the hold (`bring`, which removes it), scan the body (`scan`), destroy the step's target (`kill`). The sim feeds it dock events from `arriveAt`, scans from the body panel (`genScan`, also offered as "Log scan for contract" on an already-surveyed body) and kills from the arena. `tests/world/missionGen.test.ts` completes every archetype through the real sim functions.

### Arcs

One in about seven port-ending contracts opens an arc of 3–10 steps (`ARC_THEMES`: Lost Convoy, Antecedent Signal, Dead Archive, Rival House, Plague Ship, Border Incident, Prospector Rush, Signals from the Core). Finishing a step stores one small record in `P.arcs` (`{ id, th, n, of, sys, site, f, d }`, about 100 bytes, at most 12, lapsing after 60 days); the next step is generated from the arc id and step number and waits at the station where the last step ended. The last step pays ×1.6. The mystery themes are the first threads of the E5 mystery layer and use the same `ArcState`.

### Mission board UI

The board lists each contract with its patron, complications, a step list (done / current / pending) and the current step's place and deadline. The current step's site or body is marked through the ISL-62 mission-site provider (`sensorObjects.ts`).

## Save format

`SAVE_VERSION` is 12. v11 → v12 adds `arcs: []`; generated missions are stored as `type: 'gen'` with a `gen` record (steps, current step, complications, twist). The loader validates every field the sim dereferences and drops a contract whose record is broken; text fields are stripped of markup. Campaign missions are untouched.

## Tests and validation

- `tests/content/missionGen.test.ts`: framework behaviour and `validateMissionData` (counts, text slots, refs, arc themes).
- `tests/world/missionGen.test.ts`: boards at 10,000 stations in 64 sectors of the 1,000,000-star galaxy (prints distinct archetype, complication, location-type and text counts; asserts no duplicate contract on a board, no duplicate board, reward within the cap), determinism, all 44 archetypes completed through the sim, a full arc, save round trip and v11 migration.
- Research: `docs/research/mission-gen.md` names every archetype, complication, twist and arc theme with its analogue (regenerate with `npx vite-node scripts/gen-mission-research.ts > docs/research/mission-gen.md`).
