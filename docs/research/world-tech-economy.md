# World model sources: settlement history, tech level, factions and economy (ISL-152, E4)

Feeds `docs/world-model.md`, links 5 to 7. Most of this part is game design rather than physics, so the sources are the
repo's own design docs (`docs/research/factions.md`, `docs/galaxy-scale.md`, `docs/security.md`) plus a few real-world
anchors. Everything not anchored to a real source is marked **FICTION**.

## 1. Settlement history and age

- No real analogue is used for the settlement timeline. The game draws a settlement age per inhabited system, in game years,
  from the galactic position and the faction. **FICTION.**
- Anchor for the timescale: the Galactic disc is 8–10 Gyr old (`docs/research/astro-stars.md`). The oldest settled systems
  are 2–4 Gyr old in the game, which means a civilisation has been present since well before the present day, which leaves
  ruins (`ruins` sites in `src/sim/game/realSites.ts`).
- Settlement age feeds tech level (section 2) and the ruins/derelict density (FICTION).

## 2. Tech level

- Current code (`src/sim/game/galaxy.ts:167-177`): capitals have tech 5. Inside a faction's reach, tech is
  `max(1, round(5 − 3.2 · d/reach + U(−0.5, 0.5)))`, where `d/reach` is the normalised distance to the nearest capital.
  Unclaimed systems have tech 0 (none) or 1–3.
- Tech is a 1–5 integer. It gates the site tiers (`src/sim/game/realSites.ts`: services at tech ≥ 2, shipyard at tech ≥ 3,
  research at tech ≥ 4, `sys.tech <= 1` gets a fuel depot) and the sold stock.
- **Missing from the model:** settlement age and trade connectivity are not inputs. Both are E4 requirements.
- **Proposed (FICTION) formula for E-E:** `tech = clamp(round(5 − 3.2·d_norm + 0.6·trade_links_norm − 0.4·(settle_age − 1)/3 + U(−0.5, 0.5)), 1, 5)`,
  where `trade_links_norm` is the count of trade links to capitals over the max count, and `settle_age` is in Gyr (capped at 3).
  Derivation: the distance term is the existing code, the connectivity and age terms are E4's new inputs. The weights are
  defaults to be tuned on the 10,000-system test.

## 3. Factions

- Faction assignment is the nearest-capital rule in `galaxy.ts:168-172`: `score = d / reach`, the best score below 1 wins, and
  pirate factions are the only non-lawful owners.
- Repo sources: `docs/research/factions.md` lists the factions, `docs/galaxy-scale.md` the sector mood and border logic,
  `docs/security.md` the security effect of ownership.
- Real anchor: none for the faction layout. **FICTION.** Real-world analogue for border dynamics is the historical
  contested-border literature, which is not used numerically.

## 4. Economy and prices

- Price (current code, `src/sim/game/galaxy.ts:485-493`): `undisturbedPrice = base × spread × daily sine × sectorMood.price
  × worldPriceFactor`. `ECON_SPREAD = { out: 0.8, in: 1.4 }` (`src/content/data/commodities.ts`).
- In-system margin: `IN_SYSTEM_MARGIN = { share: 1 }` (`src/content/data/commodities.ts`, ISL-145). Where one market of a system
  makes a good and another market of the same system needs it, both ends keep `share` of their spread. Real anchor: none
  numerically. **FICTION**, after the plain arbitrage argument that markets a few hours apart cannot hold the gap that markets
  jumps apart can. Ships at 1 (off); the tuning record is in `docs/balance-sim.md`.
- Market depth: `DEPTH` (`src/content/data/world.ts:45`), with `scale 180`, `refBase 160`, `valueExp 1.2` and site scales for
  city, station, colony, outpost and dig sites.
- World events: `EVENTS` (`src/content/data/world.ts:28`), a 22% daily chance, at most 8 active, each with a price effect per
  commodity.
- Sector mood: `sectorMood` (`src/sim/game/galaxyScale.ts:889`) gives front, price and traffic per sector per day.
- War control: `WAR` (`src/content/data/world.ts:7`).
- Real anchor: none for the price curve. **FICTION.** The spread (`0.8` out and `1.4` in) is a game convention that sets
  the station margin; it is not calibrated to market data.

## 5. Security and encounters

- Security is `securityOf(sysId)` (`src/sim/game/security.ts:14-23`), derived from danger, faction and capital. The formulas are in
  `docs/security.md`. The lawful value is `1 − danger · 1.7`, the capital floor is 0.9, pirate systems sit near −0.7, and
  unclaimed space is null-sec. The band thresholds are 0.5 (high) and 0.1 (low).
- Danger (`galaxy.ts:172, 177, 184`): pirate 0.85; lawful `0.08 + 0.3 · d_norm`; unclaimed `U(0.4, 0.8)`; an enemy neighbour
  adds 0.25.
- Encounter curve: `docs/security.md` lists it, with the measured per-band ambush rates. **Real anchor:** none. The rates are
  FICTION calibrated by the test in `tests/world/encounters.sim.test.ts`.

## 6. Missions and hazards

- The six random contract types are in `src/sim/game/missions.ts`. The E5 mission grammar (about 40 goal archetypes) is in
  Addendum E5 (ISL-144). Nothing in the mission system reads space weather today.
- Hazard inputs for missions are the flare, storm and radiation values in `world-space-weather.md`.
