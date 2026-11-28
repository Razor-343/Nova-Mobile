# Scaling: real figures to game units

Constants live in `src/content/scale.ts` (`DIST_SCALE`, `SPEED_SCALE`, `MASS_SCALE`, derived `TIME_COMPRESSION`). The physics engine must import them, never inline numbers. Values are provisional until the combat sim (addendum A2) is tuned.

| Constant | Value | Meaning | Rationale |
|---|---|---|---|
| `DIST_SCALE` | 0.05 | game units per real metre (1 unit = 20 m) | Prototype guns have 500-3,000 unit ranges; a 40 km railgun shot becomes 2,000 units, which fits the existing arena. |
| `SPEED_SCALE` | 0.75 | game units/s per real m/s | A 2.5 km/s railgun slug becomes about 1,900 u/s, the prototype railgun speed. A 1,030 m/s PDC round becomes about 770 u/s, in line with prototype bolts (850-1,000). |
| `MASS_SCALE` | 0.001 | game mass units per real kg (1 unit = 1 tonne) | Hull tables already use tonnes: Skiff 30, Gnat 22. |
| `TIME_COMPRESSION` | 15 (= SPEED_SCALE / DIST_SCALE) | game plays real motion 15x faster | Distances shrink 20x but speeds only 1.33x, so flight times shrink 15x. A 40 km shot at 2.5 km/s (16 s real) takes about 1 s of game time. |

Rules:
- Records store real figures (metres, m/s, kg, rounds per minute, millimetres). Only the sim converts, using `metresToUnits`, `mpsToUnits`, `kgToMass`.
- Rates (rpm) are converted with `TIME_COMPRESSION` only if a weapon is meant to keep its real shots per flight time; the sim owner decides and records it here.
- Hull dimensions are not to scale: ships are drawn far larger than their real-world analogues for readability.

## Size classes (ISL-22)

Hulls carry `sizeClass` 1-6, fixed by hull points (`SIZE_CLASS_HULL` in `src/content/schema.ts`; the validator rejects a mismatch). It is a hull-strength band, independent of the 1-3 `size` mount tier that gates which modules fit.

| Class | Name | Hull points | Real-world band used for `ref` analogues |
|---|---|---|---|
| 1 | Fighter | under 300 | Combat aircraft and light utility craft (10-20 t) |
| 2 | Corvette | 300-899 | Missile boats, corvettes, small coasters (500-2,000 t) |
| 3 | Frigate | 900-1,999 | Frigates, destroyers, small bulk carriers (3,000-8,000 t) |
| 4 | Cruiser | 2,000-3,499 | Cruisers, large container ships (10,000-25,000 t) |
| 5 | Battleship | 3,500-5,999 | Battleships, fleet carriers (40,000-70,000 t) |
| 6 | Capital | 6,000 and up | Supercarriers, supertankers, ULCV (90,000-400,000 t); game-only above that |

Game mass is in tonnes, not scaled to the real displacement: ships are deliberately much lighter than their real analogues so that the 1-3 tier thrust and delta-v curves stay playable. The analogue fixes the role and the order of magnitude of crew, armament and speed, not the numbers.

Hull points are a gameplay figure (armour and structure), not a measurement. They rise roughly 1.8x per class; cost rises about 3x per class, and acceleration and turn rate fall about 0.7x per class, the same curve as the 36 prototype hulls.

## Generated variants (ISL-22)

`src/content/generators.ts` derives records from the authored ones, deterministically from the galaxy seed, and never changes a base record.

- **Hull variants** (`hullVariant`, `yardVariants`): four grammar rules (armoured, tuned, hauler, gunboat), each a slot swap plus stat multipliers (for example armoured: +25% hull, x0.92 acceleration, one utility slot becomes a defence slot), jittered by up to 4% per seed. A variant inherits its base's `ref`, so it shares the research entry.
- **Manufacturer tiers** (`qualityVariant`): surplus x0.88 stats at 0.6 price with a 40% fault chance; standard x1; prime x1.12 stats at 1.5 price; masterwork x1.25 at 2.6 price. Faults (derated, power-hungry, heavy-cast, flaky) are rolled only on surplus and standard parts. Tier multipliers are gameplay balance, not measurements.
- **Minor groups** (`minorGroups`): 2-4 per system, kinds clan, union, cult and cartel, with ids `m<system>-<n>-<kind>`.
