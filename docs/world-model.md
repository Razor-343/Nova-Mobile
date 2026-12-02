# World model: one correlation chain for the whole galaxy (ISL-152, Addendum E4)

Every location's properties come from one chain, so the science, the physics, the logic, the place, the weather, the factions
and the tech always agree. Generators (E5, ISL-144) and the galaxy formation (E2, ISL-145) must read from this chain and not
from separate random numbers.

```
galactic position → stellar population (age, metallicity) → star and system architecture → resources and habitability
  → settlement history → factions and tech level → economy and prices → security, missions and hazards
                        ↘ space weather (flares, CMEs, belts, ion storms, cosmic rays) feeds sensors, shields, drives, crew, mining
```

Sources: `docs/research/world-metallicity.md` (links 1–3), `docs/research/world-space-weather.md` (space weather), and
`docs/research/world-tech-economy.md` (links 4–7). Physics that is already in the repo is cited in `docs/research/astro-*.md`.
"Checked" means a source number was confirmed in this session; "unchecked" means it must be verified before a tuning change
depends on it; "FICTION" means a game default.

## Status: what exists and what is missing

Summary of the current code, by link. The detail is in each link's section below.

| # | Link | Code today | Missing |
|---|---|---|---|
| 0 | Galactic position | Sector grid (`galaxyScale.ts`), capital distance (`galaxy.ts:168-169`) | Arm/disc membership, radius from core as a world input |
| 1 | Stellar population (age, metallicity) | Age drawn uniformly over the disc (`systemGen.ts` `drawStar`, real layout only) | Metallicity everywhere; population dependence on position; legacy layout has no age |
| 2 | Star and system architecture | Mass–luminosity, HZ, frost line, planet type from Teq (`astro.ts`, `systemGen.ts:158, 280-283`) | Planet occurrence has no metallicity term |
| 3 | Resources and habitability | `oreMix`/`fieldMix` (`galaxy.ts:429, 437`); main world in HZ (`realSites.ts:47`) | Habitability score; resources not tied to metallicity |
| 4 | Settlement history | None | Whole link |
| 5 | Factions and tech level | Nearest-capital rule and tech formula (`galaxy.ts:167-177`) | Settlement age and trade connectivity as inputs |
| 6 | Economy and prices | `undisturbedPrice` (`galaxy.ts:493`), `DEPTH`, `EVENTS`, `WAR`, `sectorMood` | Ore mix and tech do not feed prices; no link from links 3 or 4 |
| 7 | Security, missions, hazards | `securityOf` (`security.ts:14`), danger (`galaxy.ts:172-184`), void storm (`exploration.ts:222`) | Missions do not read hazards; no space weather except the void storm |
| SW | Space weather | Void storm only, gate region, shield drain (`exploration.ts:222-228`, `endgame.ts:129`) | Flares, CMEs, radiation belts, ion storms, cosmic-ray density, dose, sensor noise |

Two layout facts affect every link: the legacy layout (`src/sim/game/layout.ts`, default for saves without a `layout` field)
uses the flat `STARS` weights (`galaxy.ts:48-56`), while the real layout draws its own primary star from `isl63-star:<seed>`
(`systemGen.ts`). `starOf` (`starView.ts`) switches what is displayed, but the legacy jump limit still reads `sys.star.radius` (`arena.ts:439`,
`jumpLimitFor` in `navigation.ts:20`).
Any E4 work must pick one source of truth per layout or retire the legacy path.

## Link 0: Galactic position

- **Inputs:** galaxy seed, system coordinates `(x, z)` in galaxy units, sector index.
- **Outputs:** Galactocentric radius `R` (kpc), height `z` (kpc), disc component (thin, thick, bulge, halo), arm flag, sector.
- **Formula:** `R = sqrt((x − x_core)² + (z − z_core)²) · kpc_per_unit` (the scale is in `docs/galaxy-scale.md`). Disc and arm
  membership from the density-wave model in `docs/research/galaxy-shape.md`.
- **Source:** the shape and scale are in `docs/research/galaxy-shape.md` and `docs/research/astro-galaxy.md`.
- **Code today:** sector grid and mood (`galaxyScale.ts`); capital distance in the faction rule (`galaxy.ts:168-169`).
- **Missing:** `R` and `z` as named inputs, disc and arm membership.

## Link 1: Stellar population (age, metallicity)

