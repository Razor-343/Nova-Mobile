# Stars: mass function, types, mass–luminosity–radius–lifetime (ISL-63, Addendum C2)

Parameters live in `src/content/data/astro.ts` (`ASTRO`). The relations are in `src/sim/game/astro.ts`, and the generator is `src/sim/game/systemGen.ts`. Every key below is a generator parameter. `tests/content/astro.test.ts` fails if any key is not named in its note.

## How a system's star is chosen

1. Draw a birth mass from the initial mass function (IMF).
2. Draw an age uniformly over the age of the Galactic disc (a constant star-formation rate).
3. If the age is less than the star's main-sequence lifetime, it is a main-sequence star.
4. If the age is past that lifetime but by no more than a short giant phase, it is a red giant.
5. Otherwise it is a remnant: a white dwarf, or a neutron star for high birth masses.

This "present-day mass function" is why massive stars are rare in the sky even though the IMF makes them at a steady rate. Old massive stars have already died.

## Initial mass function

- `imfBreaks` = 0.08, 0.5, 150 M☉ and `imfAlpha` = 1.3, 2.3. Kroupa (2001), *MNRAS* 322, 231: dN/dM ∝ M^-α, with α = 1.3 ± 0.5 for 0.08–0.5 M☉ and α = 2.3 ± 0.3 above 0.5 M☉. The upper value is the Salpeter (1955) slope of 2.35. Segments join continuously. `imfMass()` inverts the cumulative distribution exactly on each segment.
- `starMassRange` = 0.08–60 M☉. 0.08 M☉ (about 80 Jupiter masses) is the hydrogen-burning limit (Chabrier & Baraffe 2000). Below it are brown dwarfs, which are interstellar content for ISL-64. The 60 M☉ cap only drops the rarest O stars, which live about 4 Myr and would almost never be drawn alive.

## Spectral class by mass

- `classMassBounds` = K 0.57, G 0.88, F 1.06, A 1.61, B 2.18, O 17.5 M☉ (the lower bound of each class; anything below 0.57 is M). These are the main-sequence masses of M0V, K0V, G0V, F0V, A0V and B0V from Pecaut & Mamajek (2013), *ApJS* 208, 9, Table 5 (updated online table "A Modern Mean Dwarf Stellar Color and Effective Temperature Sequence").

**Result across the generator (statistical test):** the main-sequence classes come out as about 80% M, 9% K, 2.5% G, 2% F, 0.3% A and 0.1% B, with about 6% white dwarfs. Compare RECONS within 10 pc (Henry et al. 2018, *AJ* 155, 265; Reylé et al. 2021, *A&A* 650, A201, "The 10 parsec sample in the Gaia era"): about 61% M, 12% K, 6% G, 2% F, 1% A and 6–8% white dwarfs among the stars and remnants. The 10 pc census also counts many brown dwarfs, which the game leaves out.

The game has about 1.3 times the M share and 0.4 times the G share. Both come from using the Kroupa IMF's 0.5 M☉ break and no metallicity spread. The order and the "mostly M and K" result (M+K ≈ 89%, against about 73% by count in the 10 pc sample excluding brown dwarfs) match. `tests/sim/systemGen.test.ts` checks M+K ≥ 75% and the white dwarf share at 3–10%.

## Mass–luminosity–radius–temperature–lifetime

- `massLuminosity` is piecewise L/L☉ = k (M/M☉)^a:
  - M < 0.43: L = 0.23 M^2.3
  - 0.43 ≤ M < 2: L = M^4
  - 2 ≤ M < 55: L = 1.4 M^3.5
  - M ≥ 55: L = 32,000 M

  This is the standard textbook fit (Duric 2004, *Advanced Astrophysics*, CUP, §1.4; Salaris & Cassisi 2005, *Evolution of Stars and Stellar Populations*, Wiley). The pieces meet within 4% at each break. Checks: 1 M☉ gives 1 L☉. 0.1 M☉ gives 0.0012 L☉ (Proxima Centauri, 0.12 M☉, is 0.0016 L☉: Boyajian et al. 2012). 2 M☉ gives 16 L☉ (Sirius A, 2.06 M☉, is 25 L☉).
- `massRadiusExp` = 0.8 below 1 M☉ and 0.57 above. R/R☉ = (M/M☉)^a (Demircan & Kahraman 1991, *Ap&SS* 181, 313: R ∝ M^0.945 for M < 1.66 M☉ and M^0.555 above; the commonly used 0.8/0.57 split follows Kippenhahn & Weigert, *Stellar Structure and Evolution*). Check: 0.12 M☉ gives 0.18 R☉ (Proxima is 0.154 R☉).
- `sunTeff` = 5772 K. Nominal solar effective temperature, IAU 2015 Resolution B3 (Prša et al. 2016, *AJ* 152, 41). T_eff = 5772 K · (L / R²)^¼ by Stefan–Boltzmann.
- `sunLifetimeGyr` = 10 Gyr. The Sun's main-sequence lifetime is about 10 Gyr (Sackmann, Boothroyd & Kraemer 1993, *ApJ* 418, 457: 11 Gyr to the red giant tip). Lifetime t = 10 Gyr · M / L, because fuel ∝ M and burn rate ∝ L. Checks: 2 M☉ gives 1.3 Gyr; 0.1 M☉ gives about 870 Gyr, longer than the age of the Universe.

