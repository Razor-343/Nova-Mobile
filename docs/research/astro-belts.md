# Belts: main belt and Kirkwood gaps, Trojans, Kuiper belt, scattered disc, comets, dwarf planets (ISL-63, Addendum C2)

Parameters are in `ASTRO` (`src/content/data/astro.ts`). They are used by `generateRealSystem()`, `beltOf()` and `addDwarfs()` in `src/sim/game/systemGen.ts`. A belt is a **continuous ring**: an inner and an outer radius around the star, with resonance gaps cut out. Trojans are arcs centred on L4 and L5 of a giant's orbit. The renderer draws rocks near the ship and a band on the map from these numbers. Mining fields are dense **patches** inside the ring.

## Resonances

A body whose period is a simple fraction of a giant's sits in a mean-motion resonance. Its semi-major axis is a = a_G (P/P_G)^⅔ (`resonanceInner()` / `resonanceOuter()`).

## Main asteroid belt

- `mainBeltEdges` = 4 and 2, the inner:giant period ratios 4:1 and 2:1. The main belt lies between the 4:1 resonance with Jupiter (2.06 AU) and the 2:1 (3.28 AU), the Hecuba gap (Morbidelli et al. 2002, *Asteroids III*, "Origin and evolution of near-Earth objects"). The inner edge also runs up against the ν6 secular resonance, which is not modelled. A main belt forms only when a gas giant leaves room for one.
- `mainBeltChance` = 0.7. A gas giant leaves a planetesimal belt inside its orbit in most formation models (the Grand Tack and others). Debris discs are seen around about 20% of Sun-like stars at current sensitivity (Montesinos et al. 2016), and faint belts like ours (about 4 × 10⁻⁴ M⊕) would be invisible. 70% is a game-friendly reading.
- `kirkwoodGaps` = 3, 2.5, 7/3 and 2: the 3:1 (2.50 AU), 5:2 (2.82 AU), 7:3 (2.95 AU) and 2:1 (3.28 AU) Kirkwood gaps (Kirkwood 1867; chaos in the resonances clears them: Wisdom 1982; Moons & Morbidelli 1995, *Icarus* 114, 33).
- `kirkwoodHalfWidth` = 0.012 of the gap's semi-major axis. The 3:1 gap spans about 2.47–2.53 AU in proper elements, a half-width of about 0.03 AU = 1.2% (Minor Planet Center a-histogram).

## Trojans

- `trojanHalfAngleDeg` = 26° and `trojanRadialFrac` = 0.03. Jupiter's Trojans librate around L4 and L5 (60° ahead of and behind the planet) with amplitudes up to about 30° in longitude. Their semi-major axes span about 5.05–5.35 AU, roughly ±3% (Milani 1993, *Celest. Mech.* 57, 59; Jewitt et al. 2000). Neptune, Uranus, Mars and Earth have Trojans too, so every giant gets L4 and L5 swarms.
- `trojanCoreFrac` = 0.6. Libration amplitudes cluster around 10–15° (Milani 1993), so mining patches sit in the inner 60% of the swarm.

## Kuiper belt and scattered disc

- `kuiperEdges` = 1.5 and 2, the outer:giant period ratios 3:2 and 2:1. The dense Kuiper belt runs from the 3:2 resonance with Neptune (39.4 AU, the plutinos) to the 2:1 (47.8 AU, the "Kuiper cliff" at about 48–50 AU) (Gladman et al. 2008, *The Solar System Beyond Neptune*; Trujillo & Brown 2001). It sits beyond the outermost giant.
- `kuiperChance` = 0.85. Every well-studied system with a giant has an outer planetesimal reservoir (the Solar System, HR 8799, ε Eridani). The 15% without one covers belts that were stripped.
- `scatteredPeri` = 1–1.25 times the outermost giant's orbit and `scatteredOuterAU` = 1,000 AU × M^⅓. Scattered-disc objects have perihelia near Neptune's orbit, about 30–38 AU, and eccentric orbits reaching hundreds to over 1,000 AU (Eris: q = 38 AU, Q = 98 AU; Sedna-like detached objects beyond) (Gomes et al. 2008; Duncan & Levison 1997, *Science* 276, 1670). The outer edge scales like the Hill radius with M^⅓ (`astro-boundaries.md`).
- `debrisDiscFrac` = 1.4–2.2 times max(frost line, outermost planet aphelion). Systems with no giants still keep a cold planetesimal disc beyond their planets. Debris discs around Sun-like and M stars are seen at tens of AU (Wyatt 2008, *ARA&A* 46, 339; AU Mic's disc at about 35–40 AU, Fomalhaut's ring at 1.4 times its inner planet zone). The Kuiper belt sits at about 1.3–1.6 times Neptune's orbit.
- `beltEcc` gives each belt kind's typical free eccentricity: main 0.15, Trojan 0.07, Kuiper 0.1, scattered 0.5, debris 0.1, ring 0. Main belt proper eccentricities average about 0.15 (Knežević & Milani 2003). Classical Kuiper belt objects are under about 0.1. Scattered-disc objects are about 0.3–0.7.

## Mining patches (dense fields inside the ring)

- `miningPatches` = 2–5 per belt and `miningPatchHalfAngleDeg` = 4°. Real belts are clumpy at game scale. Collisional families (Flora, Vesta, Eos, Koronis: Nesvorný et al. 2015, *Asteroids IV*) and recent breakups make local concentrations, and mining fields are those. Even so, the main belt averages one 1 km object per roughly 10⁶ km³ (about 1 million km between objects), so the band on the map is mostly empty space. Rocks are drawn near the ship only. Patches avoid the Kirkwood gaps. `patchMainCompShare` = 0.7: 70% of patches share the belt's main composition. Families come from one parent body (Nesvorný et al. 2015), and belts have compositional zoning (S types inner, C types outer: Gradie & Tedesco 1982). The rest are mixed.

## Dwarf planets

- `dwarfPlanets`: main belt 0–1, Kuiper belt 1–4. The Solar System has Ceres in the main belt, and Pluto, Haumea, Makemake and Eris beyond Neptune (IAU), with more candidates (Gonggong, Quaoar).
- `dwarfMass` = 10⁻⁴ to 3 × 10⁻³ M⊕ (Ceres 1.6 × 10⁻⁴, Pluto 2.2 × 10⁻³, Eris 2.8 × 10⁻³).
- `dwarfEccSigma`: main 0.06, Kuiper 0.12 (Ceres e = 0.08, Pluto 0.25, Makemake 0.16, Haumea 0.19).

## Comets

- `comets` = 1–4 placeable long-period comets per system. These are the ones currently in the inner system. Many more exist in the Oort cloud (ISL-64).
- `cometPeriFrost` = 0.15–1.5 times the frost line (perihelia of about 0.4–4 AU for the Sun, where comets become active inside the snow line: Meech & Svoreň 2004).
- `cometEcc` = 0.6–0.97. Jupiter-family comets have e of about 0.6. Halley-type and long-period comets run from 0.9 up to nearly 1. The game keeps them below 0.97 so the orbit (and its period) stays bounded and placeable.
- `cometRadiusKm` = 1–20 km nucleus radius (67P/Churyumov–Gerasimenko about 2 km, Halley about 5.5 km, Hale–Bopp about 30 km).