- **Inputs:** `R`, `z`, disc component.
- **Outputs:** age (Gyr), `[Fe/H]`.
- **Age:** uniform over the disc age, `0–10 Gyr` (`ASTRO.discAgeGyr`, Kroupa 2001 IMF in `astro-stars.md`). Thin/thick disc
  ages are FICTION.
- **Metallicity:** `[Fe/H](R, z) = −0.06 · (R − 8.2) + thick_offset + N(0, 0.15)`, clamped to −2.0 … +0.5. Source: Hayden et al.
  2014 (arXiv:1311.4569, **checked** −0.073 ± 0.003 dex/kpc; the game uses the addendum's −0.06). Thick-disc offset −0.4 is
  **unchecked**. See `world-metallicity.md`.
- **Code today:** age is drawn in the real layout only (`systemGen.ts` `drawStar`). The legacy layout draws the star class from
  the `STARS` weights and has no age. No metallicity anywhere.
- **Missing:** metallicity, positional dependence of the population, age for the legacy layout.

## Link 2: Star and system architecture

- **Inputs:** birth mass (IMF), age, `[Fe/H]`.
- **Outputs:** star class, luminosity, radius, `T_eff`, lifetime, habitable zone, frost line, planet count and types.
- **IMF:** Kroupa (2001) broken power law, `α = 1.3` below 0.5 M☉ and `2.3` above (`astro-stars.md`).
- **Luminosity:** `L/L☉ = k(M/M☉)^a` piecewise (`astro-stars.md`, Duric 2004; Salaris & Cassisi 2005).
- **Lifetime:** `t = 10 Gyr · (M/M☉)/(L/L☉)` (`astro-stars.md`). Stars past their lifetime are giants or remnants (the real
  layout decides this in `systemGen.ts`; the legacy layout does not use age).
- **Habitable zone:** Kopparapu et al. (2013), *ApJ* 765, 131. The repo cites it in `astro-orbits.md`, and the flux limits are in
  `astro.ts` `ASTRO`. The 2013 values were not re-checked in this session. Frost line and equilibrium temperature are in `astro.ts`.
- **Planet occurrence (new):** `f_giant([Fe/H]) = clamp(0.03 · 10^(2[Fe/H]), 0, 0.60)`, Fischer & Valenti (2005), *ApJ* 622,
  1102, **checked** (3% at [Fe/H] ≲ 0 rising to 25% at [Fe/H] > +0.4). `f_small = 0.30` is FICTION. Small-planet occurrence is
  insensitive to metallicity (arXiv:2003.08431, **checked** title and identifier only).
- **Binaries:** multiplicity by mass is in `astro-binaries.md` (Duchêne & Kraus 2013; Raghavan 2010).
- **Code today:** `astro.ts` relations; `systemGen.ts:158` (frost line, HZ from host luminosity); `systemGen.ts:280-283` (rocky
  type from Teq and HZ position, plus `atmosphereMinMassE`); giant planets by type; binaries via `binaryFraction`.
- **Missing:** `[Fe/H]` in planet occurrence. The planet count is not metallicity-dependent today.

## Link 3: Resources and habitability

- **Inputs:** planet type, orbit (HZ position), belts, `[Fe/H]`.
- **Outputs:** ore mix per body (`ferrous`, `rareearth`, `ice`, `helium`), belt patches, living-world flag, habitability score.
- **Formulas:** ore mix by type from `oreMix` (`galaxy.ts:429`) and field mix from `fieldMix` (`galaxy.ts:437`). Habitability:
  a body is a living world if it is rocky, inside the HZ and above the atmosphere mass threshold (`systemGen.ts:280-283`).
- **Proposed (new, FICTION):** habitability score in `[0, 1]` = `HZ_fit · atmosphere_fit · (1 − |Teq − 288 K| / 100 K)` clamped to
  `[0, 1]`. Ore abundance scales with `[Fe/H]` as `ferrous *= 10^(0.5·[Fe/H])` (FICTION; stellar metal content tracks iron, cited
  as the principle in Fischer & Valenti 2005).
- **Code today:** ore and field mixes (`galaxy.ts:429, 437`); main world selection in `realSites.ts:47`, which takes a living
  world in the HZ, else any living world, else the first landable world.
- **Missing:** habitability score as a number (today it is a yes/no pick); metallicity dependence of resources.

## Link 4: Settlement history

- **Inputs:** habitability, age of the system, distance to the nearest capital.
- **Outputs:** settlement age (game years) and a ruins density.
- **Formula (FICTION):** a settled system's age is drawn from the galactic-disc age minus a delay that grows with distance to the
  core, `age_settle = clamp(age_disc − 0.3 · R_from_core, 0.5, 3.0)` Gyr game time. Ruins density scales with age.
- **Code today:** none. Ruins sites exist in `realSites.ts` (the `ruins` services) but are not driven by any age.
- **Missing:** the whole link.

## Link 5: Factions and tech level

- **Inputs:** distance to the nearest capital (`d`), reach of the faction, trade connectivity (proposed), settlement age (proposed).
- **Outputs:** faction, tech 0–5, danger.
- **Code today (`galaxy.ts:167-184`):**
  - capitals: tech 5, danger 0.05 (lawful) or 0.9 (pirate);
  - inside reach (`d_norm = d/reach < 1`): `tech = max(1, round(5 − 3.2·d_norm + U(−0.5, 0.5)))`, lawful danger `0.08 + 0.3·d_norm`,
    pirate danger 0.85;
  - outside reach: tech 0 for unclaimed, `r.int(1, 3)` otherwise; unclaimed danger `U(0.4, 0.8)`, redwake 0.8, other `U(0.25, 0.55)`;
  - an enemy neighbour adds 0.25 danger.
- **Proposed (FICTION):** `tech = clamp(round(5 − 3.2·d_norm + 0.6·trade_norm − 0.4·(settle_age − 1)/3 + U(−0.5, 0.5)), 1, 5)`.
  The distance term is today's formula. The trade and age terms are new. Weights are to be tuned on the 10,000-system test.
- **Missing:** trade connectivity and settlement age as inputs.

## Link 6: Economy and prices

- **Inputs:** tech, site economy, sector mood, world events, market depth.
- **Outputs:** undisturbed price per commodity per site per day, depth.
- **Formula (`galaxy.ts:493-500`):** `undisturbedPrice = base × f`, where `f = (0.9 + hash(site, commodity) % 1000 / 5000)`
  `× spread × (1 + 0.07 · sin(day/6 + φ)) × sectorMood.price (scaled galaxies only) × worldPriceFactor`.
  `spread` is `ECON_SPREAD = { out: 0.8, in: 1.4 }` (`commodities.ts`) for the site's export and import lists. `sectorMood`
  is in `galaxyScale.ts:889`. Market depth `DEPTH` (`world.ts:45`), events `EVENTS` (`world.ts:28`, 22% daily chance, up to 8 active),
  war control `WAR` (`world.ts:7`).
- **Real anchor:** none. The spread and event sizes are FICTION.
- **Proposed:** resource base prices from the local ore mix (link 3), and a tech premium for high-tech goods. Both FICTION.
- **Code today:** the price pipeline above. The `undisturbedPrice` path reads the site's econ type, its hash, the sector mood
  and `worldPriceFactor` (`market.ts:50`). It does not read the ore mix (`res`) or `tech`.

## Link 7: Security, missions and hazards

- **Inputs:** faction, danger, capital flag, space weather (for missions and hazards).
- **Outputs:** security (−1.0 to 1.0), band, encounter rates, mission hazards.
- **Formula (`security.ts:14-23`, tuned in `src/content/data/security.ts`):** lawful `1 − danger · 1.7`; capitals at least 0.9;
  pirate systems near `pirateBase − danger · pirateSlope`; unclaimed `min(nullBase, nullBase − (danger − 0.4) · nullSlope)`.
  Bands: high ≥ 0.5, low ≥ 0.1, null below (`docs/security.md`). Encounter rates by security are in `docs/security.md`.
- **Real anchor:** none for security. Encounter rates are FICTION calibrated by `tests/world/encounters.sim.test.ts`.
- **Missions:** six random contract types today (`src/sim/game/missions.ts`). E5 requires about 40 archetypes, each reading the
  world model for location, complications and hazards (ISL-144).
- **Code today:** `securityOf` is the only security source; danger drives it. Nothing else reads space weather.
- **Missing:** hazards in missions and encounter rates from space weather.

## Space weather

Inputs come from the links above: star type and age (links 1–2), planet mass (giants), galactic position (link 0), and a nebula
flag per sector. Outputs are seeded per (system, day) so they are deterministic and lazy.

| Phenomenon | Inputs | Output | Source |
|---|---|---|---|
| Stellar flares | Star type, age | Events per day; energy from a power law | **Checked** Shibayama et al. 2013 (`ApJS` 209, 5): 10³⁴–10³⁵ erg once per 800–5,000 yr on slow-rotating Sun-like stars. Type and age multipliers are FICTION (`world-space-weather.md` §1). |
| CMEs | Flare rate | Arrival 1–3 days after the flare | Solar rates **unchecked** (Webb & Howard 2012). Ratio 0.5 × flare rate FICTION. |
| Gas-giant radiation belts | Planet mass, field strength | Belt radius (~0.02–0.05 AU per 10 M_Jup) and dose rate | Jovian field ~20,000 × Earth's Van Allen belts (ESA) **checked** via secondary source. Scaling FICTION. |
| Nebula ion storms | Nebula flag, sector | Events per day, intensity 0.4–1.0 | FICTION (reuses the void-storm intensity range, `exploration.ts:101`). |
| Cosmic-ray density | Galactocentric radius | Multiplier 0.6–1.6 on dose | Radial gradient exists (Strong, Moskalenko & Ptuskin 2007, arXiv astro-ph/0701517, **checked** title). Numbers FICTION. |
| Crew dose | Accumulated dose | Grounding at 600 mSv career | NASA / National Academies 2021 (about 600 mSv, ±10%) **checked** via news release. |

Effects on play (game rules, computed in `src/sim/**`):

| System | Effect | Where |
|---|---|---|
| Sensors | Flare or CME adds gamma noise; ping range drops by a fixed fraction | `src/content/data/sensors.ts:41` (gamma channel) |
| Shields | Storm drain (existing formula); flare drain uses the same `stormDrain` form | `exploration.ts:228`, `endgame.ts:129` |
| Drives | Heat during transit; can force a drop-out | E2 (ISL-145) |
| Crew | Dose per hour and fatigue; grounding at 600 mSv career | (missing) |
| Mining | Dud-patch chance up by 20% per 10 mSv/h background (FICTION) | `bases.ts:264` (`oreOf`) |

## Interfaces for ISL-144 (generators) and ISL-145 (galaxy formation)

These are proposals. Nothing below exists in code yet.

1. **One read path.** A world-model module (proposed `src/sim/world/worldModel.ts`) exposes pure functions of
   `(galaxySeed, path, day)`, where `path` is `galaxy/sector/system/body/site`. Return values: `WorldState` for each level
   (position, population, architecture, resources, history, tech, economy, security, hazards). Results are cached, as in
   `galaxy()` and `realSystem()`.
2. **Generators read only through that path.** ISL-144 generators take `WorldState` and their own seeded RNG streams. No generator
   draws a new base random number for a property that the world model already owns (`tech`, `danger`, `security`, `[Fe/H]`,
   `age`, space weather).
3. **Gate count and orientation (ISL-145).** Gate count `n = clamp(round(f(M) · g(age)), 0, 6)` with `M` and `age` from link 2.
   Gate bearing is the galactic bearing to the destination (`galaxy.ts` link lists), projected into the system frame at the
   gate's position beyond the HZ. The E2 acceptance test checks the bearing within 1°.
4. **Space-weather drop-outs (ISL-145).** Drive transit checks `spaceWeather(system, day)` on each leg. Events return a
   drop-out or a drive-heat amount.
5. **Save compatibility.** Only the seed and day are needed to regenerate a `WorldState`. Nothing in the world model is saved. Pilot
   state (ships, cargo, credits) stays separate (Addendum D4). Any change to a field that a save depends on needs a version bump
   and a migration (ISL-144 working rules).
6. **Legacy layout.** Either the legacy star path is retired, or the world model takes the star from one place for both layouts.
   This must be decided before E-E.

## Open decisions for the owner

- The metallicity gradient default: −0.06 dex/kpc (addendum) or −0.07 (measured in Hayden et al. 2014).
- Whether the legacy layout is kept beyond the migration period, which decides whether link 1 needs a legacy age.
- Whether resources respond to metallicity (proposed, FICTION) and whether base prices depend on the local ore mix.
- Flare and CME magnitudes for M dwarfs, which are order-of-magnitude FICTION until the Davenport numbers are checked.

## Discrepancies found in this review

- Addendum E2 says the disc gradient is about −0.06 dex/kpc; the measured Hayden et al. (2014) value is −0.073 ± 0.003 dex/kpc.
  Both are inside the range we allow. The game keeps −0.06.
- The task brief asked for a branch from `main` at `ca66d78`, but the local `main` ref is `09863ce`. `ca66d78` is a descendant of
  `main`, so the branch is based on `ca66d78`. The PR notes this.
