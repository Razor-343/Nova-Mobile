# Binary and multiple stars (ISL-63, Addendum C2)

Parameters are in `ASTRO` (`src/content/data/astro.ts`). They are used by `generateRealSystem()` in `src/sim/game/systemGen.ts`, and `sTypeLimit()` / `pTypeLimit()` in `src/sim/game/astro.ts`.

## How often stars have companions

- `binaryFraction` is the multiplicity frequency (share of primaries with at least one companion) by primary mass:

  | Primary mass | Share with a companion | Source |
  |---|---|---|
  | < 0.5 M☉ (M dwarfs) | 26% | Duchêne & Kraus (2013), *ARA&A* 51, 269, Table 1: 26 ± 3% for 0.1–0.5 M☉ |
  | 0.5–1.3 M☉ (K, G, early F) | 44% | Raghavan et al. (2010), *ApJS* 190, 1: 44 ± 2% for solar-type stars; Duchêne & Kraus 0.7–1.3 M☉: 44 ± 2% |
  | 1.3–5 M☉ (A, late B) | 50% | Duchêne & Kraus: ≥ 50% for 1.5–5 M☉ |
  | 5–16 M☉ | 60% | Duchêne & Kraus: ≥ 60% for 8–16 M☉ |
  | > 16 M☉ (O) | 80% | Duchêne & Kraus: ≥ 80%; Sana et al. (2012), *Science* 337, 444: 71% of O stars interact with a companion |

  This is "about half of Sun-like stars", as Addendum C2 says. Across the galaxy seed, about 30% of systems are binaries, because M dwarfs dominate (statistical test). Evolved primaries use their birth mass, at least 1 M☉. Triple systems (about 8% of solar-type stars, Raghavan et al.) are folded into binaries for now.

## Orbits of companions

- `binaryLogPeriod` = mean 5.03 and σ 2.28 in log₁₀(P / days). Raghavan et al. (2010) fit a log-normal period distribution to the companions of solar-type stars, with a peak at about 300 years (mean separation about 50 AU). The same shape is used for all masses. M-dwarf pairs are somewhat tighter (peak at about 5–20 AU, Janson et al. 2012), and this is noted as a simplification.
- `binaryLogPeriodRange` = 0 to 8.5, in log₁₀ days (1 day to about 870,000 years, or about 10⁴ AU for a solar pair). Contact binaries sit at a fraction of a day. Bound pairs beyond about 10⁴ AU are sheared apart by the Galactic tide (see `astro-boundaries.md`).
- `binaryMassRatio` = 0.1–1. The mass ratio q = m₂/m₁ is roughly uniform for solar-type binaries (Raghavan et al. 2010, Fig. 16), with an excess of twins near q = 1 that is ignored here. Companions below 0.08 M☉ are raised to 0.08 M☉ (brown dwarf companions are ISL-64 content).
- `binaryEccMax` = 0.8 and `binaryCircularDays` = 12. Pairs with periods under about 12 days are tidally circularised (e = 0). Wider pairs have eccentricities spread roughly uniformly up to about 0.8 (Raghavan et al. 2010, Fig. 14; Duquennoy & Mayor 1991 give a circularisation period of 11 days).

## Where planets can orbit

- `holmanWiegertS` = 0.464, −0.380, −0.631, 0.586, 0.150, −0.198. Holman & Wiegert (1999), *AJ* 117, 621, eq. 1: the widest stable S-type orbit (a planet around one star of the pair) is a_c/a_b = 0.464 − 0.380μ − 0.631e + 0.586μe + 0.150e² − 0.198μe², with μ = m₂/(m₁+m₂) and e the binary eccentricity. For α Centauri AB (a = 23.4 AU, e = 0.52, μ = 0.45) this gives about 2.8 AU, matching published values of about 3 AU.
- `holmanWiegertP` = 1.60, 5.10, −2.22, 4.12, −4.27, −5.09, 4.61. Same paper, eq. 3: the closest stable P-type (circumbinary) orbit is a_c/a_b = 1.60 + 5.10e − 2.22e² + 4.12μ − 4.27eμ − 5.09μ² + 4.61e²μ². Kepler-16 (a = 0.22 AU, e = 0.16, μ = 0.23) gives about 0.64 AU, and its planet orbits at 0.70 AU, just outside (Doyle et al. 2011).
- In the generator, planets circle both stars (P-type) when the circumbinary limit falls inside half the frost line (`circumbinaryFrostFrac` in `astro-orbits.md`), so a full system can still form beyond it. Otherwise planets orbit the primary inside the S-type limit. Pairs between the two (separations of roughly 1–20 AU around a Sun-like star) leave little or no room for planets, as observed: close binaries suppress planet formation (Kraus et al. 2016, *AJ* 152, 8).
- Placement simplification: positions are centred on the primary. For P-type systems the primary's own wobble around the barycentre (a·μ, usually under 0.1 AU) is ignored.
