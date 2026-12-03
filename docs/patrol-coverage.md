# Patrol coverage (ISL-70, reworked ISL-197)

Every system has a patrol coverage: how much of its space a faction actually patrols, shown as a whole percentage from 0% to 100%
(internally 0..1). It drives how often the player is attacked and how hard.

- Source of truth: `coverageOf(sysId)` in `src/sim/game/patrol.ts`. Encounter, law, AI, asset-job and UI code read it; nothing
  else should read `sys.danger` for gameplay.
- All tuning lives in `src/content/data/patrol.ts`; this page lists the defaults.

## Where it comes from

Coverage = **base** (from the galaxy seed, never saved) + **drift** (world state, saved in `P.diff.patrol`, points per system).

**Base** (`baseCoveragePoints`): lawful owners start at `100 - danger x 135`, plus 2 points per fixed-rule station beyond the first
(trade hub, research station, naval base; `fixedStationCount` in `infrastructure.ts`), plus 8 for a naval base in the system, or 4 / 2 for
a same-faction naval base one / two jumps away. Naval bases are the real ones: `hasNavalBase` (every lawful capital, and border systems
with tech >= 3 on a seeded roll) is what both site generators use to place the station, so coverage and the stations a player sees agree.
Capitals are at least 92%. The generator's `danger` already carries the distance to the owner's core worlds and the faction front. Unclaimed space is at most 20%, and
pirate-held space is about 3-14%.

**Drift** (`nudgeCoverage`, `onShipLost`, `patrolDay`), always within +-15 points of the base:

| Event | Effect |
|---|---|
| Lawful ship destroyed in the system (patrol lost) | -2 |
| Pirate ambush dropped on the player | -2 |
| Pirate destroyed | +1 |
| Bounty mission completed (at its target system) | +3 |
| Daily, contested system | drifts toward `+8` (owner holds it fully) or `-8` (owner lost it) by 8% of the gap a day |
| Daily, any other system with drift | relaxes toward the base by 8% of the gap a day |

Drift is world state in the galaxy diff (optional field, no save-version bump; an older save loads with no drift). The UI only reads it.

## Bands

| Band | Coverage | Colour | Meaning |
|---|---|---|---|
| Patrolled | 60% to 100% | green | Core and capital space. No ambushes, no pre-placed pirates. |
| Frontier | 25% to 59% | amber | Borders and independent space. Occasional ambushes, a pirate or two on arrival. |
| Lawless | 0% to 24% | red | Unclaimed and pirate space. Frequent ambushes, pirate groups waiting. |

Pirate faction systems stay pirate territory (their fixed 5-8 pirates remain, kept out of weapons range of the arrival point).

## Encounter curve (defaults)

| Coverage | Ambush chance per roll | Mean pirates pre-placed on arrival |
|---|---|---|
| 100% to 60% | 0 | 0 |
| 51% | 8% | 0.15 |
| 25% | 25% | 0.8 |
| 23% | 30% | 1.4 |
| 0% | 60% | 3.0 |

Linear between anchors. These anchors are the old tuning carried over to the new scale (the three bands keep their ISL-70/81
ambush rates, group sizes and tier caps). An ambush roll happens every 35-80 s of flight (not within 3,000 u of a lawful station,
not while a hostile is within 4,000 u).

**Arrival grace:** no ambush roll in the first 60 s after a jump, and no pre-placed pirate within 5,200 u of the arrival point.

## Fair difficulty

Pirate strength follows the player's combat strength (`combatStrength` in `src/sim/game/ai.ts`: fitted weapons and defences,
not only ship value), capped by the band:

| Tuning | Value |
|---|---|
| Module tier cap by band (Patrolled, Frontier, Lawless) | 1, 2, 3 |
| Hull size cap by band | 1, 2, 3 |
| Ambush group cap by band | 1, 2, 3 |
| Strength per extra module tier / per extra pirate | 9 / 12 points |
| Strength for size-2 and size-3 hulls | 14 / 40 points |
| Hull cost ceiling | max(40,000, strength x 3,200) |
| Pirate structure by tier | x0.5, x0.8, x1 |
| Pirate plating by tier | x0.3 (steel, no slope), x0.7, x1 |

A tier-1 pirate (what a starter ship meets) flies a guns-only fit with no missiles, torpedoes or drones. Scripted and story
pirates keep their own hulls and fits.

## Player information

- The galaxy map and system panel show "Patrol coverage" as a percentage in its band colour, with a Patrolled / Frontier / Lawless key.
- The route planner warns when a plotted route leaves Patrolled space.
- Arrival toast: "Frontier space: 30% patrol coverage".

## Starter-tier gun effectiveness (ISL-70 decision, ISL-75)

The mark-1 bridged guns (`coil20` for `pulse1`, `ac25` for `auto1`) put ~0.02 MJ into a hull holding ~30 MJ of structure, so a
stock starter could not hurt even a thin pirate. `STARTER_EFFECT` in `src/sim/game/arenaCombat.ts` scales the energy of those two
weapon ids' rounds (x60) for every ship that mounts them, player or AI. Mark-2/3 and record weapons are unchanged, so mid- and
late-game time-to-kill does not move.

Measured (seeded, `tests/world/duel.sim.test.ts`, pilot with touch aim assist; the Lawless grading is unchanged from the first
PR revision, a starter meets a single pirate in every band): starter vs one Frontier pirate, 24 seeds, 120 s: 17 wins / 7 losses /
0 timeouts (was 0 wins in 24). Lawless graded ambush, flee: 12/12 escaped. Lawless group of three vs a starter that stays to
fight: 0 wins / 12 losses.

Time to kill (seconds, includes closing from 2600 gu): starter kills a tier-1 pirate in a median 7.4 s (n=17, min 5.0); a tier-1
pirate kills the starter in a median 7.5 s (n=7, min 5.1). Mid-tier vs mid-tier (AI-flown, Frontier, same hull, 12 seeds):
bulwark 7/12 decided, median 10.6 s, min 4.4 s; warden 6/12 decided, median 10.3 s, min 3.4 s. Those times are identical with
the starter multiplier switched off (asserted in the test): the multiplier only applies to the bridged mark-1 modules.

Caveat: size-1 hulls that autofit mark-1 bridged guns (halberd, stiletto) do get the multiplier too; in a 12-seed AI duel the
halberd's median decided time dropped from 243 s to 10 s. Bulwark and warden fits are unaffected.
