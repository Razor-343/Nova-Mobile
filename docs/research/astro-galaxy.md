# The galaxy in light-years (ISL-64, Addendum C3)

Where the game's light-year scale and its deep-space densities come from, and where they are gameplay-scaled instead. The numbers are in `src/content/data/interstellar.ts`.

## Neighbour spacing

- **Real.** The RECONS census of the 10 pc sphere (Henry et al. 2006, *AJ* 132, 2360, and its later updates) counts a few hundred stellar systems in 4,190 pc³, about 0.08 systems per cubic parsec. For randomly placed points in three dimensions the mean nearest-neighbour distance is 0.554 n^(-1/3) (Chandrasekhar 1943, *Rev. Mod. Phys.* 15, 1), which is about 1.25 pc, or 4.1 ly. The Sun's own nearest systems are Alpha Centauri (4.4 ly), Barnard's Star (5.9 ly), Wolf 359 (7.9 ly), Lalande 21185 (8.3 ly) and Sirius (8.6 ly). So "3 to 10 ly between neighbours, median 5 or so" is the real solar neighbourhood.
- **Game.** The sector generator (ISL-58) puts 100 systems in a 1,600 x 1,600 map-unit sector at every galaxy size, with a minimum separation of 62 units. One constant turns map units into light-years: `LY.perUnit` = 0.06. Measured over the first 800 systems of each size (`tests/interstellar/scale.test.ts`): 5th percentile of the nearest-neighbour distance about 3.9 ly, median 5.0 to 5.8 ly, 90th percentile at most 10 ly. Lanes run 3.6 to 14 ly (up to about 24 ly for the longest gate lanes).
- **Size.** A cluster of 180 systems spans about 140 ly; a 10,000-system galaxy about 850 ly across. The real Milky Way is about 100,000 ly wide, so the game's galaxy is a patch of it at the real solar-neighbourhood density, not a model of the whole.

## Dark systems

Real stars are not joined by lanes. The lanes are the game's Antecedent gates (Addendum D7.3). A "dark system" is a star no lane reaches: one per 36 ly x 36 ly cell with probability 0.7, so about one dark system per 20 lane systems, at least 62 units (3.7 ly) from any lane system. They are unclaimed, have ore richness multiplied by 1.6 (capped at 1) and danger 0.7 to 1.0. These ratios and multipliers are game design; the physics only says that unclaimed stars outnumber claimed ones.

## Content between the stars

All content is placed on a grid of 4 ly cells from the galaxy seed, so a given comet or hideout is in the same place however a ship reaches it. Densities are per square light-year; a corridor one light-year wide along a trip makes the density also the expected count per light-year flown.

| Kind | Real basis | Game density per ly² |
|---|---|---|
| Comet (Oort cloud) | The Oort cloud holds of the order of 10¹² comets larger than a kilometre out to 50,000 to 100,000 AU (0.8 to 1.6 ly) (Oort 1950, *BAN* 11, 91; Dones et al. 2004, *Comets II*, 153). Three comets sit inside the gravitational edge of every system; more are drawn from the grid. | 0.10 (plus 3 per system) |
| Rogue planet | Microlensing finds about 1.8 Jupiter-mass free-floating planets per star (Sumi et al. 2011, *Nature* 473, 349), revised downward to under 0.25 per star for 0.1 to 20 Jupiter masses (Mróz et al. 2017, *Nature* 548, 183). Earth-mass ones may be more common. | 0.08 |
| Brown dwarf | The substellar census puts brown dwarfs at roughly one for every four to six stars (Kirkpatrick et al. 2012, *ApJ* 753, 156). They glow in the infra-red. | 0.06 |
| Relay beacon | Game content: a refuelling relay every 3.2 ly along a route between two inhabited systems, at least 1.5 ly from either end. | on busy routes only |
| Derelict ark | Generation ships and sleeper arks (Bernal 1929; Hein et al. 2012, *JBIS* 65, 119, on the worldship). Fiction made content. | 0.035 |
| Antecedent relic | The game's ancient builders (story content). | 0.025 |
| Pirate hideout | A hab dug into a rogue world: Addendum C3. | 0.016 |
| Strange signal | SETI-style structured signals (Tarter 2001, *ARA&A* 39, 511). Starts a story chain. | 0.025 |

**What is gameplay-scaled.** Real densities per cubic parsec give a 1-ly-wide track about one contact of any of these kinds per few thousand light-years flown (a brown dwarf density of about 0.006 per pc³ is 1.7 x 10⁻⁴ per ly at a 1 ly cross-section). The game multiplies them by about 100 to 400 so that a 5 ly trip meets a few things. The ordering between kinds follows the real one loosely (comets most common, hideouts and relics rarest). Sensors then decide how much of that a ship sees (`reachLy` in `src/sim/game/deepSpace.ts`, on the ISL-62 profile): a bare hull sees loud things (beacons, brown dwarfs, signals) and not cold ones (comets, rogue planets), and telescopes, signals arrays, radar and the gamma spectrometer extend the reach on their own channel.
