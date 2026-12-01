# Orbits and planets: frost line, habitable zone, spacing, Kepler III (ISL-63, Addendum C2)

Parameters are in `ASTRO` (`src/content/data/astro.ts`). Relations are in `src/sim/game/astro.ts`. The layout is in `generateRealSystem()` (`src/sim/game/systemGen.ts`).

## Kepler's third law

The period is P = 2π √(a³ / GM). GM☉ = 1.32712440018 × 10¹¹ km³ s⁻² is the IAU 2012 / 2015 nominal solar mass parameter (`PHYS.GM_SUN`). With a in AU and M in solar masses this is P[yr] = √(a³ / M). The test checks that Earth comes out at 365.25 days and Jupiter at 11.86 years. Moons use the planet's mass. Positions come from solving Kepler's equation M = E − e sin E (`orbitPos()`), so eccentric orbits speed up at periapsis.

## Frost line, habitable zone, temperature

- `frostLineAU` = 2.7 AU, scaled by √L. Hayashi (1981), *Prog. Theor. Phys. Suppl.* 70, 35: water ice condenses beyond 2.7 AU (L/L☉)^½ in the minimum-mass solar nebula. Asteroid-belt water content agrees: the snow line sits at about 2.7 AU (Abe et al. 2000). This matches Addendum C2's "about 2.7 AU × √L".
- `hzSeff` = 1.014 (inner, moist greenhouse) and 0.3438 (outer, maximum greenhouse). Kopparapu et al. (2013), *ApJ* 765, 131, Table 3, at T_eff = 5,780 K. Distances are d = √(L / S_eff): 0.99 AU and 1.71 AU for the Sun. The T_eff correction polynomial is left out. It shifts the limits by under 10% for 2,600–7,200 K. This matches Addendum C2's "about √L AU".
- `teqAt1AU` = 278.6 K. Zero-albedo equilibrium temperature T = [L(1−A)/(16πσa²)]^¼ = 278.6 K · L^¼ / √a. Earth's actual value with albedo 0.3 is 255 K.
- `rockyTeq` = lava 900 K and toxic 330 K. Above about 900 K, surface rock (basalt solidus about 1,000–1,400 K at the dayside) melts on tidally heated or close-in worlds such as 55 Cnc e and CoRoT-7b (Léger et al. 2011). Inside the inner habitable-zone edge, worlds above 330 K equilibrium with enough mass to hold air go Venus-like. Venus has T_eq of 330 K (zero albedo, 0.72 AU) and a runaway greenhouse (Kasting 1988).
- `atmosphereMinMassE` = 0.3 M⊕. Below about 0.3 Earth masses, a rocky world near a Sun-like star loses a thick atmosphere over Gyr. This is the "cosmic shoreline" in escape velocity against insolation (Zahnle & Catling 2017, *ApJ* 843, 122). Mars (0.107 M⊕) lost most of its own. Such worlds are made barren or desert instead of Earth-like.

## Where planets sit

- `innerPeriodDays` = 6–110 days (log-uniform) for K and hotter stars, and `innerPeriodDaysM` = 1.5–40 days for M dwarfs. Kepler planet occurrence rises steeply out to about 10 days and flattens beyond (Petigura et al. 2018, *AJ* 155, 89; Mulders et al. 2015). Mercury sits at 88 days. M-dwarf planets crowd closer in: TRAPPIST-1 b is at 1.51 days (Gillon et al. 2017) and Proxima b at 11.2 days (Anglada-Escudé et al. 2016). Dressing & Charbonneau (2015), *ApJ* 807, 45 survey periods under 200 days.
- `innerMinStellarRadii` = 20. No planet closer than 20 stellar radii. TRAPPIST-1 b is at 21 R★, among the tightest known compact systems. Mercury is at 83 R☉ and Earth at 215 R☉.

  **Measured star-to-first-orbit ratio across the galaxy seed:** minimum 20, median about 45 for main-sequence stars. The old generator had 1:8. A median of 45 is real: a 10-day planet around a Sun-like star sits at 19 R☉, and most systems are M dwarfs. Real Sun-like systems in the game reach the Solar System's 83 and beyond.
