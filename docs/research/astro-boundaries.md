# System boundaries: planetary zone, heliopause, gravitational edge (ISL-63, Addendum C2)

Each system has three edges set by its stars' mass and luminosity. They are computed in `generateRealSystem()` and `heliopause()` / `gravitationalEdge()` (`src/sim/game/astro.ts`), and exposed as `RealSystem.bounds` for the HUD and ISL-64. `zoneAt()` tells the HUD which zone a point is in: **planetary**, **heliosphere** (past the planets, inside the heliopause), **Oort** (past the heliopause, inside the gravitational edge) or **interstellar**.

## Planetary zone

- `planetZoneMargin` = 1.1. The planetary zone ends 10% past the outermost planet's aphelion. With no planets it falls back to the frost line, where planets would have formed. A companion star further out sits beyond it. In the Solar System this gives about 33 AU (Neptune at 30.3 AU aphelion).

## Heliopause

- `heliopauseSunAU` = 120 AU. Voyager 1 crossed the heliopause at 121.6 AU (August 2012) and Voyager 2 at 119 AU (November 2018) (Stone et al. 2013, *Science* 341, 150; Stone et al. 2019, *Nature Astronomy* 3, 1013).
- Scaling: the heliopause stands where the stellar wind's ram pressure (Ṁ v / 4πr²) balances the interstellar pressure, so r ∝ √(Ṁ v) at fixed interstellar conditions (Parker 1961; Holzer 1989). For cool stars (coronal winds) the mass-loss rate per unit surface area is near solar for moderately active stars (Wood et al. 2005, *ApJ* 628, L143, astrospheric Lyα absorption), so Ṁv scales with R². Check: a 0.3 R☉ red dwarf gives about 36 AU. Wood et al. infer comparable astrospheres for nearby K/M dwarfs (for example ε Eri at about 30 times the solar mass-loss rate is larger; Proxima's is smaller).
- `hotWind` = 2.5 × 10⁸, 10⁵ L☉ and 1.8. Hot stars drive winds by radiation pressure on lines. The wind momentum is Ṁ v ≈ 2.5 × 10⁸ (Ṁv)☉ × (L / 10⁵ L☉)^1.8. An O star of 10⁵ L☉ loses about 10⁻⁶ M☉/yr at 2,000 km/s, against the Sun's 2 × 10⁻¹⁴ M☉/yr at 400 km/s. The slope follows the wind-momentum–luminosity relation (Kudritzki & Puls 2000, *ARA&A* 38, 613: Ṁ v∞ √R ∝ L^(1/α′), with 1/α′ ≈ 1.5–1.9; Vink et al. 2001, *A&A* 369, 574). The game uses whichever of the cool and hot laws is larger. A B star of 10³ L☉ gets about 30,000 AU, as wind-blown bubbles around B stars reach parsec scales.
- `heliopauseMaxFrac` = 0.5. The game keeps the heliopause inside half the gravitational edge. Real O-star bubbles (10–30 pc) outgrow their stars' gravitational reach, and that would make the zone order meaningless. Only O and early-B systems reach the cap.

## Gravitational edge

- `gravEdgeSunAU` = 100,000 AU (about 1.6 ly). The outer Oort cloud thins out at about 10⁵ AU, where the Galactic tide and passing stars strip comets (Oort 1950, *BAN* 11, 91; Dones et al. 2004, *Comets II*; Heisler & Tremaine 1986). The formal tidal (Jacobi) radius against the Galactic potential is larger, about 1–1.4 pc (Chebotarev 1964: 230,000 AU), but bound orbits there do not survive. Addendum C2 asks for "roughly 1–2 ly for the Sun", and 1.6 ly is within that range.
- Scaling: the Hill/Jacobi radius against a fixed external tide scales as r ∝ M^⅓ (r_J = (GM / 4A(A−B))^⅓ for the Galactic tide with Oort constants A and B). A binary uses its total mass. Check: a 0.2 M☉ red dwarf gives about 58,000 AU, and a 20 M☉ star about 270,000 AU. The galaxy measures (statistical test) a gravitational-edge median of about 60,000 AU, because most stars are M dwarfs.

## Hill spheres of planets

These are planet-scale gravitational edges, used for moon placement (`astro-moons.md`): r_H = a(1−e) (m/3M)^⅓ (Hamilton & Burns 1992, *Icarus* 96, 43).
