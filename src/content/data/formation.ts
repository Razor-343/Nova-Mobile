// Galaxy formation model (Addendum E2, ISL-145): which stellar population a position in the galaxy belongs to, how old and how
// metal-rich its stars are, and the landmarks a Milky Way-type galaxy carries (globular clusters, the central black hole).
// Every value comes from a published source written up in docs/research/galaxy-formation.md; FORMATION_DOCS names the note for each
// key (the type makes a missing entry a compile error) and tests/content/formation.test.ts fails if the note does not name the key.
// The model (src/sim/game/formation.ts) reads these and inlines no figures.

export const FORMATION = {
  // ---- geometry, kpc (galactocentric)
  /** Radius of the stellar disc and the Sun's galactocentric radius: the galaxyShape.ts proportions (Bland-Hawthorn & Gerhard 2016). */
  discRadiusKpc: 15,
  sunRadiusKpc: 8.2,
  /** Radial scale length of the disc (Bland-Hawthorn & Gerhard 2016: 2.6 kpc): disc density falls by e every scale length outward. */
  scaleLengthKpc: 2.6,
  /** Thick-disc share of disc stars in the solar neighbourhood (Jurić et al. 2008: 12%, with scale heights of 300 pc thin and 900 pc thick).
   *  The map is the disc seen face-on, so the two discs differ here by share, age and metallicity, not by height. */
  thickFrac: 0.12,
  /** Halo share of stars at the Sun (Jurić et al. 2008: 0.5%) and the power-law slope of halo density with radius (Deason et al. 2011: 2.3-3.5 inside 27 kpc). */
  haloLocalFrac: 0.005,
  haloSlope: 3.5,
  /** Inner edge of the halo power law, kpc: inside it the bulge dominates (Bland-Hawthorn & Gerhard 2016). */
  haloCoreKpc: 1,

  // ---- metallicity [Fe/H], dex
  /** Radial metallicity gradient of the thin disc (Genovali et al. 2014, Cepheids: -0.06 dex/kpc; Luck & Lambert 2011). */
  fehGradient: -0.06,
  /** Thin-disc [Fe/H] at the Sun's radius and the scatter at fixed radius (Casagrande et al. 2011, GCS: mean ~ -0.05, sigma ~ 0.2). */
  fehSun: -0.05,
  fehScatter: 0.2,
  /** Mean [Fe/H] of the thick disc, halo and bulge (Bensby et al. 2014: -0.5; Ivezić et al. 2008: halo -1.5; Zoccali et al. 2008: bulge ~0 with a wide spread). */
  fehThick: -0.5,
  fehHalo: -1.5,
  fehBulge: 0,
  /** Scatter of the halo and bulge (both span well over a dex: Ivezić et al. 2008, Zoccali et al. 2008). */
  fehWideScatter: 0.4,
  /** Range kept: the most metal-poor field stars to the most metal-rich bulge stars. */
  fehRange: [-2.5, 0.5] as readonly number[],

  // ---- ages, Gyr
  /** Thin-disc stars form at a near-constant rate over this span (Snaith et al. 2015; Haywood 2016): matches ASTRO.discAgeGyr. */
  thinAge: [0, 10] as readonly number[],
  /** Thick disc, halo and bulge: old populations (Haywood et al. 2013: 8-12; Kalirai 2012: halo 11-13; Clarkson et al. 2008: bulge ~10). */
  thickAge: [8, 12] as readonly number[],
  haloAge: [11, 13] as readonly number[],
  bulgeAge: [8, 12] as readonly number[],
  /** Star formation in the spiral arms: stars younger than youngAgeGyr (an arm-crossing time: OB associations dissolve in tens of Myr, Lada & Lada 2003)
   *  make up youngShare[0] of the thin disc between the arms and youngShare[1] on an arm's crest (arm/inter-arm SFR contrast ~3-10: Elmegreen 2011). */
  youngAgeGyr: 0.1,
  youngShare: [0.004, 0.04] as readonly number[],

  // ---- planets
  /** Giant-planet occurrence scales as 10^(giantFehExp * [Fe/H]) (Fischer & Valenti 2005: 2.0; Johnson et al. 2010: 1.2 jointly with mass). */
  giantFehExp: 2,
  /** The multiple of the solar-metallicity rate is kept inside this range: the surveys sample [Fe/H] -0.5 to +0.5, so the power law is not extrapolated without bound. */
  giantFehClamp: [0.05, 4] as readonly number[],

  // ---- landmarks
  /** Globular clusters of a Milky Way-sized galaxy (Harris 1996, 2010 edition: 157); a smaller galaxy has fewer in proportion to its stars. */
  globularClusters: 157,
  /** The game's galaxy size that stands for the Milky Way (the 1,000,000-system galaxy): other sizes get clusters in proportion to their stars. */
  milkyWaySystems: 1_000_000,
  /** Galactocentric radius range of the clusters, kpc (Harris 2010: most within 20 kpc; the halo reaches past 100), and the slope of their
   *  number density with radius (Harris 2001: n(r) ∝ r^-3.5 outside the core, the same law as the halo's field stars). */
  clusterRadiusKpc: [0.5, 40] as readonly number[],
  clusterSlope: 3.5,
  /** Cluster masses, solar masses, drawn log-uniform over this range (Harris 1996: luminosity-function peak near 2e5). */
  clusterMass: [1e4, 1e6] as readonly number[],
  /** Central supermassive black hole, solar masses (GRAVITY Collaboration 2019: 4.15e6; Ghez et al. 2008: 4.1e6). */
  smbhMass: 4.15e6,
};

export type FormationKey = keyof typeof FORMATION;
const F = 'docs/research/galaxy-formation.md';
/** Research note for every formation parameter. */
export const FORMATION_DOCS: Record<FormationKey, string> = Object.fromEntries(Object.keys(FORMATION).map(k => [k, F])) as Record<FormationKey, string>;
