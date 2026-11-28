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
