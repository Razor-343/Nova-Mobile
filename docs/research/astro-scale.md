# Distance scale, units and drawing larger than true scale (ISL-63, Addendum C2)

## One scale everywhere

- 1 game unit (gu) = 20 m, set by `DIST_SCALE` = 0.05 gu per metre in `src/content/scale.ts` (see `scaling.md`). So **`KM_PER_GU` = 0.02** (`src/sim/game/scale.ts`): 1 km = 50 gu, 1 AU ≈ 7.48 × 10⁹ gu and 1 light-minute ≈ 9.0 × 10⁸ gu. The scale is the same in every system and for combat, so a railgun's 40 km range and a planet's 6,371 km radius share one ruler.
- Positions far from the star reach about 10¹⁵ gu at a gravitational edge. JavaScript doubles hold that to better than 1 gu (2⁵³ ≈ 9 × 10¹⁵). Rendering must stay camera-relative (floating origin) because the GPU uses 32-bit floats. That's switchover work.

## Constants (`PHYS` in `src/content/data/astro.ts`)

These are definitions, not tunable:
- AU = 149,597,870.7 km (IAU 2012 Resolution B2)
- light-year = 9.4607304725808 × 10¹² km (Julian year × c)
- c = 299,792.458 km/s (SI definition)
- R☉ = 695,700 km and GM☉ = 1.32712440018 × 10¹¹ km³ s⁻² (IAU 2015 Resolution B3)
- R⊕ = 6,371 km mean radius
- M⊕/M☉ = 3.003489 × 10⁻⁶
- day = 86,400 s and Julian year = 31,557,600 s

## Readouts

`distanceReadout()` and `formatDistance()` show the main figure in the most readable unit: km below 1 million km, "M km" up to 10⁹ km, then AU, then ly beyond 0.1 ly. They add AU once it is at least 0.001 AU, and light-time (light-seconds, light-minutes, light-hours or ly). For example, 1 AU reads "150M km · 1 AU · 8.32 light-min". Speeds read in km/s, or as a multiple of c in cruise (`formatSpeed()`).

## Drawn larger than true scale

At true proportions a planet is invisible from most of its own system. Earth seen from 1 AU spans 0.0049°, about 0.03 px across a 60° phone view. Every space game and every NASA system diagram draws bodies larger than life.

- `minBodyPx` = 6. Bodies, stations and belts are drawn at least 6 px across. `drawScale()` returns the factor by which a body is enlarged, and whenever that factor is above 1 the HUD shows "not to scale". 6 px is about 1 mm on a 400 ppi phone, the smallest reliable visual target. Apple's Human Interface Guidelines put the minimum *tap* target at 44 pt, which is why taps go to contact icons (ISL-62), not to the body sprite.
