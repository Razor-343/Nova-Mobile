# Galaxy formation: stellar populations, metallicity, star formation and landmarks (ISL-145, Addendum E2)

Code: `src/content/data/formation.ts` (every figure, `FORMATION`), `src/sim/game/formation.ts` (the model), `src/sim/game/galaxyScale.ts` `whereAt` / `populationOf` (where a system stands), `src/sim/game/systemGen.ts` (the star and planets drawn from the population). The galaxy's shape (bulge, bar, four log-spiral arms with density-wave pitch, exponential disc) is ISL-84's model in `galaxyShape.ts`, written up in [galaxy-shape.md](galaxy-shape.md); this note covers what the shape does to the stars.

## The chain

Galactic position → stellar population (thin disc, thick disc, halo, bulge and bar) → the star's age range and metallicity → the star (IMF mass, age, evolution: astro-stars.md) and whether it holds Antecedent gates (jump-gates.md) → its planets (giant-planet occurrence follows metallicity). Every step is a pure function of the galaxy seed, the system's seed and its position, so the galaxy is still generated lazily: only systems someone looks at exist.

Where a system stands is read from the shape the map is drawn with: galactocentric radius (map radius over the disc radius, times `discRadiusKpc`), arm strength (0 between the arms, 1 on a strong arm's crest) and the bar-and-bulge share of the density there. The 1,000,000 and 100,000 galaxies use the barred spiral of galaxyShape.ts; the 600 to 10,000 galaxies their own three-armed disc and a bulge; the 180-system galaxy its three arms.

## Parameters

| Key | Value | Source and use |
|---|---|---|
| `discRadiusKpc` | 15 kpc | Stellar disc radius, estimates 12–16 kpc (Bland-Hawthorn & Gerhard 2016, *ARA&A* 54, 529). The unit the map's radius is converted with. |
| `sunRadiusKpc` | 8.2 kpc | The Sun's galactocentric radius (same; GRAVITY Collaboration 2019: 8.18). The reference radius of the local values below. |
| `scaleLengthKpc` | 2.6 kpc | Thin-disc radial scale length, 2.6 ± 0.5 kpc (Bland-Hawthorn & Gerhard 2016). Disc density falls by e per scale length; the halo's share is measured against it. |
| `thickFrac` | 0.12 | Thick-disc stars per disc star in the solar neighbourhood: 12% (Jurić et al. 2008, *ApJ* 673, 864, with scale heights 300 pc thin, 900 pc thick). The map is the disc seen face-on, so the discs differ by share, age and metallicity, not height. |
| `haloLocalFrac` | 0.005 | Halo share of stars at the Sun: 0.5% (Jurić et al. 2008). |
| `haloSlope` | 3.5 | Halo number density ∝ r^−n with n = 2.3 inside 27 kpc and 4.6 outside (Deason, Belokurov & Evans 2011, *MNRAS* 416, 2903); 3.5 is the single slope through that break. |
| `haloCoreKpc` | 1 kpc | Inside 1 kpc the bulge dominates (Bland-Hawthorn & Gerhard 2016); the halo law is not carried further in. |
| `fehGradient` | −0.06 dex/kpc | Thin-disc radial metallicity gradient from Cepheids, −0.06 dex/kpc (Genovali et al. 2014, *A&A* 566, A37; Luck & Lambert 2011, *AJ* 142, 136). |
| `fehSun` | −0.05 dex | Mean thin-disc [Fe/H] near the Sun, −0.05 to −0.1 (Casagrande et al. 2011, *A&A* 530, A138, Geneva-Copenhagen Survey). |
| `fehScatter` | 0.2 dex | Scatter at fixed radius, about 0.2 dex (same). |
| `fehThick` | −0.5 dex | Mean thick-disc [Fe/H] (Bensby, Feltzing & Oey 2014, *A&A* 562, A71). |
| `fehHalo` | −1.5 dex | Mean inner-halo [Fe/H] (Ivezić et al. 2008, *ApJ* 684, 287). |
| `fehBulge` | 0 dex | Bulge metallicity distribution peaks near solar with a wide spread (Zoccali et al. 2008, *A&A* 486, 177). |
| `fehWideScatter` | 0.4 dex | Halo and bulge both span more than a dex (same sources). |
| `fehRange` | −2.5 to +0.5 | The most metal-poor field stars to the most metal-rich bulge stars kept in the generator. |
| `thinAge` | 0–10 Gyr | Thin-disc stars form at a near-constant rate over the disc's life (Snaith et al. 2015, *A&A* 578, A87; Haywood 2016); matches `ASTRO.discAgeGyr`. |
| `thickAge` | 8–12 Gyr | Thick disc ages (Haywood et al. 2013, *A&A* 560, A109). |
| `haloAge` | 11–13 Gyr | Halo ages (Kalirai 2012, *Nature* 486, 90). |
| `bulgeAge` | 8–12 Gyr | Bulge ages, mostly old (Clarkson et al. 2008, *ApJ* 684, 1110). |
| `youngAgeGyr` | 0.1 Gyr | "Young": born within about an arm-crossing time; OB associations and embedded clusters dissolve in tens of Myr (Lada & Lada 2003, *ARA&A* 41, 57). |
| `youngShare` | 0.4% between arms, 4% on a crest | Share of thin-disc stars drawn young. The arm/inter-arm star-formation contrast is 3–10 (Elmegreen 2011; Foyle et al. 2010); 10 at a strong crest, linear in arm strength. Young stars are therefore concentrated on the arms, and OB stars with them. |
| `giantFehExp` | 2 | Giant-planet occurrence ∝ 10^(2 [Fe/H]) (Fischer & Valenti 2005, *ApJ* 622, 1102); Johnson et al. 2010 (*PASP* 122, 905) find 1.2 when stellar mass is fitted jointly. |
| `giantFehClamp` | 0.05–4 × solar | The surveys sample −0.5 to +0.5 dex, so the power law is not extrapolated without bound. |
| `globularClusters` | 157 | Milky Way globular clusters (Harris 1996, 2010 edition). |
| `milkyWaySystems` | 1,000,000 | The game size that stands for the Milky Way: other sizes get clusters in proportion to their stars (16 at 100,000, at least one at any size). |
| `clusterRadiusKpc` | 0.5–40 kpc | Most clusters lie within 20 kpc of the centre, a few far out in the halo (Harris 2010). |
| `clusterSlope` | 3.5 | Cluster number density ∝ r^−3.5 outside the core, the law of the halo's field stars (Harris 2001). |
| `clusterMass` | 10⁴–10⁶ M☉ | Log-uniform; the luminosity function peaks near 2×10⁵ M☉ (Harris 1996). |
| `smbhMass` | 4.15×10⁶ M☉ | Sgr A* (GRAVITY Collaboration 2019, *A&A* 625, L10; Ghez et al. 2008: 4.1×10⁶). |

## How a population is drawn

For a system at radius r with bar-and-bulge share c and arm strength a: with probability c it is a bulge star; otherwise it is a halo star with the halo's share against the disc at r (local share carried out by the halo's power law against the disc's exponential); otherwise a disc star, thick with probability `thickFrac`. Its [Fe/H] is the population's mean (the thin disc's from the gradient) plus a Gaussian scatter, clamped to `fehRange`. Its age range is the population's; a thin-disc star is young (0 to `youngAgeGyr`) with the arm-dependent `youngShare`. Measured in `tests/formation/model.test.ts`: at the Sun about 88% thin, 12% thick and 0.5% halo; at the centre about 90% bulge.

## The star mix

The star is drawn from the Kroupa (2001) IMF and evolved with the population's age (astro-stars.md). Measured over 20,000 systems at the Sun's radius: 79% red dwarfs (M), 9% K, 2.4% G, 1.7% F, 0.4% A and B, 6% white dwarfs, 0.5% neutron stars, 0.08% black holes, 0.25% giants. The black holes come from progenitors above `ASTRO.blackHoleMinMass` (astro-stars.md), so they stay rarer than neutron stars, as observed. Multiplicity rises with mass as measured (`ASTRO.binaryFraction`: Raghavan et al. 2010; Duchêne & Kraus 2013); tested in model.test.ts.

## Planets and metallicity

The generator's giant-planet chance (astro-orbits.md, `gasGiantOccurrence`) is multiplied by 10^(`giantFehExp` × [Fe/H]), clamped to `giantFehClamp`. A metal-rich inner-disc star is up to four times as likely to have a gas giant as the Sun; a halo star almost never has one. This is why the inner disc is rich in gas giants (and fuel scooping) and the halo and outer disc are poor.

## Landmarks

The halo's globular clusters (`globularClusters`, in proportion to the galaxy's size) and the central black hole (`smbhMass`) are placed by these laws and drawn on the galaxy map (panels.ts, `mapLandmarks`). They are the first of the galaxy's larger mysteries: ancient, metal-poor, far from the lanes. The interstellar drive reaches them.

## Old games

Games started before ISL-145 (saves before v15) keep the stars they were made with: drawn with no population, so every system's bodies and their ids stay put. Their lanes move onto the gate network (jump-gates.md), which is built from the same rules on their stars.
