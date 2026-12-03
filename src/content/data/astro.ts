// Parameters of the real-star-system generator (Addendum C2, ISL-63). Every value here comes from a published source
// written up in a docs/research/astro-*.md note. ASTRO_DOCS names the note for each key (the type makes a missing entry a
// compile error), and tests/content/astro.test.ts fails if the note is missing or does not name the key in backticks.
// The generator (src/sim/game/systemGen.ts) and the physics (src/sim/game/astro.ts) read these and inline no figures.

export const ASTRO = {
  // ---- stars: astro-stars.md
  /** Kroupa (2001) IMF: dN/dM ∝ M^-alpha on each segment between imfBreaks (solar masses). */
  imfBreaks: [0.08, 0.5, 150] as readonly number[],
  imfAlpha: [1.3, 2.3] as readonly number[],
  /** Mass range the game draws hydrogen-burning stars from (brown dwarfs below 0.08 are interstellar content, ISL-64). */
  starMassRange: [0.08, 60] as readonly number[],
  /** Main-sequence class by mass: lower mass bound of K, G, F, A, B, O (Pecaut & Mamajek 2013). Below the first is M. */
  classMassBounds: [0.57, 0.88, 1.06, 1.61, 2.18, 17.5] as readonly number[],
  /** Mass-luminosity relation, piecewise L = k M^a: [upper mass bound, k, a] (Salaris & Cassisi 2005; Duric 2004). */
  massLuminosity: [[0.43, 0.23, 2.3], [2, 1, 4], [55, 1.4, 3.5], [Infinity, 32000, 1]] as readonly (readonly number[])[],
  /** Mass-radius relation R = M^a: exponent below and above 1 solar mass (Demircan & Kahraman 1991). */
  massRadiusExp: [0.8, 0.57] as readonly number[],
  /** Sun: effective temperature (K), main-sequence lifetime (Gyr). IAU 2015 B3; Sackmann et al. 1993. */
  sunTeff: 5772,
  sunLifetimeGyr: 10,
  /** Present-day population: stars form at a constant rate over the disc's age (Gyr); a star past its main-sequence lifetime
   *  is a giant for giantPhaseFrac of that lifetime, then a white dwarf, or a neutron star from neutronStarMinMass up. */
  discAgeGyr: 10,
  giantPhaseFrac: 0.1,
  neutronStarMinMass: 8,
  /** Progenitors from this mass up collapse to black holes (formed galaxies, ISL-145): Heger et al. 2003; Sukhbold et al. 2016. */
  blackHoleMinMass: 25,
  /** Stellar black hole: mass range (solar; Özel et al. 2010, 5-15 for X-ray binaries), Schwarzschild radius per solar mass (2GM/c^2, km),
   *  and the faint glow of gas it accretes from the interstellar medium (L_sun, mostly X-ray, Agol & Kamionkowski 2002) and its colour temperature. */
  blackHole: { mass: [5, 15], kmPerSunMass: 2.953, lum: 1e-3, teff: 40000 } as const,
  /** White dwarf mass (solar) and radius (solar radii): Kepler et al. 2007 mean 0.6, Earth-sized. */
  whiteDwarf: { mass: 0.6, radius: 0.0126, teffRange: [5000, 20000] } as const,
  /** Neutron star mass (solar) and radius (km): Lattimer & Prakash 2004, Özel & Freire 2016. */
  neutronStar: { mass: 1.4, radiusKm: 12, teffRange: [1e5, 1e6] } as const,
  /** Red giant (class K III): progenitor mass range (solar), radius range (solar radii), luminosity range (solar), T_eff (K). Arcturus, Aldebaran. */
  redGiant: { mass: [0.8, 2.5], radius: [10, 45], lum: [50, 450], teff: [3900, 4600] } as const,
  /** Star colours by effective temperature (K): blackbody sRGB, Charity (2001) "What color are the stars?". */
  starColors: [[2600, 0xffb46b], [3200, 0xffc38a], [3900, 0xffd2a1], [4500, 0xffdcb4], [5300, 0xffe7cc], [5800, 0xfff4ea],
    [6500, 0xfffaf7], [7500, 0xecf0ff], [10000, 0xc8d9ff], [20000, 0xaabfff], [40000, 0x9bb0ff]] as readonly (readonly number[])[],

  // ---- binaries: astro-binaries.md
  /** Multiplicity frequency by primary mass: [upper mass bound, fraction] (Duchêne & Kraus 2013; Raghavan et al. 2010). */
  binaryFraction: [[0.5, 0.26], [1.3, 0.44], [5, 0.5], [16, 0.6], [Infinity, 0.8]] as readonly (readonly number[])[],
  /** Orbital period distribution of companions: log10(P / days) normal with mean and sigma (Raghavan et al. 2010). */
  binaryLogPeriod: [5.03, 2.28] as readonly number[],
  /** Log-period range kept (days, log10): contact binaries to wide pairs at ~10^4 AU. */
  binaryLogPeriodRange: [0, 8.5] as readonly number[],
  /** Mass ratio q = m2/m1 is roughly flat over this range (Raghavan et al. 2010). */
  binaryMassRatio: [0.1, 1] as readonly number[],
  /** Binary eccentricity: uniform up to this value for periods over binaryCircularDays (Raghavan et al. 2010). */
  binaryEccMax: 0.8,
  binaryCircularDays: 12,
  /** Holman & Wiegert (1999) S-type (around one star) critical semi-major axis fit: a_c/a_b = c0 + c1 mu + c2 e + c3 mu e + c4 e^2 + c5 mu e^2. */
  holmanWiegertS: [0.464, -0.38, -0.631, 0.586, 0.15, -0.198] as readonly number[],
  /** Holman & Wiegert (1999) P-type (circumbinary) fit: a_c/a_b = c0 + c1 e + c2 e^2 + c3 mu + c4 e mu + c5 mu^2 + c6 e^2 mu^2. */
  holmanWiegertP: [1.6, 5.1, -2.22, 4.12, -4.27, -5.09, 4.61] as readonly number[],

  // ---- orbits and planets: astro-orbits.md
  /** Water frost line for the Sun (AU), scaled by sqrt(L) (Hayashi 1981). */
  frostLineAU: 2.7,
  /** Habitable zone effective flux limits for the Sun: moist greenhouse and maximum greenhouse (Kopparapu et al. 2013). */
  hzSeff: [1.014, 0.3438] as readonly number[],
  /** Planet equilibrium temperature at 1 AU from 1 L_sun with zero albedo (K). */
  teqAt1AU: 278.6,
  /** Period of the innermost planet, days, drawn log-uniform (Kepler occurrence peaks past ~10 d: Petigura et al. 2018). */
  innerPeriodDays: [6, 110] as readonly number[],
  /** Same for M dwarfs, whose planets crowd closer in (Dressing & Charbonneau 2015; TRAPPIST-1 b 1.5 d, Proxima b 11.2 d). */
  innerPeriodDaysM: [1.5, 40] as readonly number[],
  /** Minimum innermost orbit in stellar radii (TRAPPIST-1 b sits at ~21 R*). */
  innerMinStellarRadii: 20,
  /** Adjacent-planet period ratio: log-normal median and log-sigma; rocky / giant (Fabrycky et al. 2014; Solar System). */
  periodRatio: { rocky: [1.9, 0.3], giant: [2.4, 0.3] } as const,
  periodRatioMin: 1.25,
  /** Planets per star, before stability cuts (Dressing & Charbonneau 2015; Zhu et al. 2018): [min, max] by class M/K/G+. */
  planetCount: { M: [1, 5], K: [2, 7], G: [3, 9] } as const,
  /** Giant planet occurrence: P = a + b * M_star, capped (Johnson et al. 2010). */
  gasGiantOccurrence: [0.03, 0.12, 0.5] as readonly number[],
  /** Chance of cold ice giants beyond the frost line (microlensing: Suzuki et al. 2016). */
  iceGiantChance: 0.55,
  /** Chance of a second and a third gas giant once there is one (Kepler and RV multiplicity of giants: Wright et al. 2009). */
  gasGiantExtra: [0.35, 0.1] as readonly number[],
  /** First gas giant forms at this multiple of the frost line (Jupiter 1.93); first ice giant without gas giants (Neptune-likes). */
  firstGiantFrost: [1, 2.2] as readonly number[],
  iceGiantFrost: [1.5, 3] as readonly number[],
  /** Planets circle both stars when the stable circumbinary zone begins inside this share of the frost line. */
  circumbinaryFrostFrac: 0.5,
  /** Belts keep this clearance past the nearest planet's aphelion (gravitational clearing by the planet). */
  beltClearance: 1.15,
  /** Rocky planet mass, Earth masses, log-uniform (Kepler super-Earth and sub-Neptune range). */
  rockyMass: [0.05, 8] as readonly number[],
  gasGiantMass: [50, 3000] as readonly number[],
  iceGiantMass: [10, 25] as readonly number[],
  /** Chen & Kipping (2017) mass-radius: R = k M^a by regime, Earth units: [upper mass, k, a]. */
  massRadiusPlanet: [[2.04, 1, 0.279], [132, 0.808, 0.589], [Infinity, 17.74, -0.044]] as readonly (readonly number[])[],
  /** Eccentricity Rayleigh sigma: compact multis vs giants (Van Eylen et al. 2019; Butler et al. 2006). */
  eccSigma: { rocky: 0.04, giant: 0.2 } as const,
  eccMax: 0.6,
  /** Mutual inclination Rayleigh sigma, degrees (Fabrycky et al. 2014). */
  inclSigmaDeg: 1.5,
  inclMaxDeg: 10,
  /** Rocky type by equilibrium temperature (K): molten above lava, Venus-like greenhouse above toxic. */
  rockyTeq: { lava: 900, toxic: 330 } as const,
  /** Smallest rocky planet that keeps a thick atmosphere over billions of years, Earth masses (Zahnle & Catling 2017 "cosmic shoreline"; Mars 0.107 lost most of its own). */
  atmosphereMinMassE: 0.3,

  // ---- moons: astro-moons.md
  /** Prograde moons stay bound inside this fraction of the Hill radius (Domingos et al. 2006). */
  hillStableFrac: 0.49,
  /** Fluid Roche limit coefficient (Roche 1849): d = 2.44 R_p (rho_p / rho_m)^(1/3). */
  rocheCoeff: 2.44,
  /** Regular satellite system mass is ~1e-4 of the giant's mass (Canup & Ward 2006). */
  satelliteMassFrac: 1e-4,
  /** Large regular moons per planet type: [min, max] (Solar System: Jupiter 4, Saturn 7, Uranus 5, Neptune 1+Triton). */
  moonCount: { gas: [2, 6], ice: [1, 5], rocky: [0, 1] } as const,
  /** Chance a rocky planet has a large moon (giant impact origin; Earth is the only rocky case in the Solar System). */
  rockyMoonChance: 0.25,
  /** Mass of a giant-impact moon as a fraction of its planet (Moon/Earth 0.0123). */
  rockyMoonMassFrac: [0.002, 0.02] as readonly number[],
  /** Adjacent moon period ratio (Galilean 2.0, 2.0, 2.3 resonant chain). */
  moonPeriodRatio: [1.7, 2.6] as readonly number[],
  /** Regular moons: near-circular, near-equatorial orbits (Galilean e < 0.01, i < 0.5 deg). */
  moonEccSigma: 0.01,
  moonInclSigmaDeg: 0.5,
  /** Share of the satellite-system mass in each large moon (Ganymede and Titan hold ~40% of theirs). */
  giantMoonShare: [0.1, 0.5] as readonly number[],
  /** First regular moon distance in planet radii (Io 5.9, Mimas 3.1, Miranda 5.1). */
  moonFirstRadii: [3.5, 7] as readonly number[],
  /** Ring span in planet radii, inside the Roche limit (Saturn D-ring 1.11 to A-ring 2.27). */
  ringRadii: [1.11, 2.27] as readonly number[],
  /** Chance of a ring system on a giant (all four Solar System giants have rings). */
  giantRingChance: 0.8,
  /** Sub-moons (ISL-147): a moon can keep a moon of its own only when it is large and orbits far from its planet (Kollmeier &
   *  Raymond 2019). Smallest host-moon radius, km; chance such a moon has one; sub-moon radius, km; first orbit in host-moon radii. */
  subMoonMinRadiusKm: 1000,
  subMoonChance: 0.2,
  subMoonRadiusKm: [3, 20] as readonly number[],
  subMoonFirstRadii: [4, 12] as readonly number[],

  // ---- belts: astro-belts.md
  /** Main belt edges as mean-motion resonances with the innermost giant (inner 4:1, outer 2:1) as period ratios. */
  mainBeltEdges: [4, 2] as readonly number[],
  /** Kirkwood gaps: inner:giant period ratios 3:1, 5:2, 7:3, 2:1 (Kirkwood 1867; Moons & Morbidelli 1995). */
  kirkwoodGaps: [3, 2.5, 7 / 3, 2] as readonly number[],
  /** Gap half-width as a fraction of the gap's semi-major axis (3:1 gap ~2.47-2.53 AU). */
  kirkwoodHalfWidth: 0.012,
  /** Trojan swarms: angular half-extent around L4 / L5 (degrees), radial half-width as a fraction of a (Jupiter Trojans). */
  trojanHalfAngleDeg: 26,
  trojanRadialFrac: 0.03,
  /** Trojan mining patches cluster in the inner part of the swarm (libration amplitudes peak near 10-15 deg: Milani 1993). */
  trojanCoreFrac: 0.6,
  /** Typical free eccentricity of belt objects by belt (main belt mean 0.15, Kuiper classical 0.1, scattered disc 0.5). */
  beltEcc: { main: 0.15, trojan: 0.07, kuiper: 0.1, scattered: 0.5, debris: 0.1, ring: 0 } as const,
  /** Kuiper belt from the 3:2 to the 2:1 resonance with the outermost giant, as period ratios (Neptune: 39.4-47.8 AU). */
  kuiperEdges: [1.5, 2] as readonly number[],
  /** Without giants, a debris disc spans these multiples of max(frost line, outermost planet) (Wyatt 2008; Kuiper-belt analogues). */
  debrisDiscFrac: [1.4, 2.2] as readonly number[],
  /** Scattered disc: perihelia from the outermost giant to this many times its orbit, aphelia out to scatteredOuterAU * M^(1/3). */
  scatteredPeri: [1, 1.25] as readonly number[],
  scatteredOuterAU: 1000,
  /** Chance of a main belt when a giant leaves room for one; chance of a Kuiper belt beyond the outer giant. */
  mainBeltChance: 0.7,
  kuiperChance: 0.85,
  /** Dense mining patches per belt and their angular half-extent (degrees). Families and collisional clumps (Nesvorný 2015). */
  miningPatches: [2, 5] as readonly number[],
  miningPatchHalfAngleDeg: 4,
  /** Share of patches made of the belt's main composition (asteroid families share one parent's composition: Nesvorný 2015). */
  patchMainCompShare: 0.7,
  /** Dwarf planets in a belt [min, max] (Ceres in the main belt; Pluto, Haumea, Makemake, Eris beyond Neptune) and their mass, Earth masses. */
  dwarfPlanets: { main: [0, 1], kuiper: [1, 4] } as const,
  dwarfMass: [1e-4, 3e-3] as readonly number[],
  /** Dwarf planet eccentricity Rayleigh sigma: main belt / Kuiper belt (Ceres 0.08, Pluto 0.25, Makemake 0.16). */
  dwarfEccSigma: { main: 0.06, kuiper: 0.12 } as const,
  /** Long-period comets placed per system [min, max]; perihelion in frost-line units; eccentricity range. */
  comets: [1, 4] as readonly number[],
  cometPeriFrost: [0.15, 1.5] as readonly number[],
  cometEcc: [0.6, 0.97] as readonly number[],
  /** Comet nucleus radius, km (67P 2 km, Hale-Bopp ~30 km). */
  cometRadiusKm: [1, 20] as readonly number[],

  // ---- boundaries: astro-boundaries.md
  /** Solar heliopause distance in AU (Voyager 1: 121.6 AU, Voyager 2: 119 AU). */
  heliopauseSunAU: 120,
  /** Hot-star wind momentum: Pi = hotWind[0] * (L / hotWind[1])^hotWind[2] in solar units (Kudritzki & Puls 2000; Vink et al. 2001). */
  hotWind: [2.5e8, 1e5, 1.8] as readonly number[],
  /** Heliopause may not exceed this share of the gravitational edge (the wind bubble stays inside the star's reach). */
  heliopauseMaxFrac: 0.5,
  /** Outer Oort cloud edge for the Sun, AU: where the Galactic tide strips comets (Oort 1950; Dones et al. 2004). */
  gravEdgeSunAU: 100000,
  /** Planetary zone margin past the outermost planet's aphelion. */
  planetZoneMargin: 1.1,

  // ---- scale and display: astro-scale.md
  /** Bodies are drawn at least this many pixels across at range; the HUD marks them "not to scale". */
  minBodyPx: 6,

  // ---- in-system cruise drive: astro-cruise.md
  /** Cruise speed = cruiseRate * effective distance to the nearest gravity well (km/s per km), capped at cruiseMaxC * c. */
  cruiseRate: 0.45,
  cruiseMaxC: 2000,
  /** Effective well distance divides by (M / M_earth)^cruiseWellExp, so stars slow you from much further out. */
  cruiseWellExp: 1 / 5,
  /** Mass lock: the drive cannot charge within this many km of a station or ship's hull. */
  cruiseMassLockKm: 8,
  /** The drop-out zone of any body you close on that is not your destination: this many km or this many body radii, whichever is larger. */
  cruiseArriveKm: 1500,
  cruiseArriveRadii: 3,
  /** Arrival at the destination: this many km above its surface, inside the docking / orbit range (arena.ts context, 340 gu = 6.8 km). */
  cruiseDockKm: 4,
  /** Speed can rise by at most this factor per second (spool-up) and the drive needs this many seconds to charge. */
  cruiseSpool: 1.6,
  cruiseChargeS: 4,
  /** Hostile contact inside this range (km) forces a drop out and stops the drive charging (interdiction): the arena's
   *  combat bubble, so a fight can be run from (legacy cruise dropped out at 2,200 gu = 44 km). */
  cruiseInterdictKm: 50,
  /** Autopilot keeps this many drop-out radii of clearance from bodies it passes (Elite-style route around planets), and
   *  turns this many radians outward of the tangent when it starts inside that clearance. */
  cruiseAvoidFactor: 1.5,
  cruiseAvoidOutward: 0.3,
  cruiseAvoidHysteresis: 0.8,
  /** Fastest normal-space speed the drive drops to, km/s. */
  cruiseMinKms: 1,

  // ---- stations and wrecks on the real layout: astro-sites.md
  /** Orbital station altitude above a planet's surface, km, log-uniform: low orbit (ISS ~420 km) to geostationary (35,786 km). */
  stationAltKm: [400, 36000] as readonly number[],
  /** Share of derelicts drifting at a planet's L4 / L5 point (debris collects there) rather than on a free orbit of the star. */
  derelictLagrangeShare: 0.5,
  /** Star-orbiting stations with no planet to share an orbit with sit in the habitable zone at this fraction across it. */
  stationHzFrac: [0.3, 0.7] as readonly number[],
  /** Station sizes (ISL-147, Addendum E3): overall diameter in km per size class, and each NPC station type's class. */
  stationSizeKm: { outpost: [0.05, 0.2], standard: [1, 2], large: [5, 10] } as const,
  stationClass: {
    tradehub: 'standard', shipyard: 'large', military: 'standard', research: 'standard', habitat: 'large', fueldepot: 'outpost',
    refinery: 'standard', miningstation: 'standard', pirate: 'standard',
  } as Readonly<Record<string, 'outpost' | 'standard' | 'large'>>,
  /** Size of a derelict hull, km across (a large freighter or warship: 0.2-0.4 km). */
  derelictSizeKm: [0.2, 0.4] as readonly number[],

  // ---- the flight plane, layers, orbital slots and placement: astro-layers.md
  /** Clear space between two structures' orbits, km, on top of both radii (an ISS-style approach ellipsoid is 4 km long). */
  slotClearKm: 25,
  /** A structure keeps out of a moon's (or a planet's) Hill sphere times this factor, so its orbit stays a clean circle. */
  slotHillFactor: 1,
  /** Height between two structure layers, km: more than the largest station is across, so layers never touch. */
  layerKm: 30,
  /** Natural bodies sit fully above or below the flight plane: at least this many radii (the atmosphere shell) plus layerClearKm. */
  bodyClearRadii: 1.08,
  layerClearKm: 0.5,
  /** NPC exclusion zones for player structures: km around an NPC station or gate, and km above a body with an NPC settlement. */
  npcExclusionKm: 100,
  settlementExclusionKm: 1000,
  /** A player structure orbiting a star keeps at least this many stellar radii out (the arena's heat zone is 1.5). */
  placeStarRadii: 10,
  /** A dropped coordinate counts as a body's when it lies inside this share of the body's Hill sphere (the stable prograde zone). */
  placeHillFrac: 0.49,
};

