# Security status (ISL-70)

Every system has one security number on a 1.0 to -1.0 scale, shown with one decimal. It drives how often the player is
attacked and how hard.

- Source of truth: `securityOf(sysId)` in `src/sim/game/security.ts`. Encounter, law, AI, asset-job and UI code read it; nothing
  else should read `sys.danger` for gameplay. A new system generator only has to feed this one value (set `faction`, `danger`,
  `capital`, or replace the body of `securityOf`).
- Derived from the generator output (owner, capital, `danger`), so it is deterministic from the galaxy seed and is never saved.
- All tuning lives in `src/content/data/security.ts`; this page lists the defaults.

## Bands

| Band | Security | Colour | Meaning |
|---|---|---|---|
| High-sec | 0.5 to 1.0 | green | Core and capital space. No ambushes, no pre-placed pirates. |
| Low-sec | 0.1 to 0.4 | amber | Borders and independent space. Occasional ambushes, a pirate or two on arrival. |
| Null-sec | 0.0 to -1.0 | red | Unclaimed and pirate space. Frequent ambushes, pirate groups waiting. |

Derivation: lawful owners use `1 - danger * 1.7` (capitals at least 0.9); unclaimed space is always null-sec (-0.1 and
below); pirate-held systems are -0.7 to -0.8. Pirate faction systems stay pirate territory (their fixed 5-8 pirates remain,
now kept out of weapons range of the arrival point).

## Encounter curve (defaults)

| Security | Ambush chance per roll | Mean pirates pre-placed on arrival |
|---|---|---|
| 1.0 to 0.5 | 0 | 0 |
| 0.4 | 8% | 0.15 |
| 0.1 | 25% | 0.8 |
| 0.0 | 30% | 1.4 |
| -1.0 | 60% | 3.0 |

Linear between anchors. An ambush roll happens every 35-80 s of flight (not within 3,000 u of a lawful station, not while a
hostile is within 4,000 u). Measured by `tests/world/encounters.sim.test.ts` over 50 seeded 10-minute flights per band:
high-sec 0.00 ambushes per 10 min; low-sec about 0.5-1; null-sec about 3.5.

**Arrival grace:** no ambush roll in the first 60 s after a jump, and no pre-placed pirate within 5,200 u of the arrival point.

## Fair difficulty

Pirate strength follows the player's combat strength (`combatStrength` in `src/sim/game/ai.ts`: fitted weapons and defences,
not only ship value), capped by the band:

| Tuning | Value |
|---|---|
| Module tier cap by band (high, low, null) | 1, 2, 3 |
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

- Galaxy map and system panel show the number, coloured by band (the old "Threat" bar is gone).
- The route planner warns when a plotted route enters low-sec or null-sec.
- Arrival toast: "Low-security space: 0.3".

## Starter-tier gun effectiveness (ISL-70 decision, ISL-75)

The mark-1 bridged guns (`coil20` for `pulse1`, `ac25` for `auto1`) put ~0.02 MJ into a hull holding ~30 MJ of structure, so a
stock starter could not hurt even a thin pirate. `STARTER_EFFECT` in `src/sim/game/arenaCombat.ts` scales the energy of those two
weapon ids' rounds (x60) for every ship that mounts them, player or AI. Mark-2/3 and record weapons are unchanged, so mid- and
late-game time-to-kill does not move.

Measured (seeded, `tests/world/duel.sim.test.ts`, pilot with touch aim assist; the null-sec grading is unchanged from the first
PR revision, a starter meets a single pirate in every band): starter vs one low-sec pirate, 24 seeds, 120 s: 17 wins / 7 losses /
0 timeouts (was 0 wins in 24). Null-sec graded ambush, flee: 12/12 escaped. Null-sec group of three vs a starter that stays to
fight: 0 wins / 12 losses.

Time to kill (seconds, includes closing from 2600 gu): starter kills a tier-1 pirate in a median 7.4 s (n=17, min 5.0); a tier-1
pirate kills the starter in a median 7.5 s (n=7, min 5.1). Mid-tier vs mid-tier (AI-flown, low-sec, same hull, 12 seeds):
bulwark 7/12 decided, median 10.6 s, min 4.4 s; warden 6/12 decided, median 10.3 s, min 3.4 s. Those times are identical with
the starter multiplier switched off (asserted in the test): the multiplier only applies to the bridged mark-1 modules.

Caveat: size-1 hulls that autofit mark-1 bridged guns (halberd, stiletto) do get the multiplier too; in a 12-seed AI duel the
halberd's median decided time dropped from 243 s to 10 s. Bulwark and warden fits are unaffected.