## Evolved and dead stars

- `discAgeGyr` = 10 Gyr. Age of the Galactic thin disc, 8–10 Gyr (del Peloso et al. 2005, *A&A* 440, 1153: 8.3 ± 1.8 Gyr; white-dwarf cosmochronology gives about 8–11 Gyr: Kilic et al. 2017). Ages are drawn uniformly over it.
- `giantPhaseFrac` = 0.1. Post-main-sequence (subgiant, red giant branch and horizontal branch) lifetime as a share of the main-sequence lifetime. The Sun spends about 1.2–1.5 Gyr after its roughly 10 Gyr main sequence (Sackmann et al. 1993). This gives about 0.3% giants, in line with giants' share of stars in a volume-limited sample (none within 10 pc; Pollux at 10.4 pc is the nearest).
- `neutronStarMinMass` = 8 M☉. Stars born above about 8 M☉ end in core-collapse supernovae and leave neutron stars (or black holes above about 20–25 M☉, folded into neutron stars here). Below that they end as white dwarfs (Heger et al. 2003, *ApJ* 591, 288). Result: about 0.6% neutron stars. The Galaxy has an estimated 10⁸–10⁹ neutron stars among about 2×10¹¹ stars, or 0.05–0.5% (Sartore et al. 2010, *A&A* 510, A23). This is slightly high and acceptable for a game. In games started before ISL-145 black holes are folded into neutron stars; formed galaxies have them (below).
- `blackHoleMinMass` = 25 M☉ (formed galaxies, ISL-145). Progenitors from about 20–25 M☉ up collapse to black holes rather than neutron stars (Heger et al. 2003; Sukhbold et al. 2016, *ApJ* 821, 38, with islands of explodability above). Result: about 0.08% of systems, below the neutron stars' 0.5%; the Galaxy is thought to hold about 10⁸ stellar black holes, about 0.05% of its stars (Brown & Bethe 1994; Olejak et al. 2020).
- `blackHole`: mass 5–15 M☉ drawn uniformly, the range measured in X-ray binaries (Özel et al. 2010, *ApJ* 725, 1918); Schwarzschild radius 2GM/c² = 2.953 km per solar mass; a faint glow of accreted interstellar gas, about 10⁻³ L☉ and mostly X-ray, with a colour temperature of 40,000 K (Agol & Kamionkowski 2002, *MNRAS* 334, 553: isolated black holes accreting from the ISM). Planets that survive the collapse orbit in the dark.
- `whiteDwarf`: mass 0.6 M☉, radius 0.0126 R☉ (about 8,800 km), T_eff 5,000–20,000 K drawn log-uniform. The mean field white dwarf mass is 0.593 M☉ (Kepler et al. 2007, *MNRAS* 375, 1315). The radius follows the Hamada–Salpeter relation at 0.6 M☉. The cooling-age range covers most of the 10 pc white dwarfs (Giammichele et al. 2012). Luminosity L = R² (T/T☉)⁴: about 10⁻³ to 10⁻⁴ L☉.
- `neutronStar`: mass 1.4 M☉, radius 12 km, surface T_eff 10⁵–10⁶ K. Canonical mass from pulsar timing (Özel & Freire 2016, *ARA&A* 54, 401: masses cluster at 1.35 ± 0.1 M☉). The radius of 11–13 km comes from NICER (Miller et al. 2019) and Lattimer & Prakash 2004, *Science* 304, 536. The thermal surface temperature range is from cooling curves for ages of 10⁴–10⁶ yr (Yakovlev & Pethick 2004, *ARA&A* 42, 169). Most of this light is X-ray, so planets around one are cold.
- `redGiant` (spectral class K III): birth mass 0.8–2.5 M☉, radius 10–45 R☉, luminosity 50–450 L☉, T_eff 3,900–4,600 K. Red-giant-branch and red-clump stars: Arcturus is 1.1 M☉, 25 R☉, 170 L☉ and 4,290 K (Ramírez & Allende Prieto 2011). Aldebaran is 1.2 M☉, 44 R☉, 440 L☉ and 3,900 K (Richichi & Roccatagliata 2005). The red clump sits at about 50 L☉ (Girardi 2016). The radius is recomputed from L and T so the star is consistent.

## Colour

- `starColors` sets sRGB by effective temperature: 2,600 K #ffb46b, 3,200 K #ffc38a, 3,900 K #ffd2a1, 4,500 K #ffdcb4, 5,300 K #ffe7cc, 5,800 K #fff4ea, 6,500 K #fffaf7, 7,500 K #ecf0ff, 10,000 K #c8d9ff, 20,000 K #aabfff, 40,000 K #9bb0ff. These are blackbody colours (CIE 1964 10° observer, D65 white point), from Mitchell Charity (2001), "What color are the stars?" (vendian.org/mncharity/dir3/starcolor). Values are interpolated in between. Real red dwarfs look orange-pink, not deep red. The Sun is near-white.