export type AstroKey = keyof typeof ASTRO;

const S = 'docs/research/astro-stars.md', B = 'docs/research/astro-binaries.md', O = 'docs/research/astro-orbits.md',
  MO = 'docs/research/astro-moons.md', BE = 'docs/research/astro-belts.md', BO = 'docs/research/astro-boundaries.md',
  SC = 'docs/research/astro-scale.md', CR = 'docs/research/astro-cruise.md', SI = 'docs/research/astro-sites.md',
  LA = 'docs/research/astro-layers.md';

/** Research note for every generator parameter. */
export const ASTRO_DOCS: Record<AstroKey, string> = {
  imfBreaks: S, imfAlpha: S, starMassRange: S, classMassBounds: S, massLuminosity: S, massRadiusExp: S, sunTeff: S, sunLifetimeGyr: S,
  discAgeGyr: S, giantPhaseFrac: S, neutronStarMinMass: S, blackHoleMinMass: S, blackHole: S, whiteDwarf: S, neutronStar: S, redGiant: S, starColors: S,
  binaryFraction: B, binaryLogPeriod: B, binaryLogPeriodRange: B, binaryMassRatio: B, binaryEccMax: B, binaryCircularDays: B,
  holmanWiegertS: B, holmanWiegertP: B,
  frostLineAU: O, hzSeff: O, teqAt1AU: O, innerPeriodDays: O, innerPeriodDaysM: O, innerMinStellarRadii: O, periodRatio: O, periodRatioMin: O, planetCount: O,
  gasGiantOccurrence: O, iceGiantChance: O, rockyMass: O, gasGiantMass: O, iceGiantMass: O, massRadiusPlanet: O, eccSigma: O, eccMax: O,
  inclSigmaDeg: O, rockyTeq: O, atmosphereMinMassE: O, gasGiantExtra: O, firstGiantFrost: O, iceGiantFrost: O, circumbinaryFrostFrac: O, beltClearance: O, inclMaxDeg: O,
  hillStableFrac: MO, rocheCoeff: MO, satelliteMassFrac: MO, moonCount: MO, rockyMoonChance: MO, rockyMoonMassFrac: MO, moonPeriodRatio: MO, moonFirstRadii: MO,
  ringRadii: MO, giantRingChance: MO, moonEccSigma: MO, moonInclSigmaDeg: MO, giantMoonShare: MO,
  subMoonMinRadiusKm: MO, subMoonChance: MO, subMoonRadiusKm: MO, subMoonFirstRadii: MO,
  mainBeltEdges: BE, kirkwoodGaps: BE, kirkwoodHalfWidth: BE, trojanHalfAngleDeg: BE, trojanRadialFrac: BE, trojanCoreFrac: BE, beltEcc: BE, kuiperEdges: BE, debrisDiscFrac: BE,
  scatteredPeri: BE, scatteredOuterAU: BE, mainBeltChance: BE, kuiperChance: BE, miningPatches: BE, miningPatchHalfAngleDeg: BE, patchMainCompShare: BE, dwarfPlanets: BE, dwarfMass: BE,
  comets: BE, cometPeriFrost: BE, cometEcc: BE, dwarfEccSigma: BE, cometRadiusKm: BE,
  heliopauseSunAU: BO, hotWind: BO, heliopauseMaxFrac: BO, gravEdgeSunAU: BO, planetZoneMargin: BO,
  minBodyPx: SC,
  cruiseRate: CR, cruiseMaxC: CR, cruiseWellExp: CR, cruiseMassLockKm: CR, cruiseArriveKm: CR, cruiseArriveRadii: CR,
  cruiseSpool: CR, cruiseChargeS: CR, cruiseInterdictKm: CR, cruiseAvoidFactor: CR, cruiseAvoidOutward: CR, cruiseAvoidHysteresis: CR, cruiseMinKms: CR,
  cruiseDockKm: CR,
  stationAltKm: SI, derelictLagrangeShare: SI, stationHzFrac: SI, stationSizeKm: SI, stationClass: SI, derelictSizeKm: SI,
  slotClearKm: LA, slotHillFactor: LA, layerKm: LA, bodyClearRadii: LA, layerClearKm: LA, npcExclusionKm: LA, settlementExclusionKm: LA,
  placeStarRadii: LA, placeHillFrac: LA,
};

/** Physical constants (CODATA 2018 / IAU 2012 and 2015 resolutions). Definitions, not tunable; see astro-scale.md. */
export const PHYS = {
  AU_KM: 149597870.7,
  LY_KM: 9460730472580.8,
  C_KMS: 299792.458,
  SUN_RADIUS_KM: 695700,
  EARTH_RADIUS_KM: 6371,
  GM_SUN: 1.32712440018e11,     // km^3 s^-2
  EARTH_MASS_SUN: 3.003489e-6,  // M_earth / M_sun
  DAY_S: 86400,
  YEAR_S: 31557600,             // Julian year
};