- `periodRatio`: rocky median 1.9 and giant median 2.4, each log-normal with σ = 0.3 in ln. `periodRatioMin` = 1.25. Kepler multi-planet systems have adjacent period ratios peaking at about 1.5–2 with a long tail (Fabrycky et al. 2014, *ApJ* 790, 146, Fig. 5; median about 1.9 in Weiss et al. 2018). Pairs closer than about 1.2–1.3 are rare and unstable (Pu & Wu 2015: about 10 mutual Hill radii). The Solar System giants have period ratios J:S 2.5, S:U 2.9 and U:N 2.0. A constant period ratio means a constant ratio of semi-major axes (P^⅔), so **orbits get wider further out**, as Addendum C2 requires.
- `planetCount`: M 1–5, K 2–7, G and hotter 3–9 (before stability cuts). M dwarfs host about 2.5 planets per star with P < 200 days (Dressing & Charbonneau 2015). Sun-like stars host about 3 planets each when counting all sizes (Zhu et al. 2018, *ApJ* 860, 101: 30% of Sun-like stars have Kepler-detectable planets, averaging about 3). The generator places fewer when the frost line or a binary limit runs out of room. Across the galaxy seed this averages about 2.6 planets per system.
- `gasGiantOccurrence` = 0.03 + 0.12 M★, capped at 0.5. Giant-planet occurrence rises with stellar mass: about 3% for M dwarfs, about 8–10% for Sun-like stars within a few AU, and about 14–20% for A stars (Johnson et al. 2010, *PASP* 122, 905). Cold giants out to 10–20 AU add a few percent (Fulton et al. 2021).
- `gasGiantExtra` = 0.35 chance of a second and 0.10 of a third. About a third of giant-planet hosts have a second giant (Wright et al. 2009, *ApJ* 693, 1084: at least 28% are multiples).
- `iceGiantChance` = 0.55, adding one or two. Microlensing finds cold Neptune-mass planets beyond the snow line around about half of stars, most of them M dwarfs (Suzuki et al. 2016, *ApJ* 833, 145: the occurrence peaks at a planet-to-star mass ratio of about 10⁻⁴).
- `firstGiantFrost` = 1–2.2 times the frost line for the first gas giant. Giants form near or just beyond the snow line, where solids pile up (Kennedy & Kenyon 2008). Jupiter is at 5.2 AU = 1.93 times the Sun's frost line. `iceGiantFrost` = 1.5–3 times the frost line for the first ice giant when there is no gas giant.
- `circumbinaryFrostFrac` = 0.5 and `beltClearance` = 1.15. These are layout rules (see `astro-binaries.md` and `astro-belts.md`):
  - A circumbinary system needs its stable zone to start well inside the frost line.
  - Belts, and a P-type system's first planet, keep 15% clearance past the nearest planet's aphelion or stability limit. A planet clears its chaotic zone to about 1.3 times its Hill radius times μ^(2/7) (Wisdom 1980). 15% is a round value covering giants.

## Planet properties

- `rockyMass` = 0.05–8 M⊕ (log-uniform), from about a Mercury to the top of the super-Earth range. Kepler's radius valley at 1.7 R⊕ (Fulton et al. 2017) corresponds to about 4–8 M⊕.
- `gasGiantMass` = 50–3,000 M⊕ (0.16–9.4 M_J, log-uniform), the Saturn-to-super-Jupiter range of radial-velocity giants (Cumming et al. 2008: dN/dM ∝ M^-1.3).
- `iceGiantMass` = 10–25 M⊕ (Uranus is 14.5, Neptune 17.1).
- `massRadiusPlanet` is Chen & Kipping (2017), *ApJ* 834, 17 ("Forecaster"): R = M^0.279 below 2.04 M⊕ (terran), R = 0.808 M^0.589 from 2.04 to 132 M⊕ (Neptunian), and R = 17.74 M^-0.044 above (Jovian, until stars). Checks: Earth 1.00, Neptune 4.3 (real 3.9), Jupiter 13.8 R⊕ (real 11.2; the fit trades accuracy at single planets for the population trend). Surface gravity is g = M/R² in Earth units.
- `eccSigma`: rocky 0.04, giant 0.2 (Rayleigh σ), with `eccMax` = 0.6. Kepler multi-planet systems are nearly circular, with a Rayleigh σ of about 0.02–0.05 (Van Eylen et al. 2019, *AJ* 157, 61). Radial-velocity giants have a mean e of about 0.25 (Butler et al. 2006, *ApJ* 646, 505). The cap keeps orbits from crossing.
- `inclSigmaDeg` = 1.5° (Rayleigh) and `inclMaxDeg` = 10°. Mutual inclinations in Kepler multis are about 1–2° (Fabrycky et al. 2014). The Solar System's are within 7° (Mercury). Inclination is stored for completeness. The game plane is 2D.
