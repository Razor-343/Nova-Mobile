# Moons, rings and Hill spheres (ISL-63, Addendum C2)

Parameters are in `ASTRO` (`src/content/data/astro.ts`). They are used by `addMoons()` in `src/sim/game/systemGen.ts`, and `hillRadius()` / `rocheLimit()` in `src/sim/game/astro.ts`.

## Where moons can be

- The Hill radius is r_H = a(1−e) (m / 3M)^⅓, the sphere where the planet's gravity beats the star's (Hill 1878; Hamilton & Burns 1992). Earth's is about 1.5 million km. Jupiter's is about 53 million km.
- `hillStableFrac` = 0.49. Prograde moons stay bound out to about 0.49 r_H, and retrograde ones to about 0.93 r_H (Domingos, Winter & Yokoyama 2006, *MNRAS* 373, 1227: a_crit ≈ 0.4895 r_H (1 − 1.0305 e_moon) for prograde orbits). The generator places no moon beyond this. Our Moon sits at 0.26 r_H.
- `rocheCoeff` = 2.44. The fluid Roche limit is d = 2.44 R_p (ρ_p / ρ_m)^⅓ (Roche 1849). Inside it, tides tear a moon apart, which is where rings live. Saturn's main rings end at 2.27 R_S, inside its limit of about 2.4 R_S for icy bodies.

## How many moons, and how big

- `satelliteMassFrac` = 10⁻⁴. The regular satellite systems of Jupiter, Saturn and Uranus each hold about 10⁻⁴ of their planet's mass (Canup & Ward 2006, *Nature* 441, 834). The ratios are Jupiter 2.1 × 10⁻⁴, Saturn 2.5 × 10⁻⁴ and Uranus 1.0 × 10⁻⁴.
- `giantMoonShare` = 0.1–0.5 of that mass in each large moon. Ganymede holds about 37% of the Galilean mass, and Titan about 96% of Saturn's satellite mass (a capped outlier).
- `moonCount`: gas giant 2–6, ice giant 1–5 and rocky 0–1 large moons. These are large regular moons only (Jupiter 4, Saturn 7 with radius over 200 km, Uranus 5, Neptune 1 captured Triton). Small irregular moons are not placeable sites.
- `rockyMoonChance` = 0.25. Large moons of rocky planets form in giant impacts. Earth's Moon is the Solar System's only case among the terrestrial planets. Simulations give large-moon formation in about 1 in 4 to 1 in 12 terrestrial planets (Elser, Moore & Stadel 2011, *Icarus* 214, 357: about 1 in 12 for Earth-mass-like moons, higher counting smaller ones). The game rounds up to 1 in 4 so rocky systems have some moons.
- `rockyMoonMassFrac` = 0.002–0.02 of the planet's mass (the Moon is 0.0123 of Earth).

## Orbits of moons

- `moonFirstRadii` = 3.5–7 planet radii for the innermost large moon (Io at 5.9 R_J, Mimas at 3.1 R_S, Miranda at 5.1 R_U, the Moon at 60 R⊕ after tidal migration). Starting at 3.5 keeps moons outside the Roche limit and the rings.
- `moonPeriodRatio` = 1.7–2.6 between neighbours. The Galilean moons sit in a 1:2:4 Laplace chain (ratios 2.0, 2.0, 2.3). Saturn's mid-size moons have ratios of about 1.4–2.0, and Uranus's of about 1.5–2.5.
- `moonEccSigma` = 0.01 and `moonInclSigmaDeg` = 0.5°. Regular moons have near-circular, near-equatorial orbits (Io e = 0.004, Europa 0.009, Titan 0.029; inclinations under 0.5°).
- Moon periods use Kepler III around the planet's mass, for example about 1.77 days for an Io-like orbit around a Jupiter.

## Rings

- `ringRadii` = 1.11–2.27 planet radii, from the inner edge of Saturn's D ring to the outer edge of its A ring, inside the Roche limit.
- `giantRingChance` = 0.8. All four Solar System giants have rings. Most are faint, and Saturn's are the bright exception. Rings may be transient (Saturn's are perhaps 100–400 Myr old: Iess et al. 2019). The game gives 80% of giants rings, drawn as a ring belt (`astro-belts.md`).

## Sub-moons (ISL-147)

A moon can, in principle, keep a moon of its own. Kollmeier & Raymond (2019, "Can moons have moons?", *MNRAS* 483, L80) found that tides from the host moon and the planet remove a sub-moon from most orbits, but small sub-moons (about 10–20 km across) survive for the age of the Solar System around large moons (about 1,000 km or more in radius) that orbit far from their planet. Of the Solar System's moons, Callisto, Titan, Iapetus and Earth's Moon could host one; none is known to.

- `subMoonMinRadiusKm` = 1,000. Only a moon at least this large can hold a sub-moon (Kollmeier & Raymond's lower bound for long-lived sub-moons).
- `subMoonChance` = 0.2. The chance that a large enough moon has one. None is known, so this is a game choice: rare enough to be a discovery, common enough to find across a sector.
- `subMoonRadiusKm` = 3–20 km. The sizes that survive tidal decay in their models.
- `subMoonFirstRadii` = 4–12 host-moon radii. The sub-moon's orbit starts this far out. It must also lie inside `hillStableFrac` of the host moon's own Hill sphere around its planet (the same prograde stability limit as for moons, Domingos et al. 2006); a moon too close to its planet has no room and keeps none.
- A sub-moon has the host moon's density, and its period comes from Kepler III around the host moon's mass. Sub-moons are generated after every other body from their own random stream, and their ids are structural (`<moon id>s0`), so adding them moves nothing that existed before.
