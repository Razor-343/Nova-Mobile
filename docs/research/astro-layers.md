# The flight plane, layers, orbital slots and placement (ISL-147, Addendum E3)

The owner asked for real sizes and real orbits, with nothing clipping through anything else, ships flying in one flat plane over or under other objects, and player stations placeable anywhere that NPC infrastructure does not already crowd. This note covers the rules and figures in `src/sim/game/layers.ts`, `orbitSlots.ts`, `placement.ts` and `navPoints.ts`.

## The flight plane and layers

Ships fly in one plane, as in every top-down space game. The plane is level with the body the ship is flying near (the co-moving frame body, ISL-63). That keeps the body, its stations and its traffic in reach.

Every body has a true height, from its tilted orbit (inclination and line of nodes, `astro-orbits.md`). Every body also has a layer:

- **Natural bodies** (stars, planets, moons, sub-moons, comets) are never in the plane. Each sits at its true height above or below the frame body. If it would cut the plane, it is pushed clear until its top or bottom is `bodyClearRadii` radii plus `layerClearKm` from the plane. The frame body itself sits just below.
  - `bodyClearRadii` = 1.08 covers a thin atmosphere shell (Earth's atmosphere is about 1.6% of its radius up to 100 km; the game's planet shells extend to 1.07 radii).
  - `layerClearKm` = 0.5 km is a hull's clearance above the top of the shell.

  Ships therefore pass over or under every natural body, never through one.
- **Structures** (stations, wrecks) sit in the layer their slot gives them. Layers are `layerKm` = 30 km apart. That is three times the largest station (`stationSizeKm` large, 10 km), so structures in different layers can never touch. Layer 0 is the flight plane, and only layer-0 structures are solid to ships. A hull that runs into one is stopped at its surface.

## Orbital slots

A circle of radius r keeps at least |R − r| from any point at distance R from its centre. So if a structure's orbit radius stays out of the band of distances a neighbour's path covers, plus both sizes and a clearance, the two cannot touch, whatever their phases. Slots are chosen from these bands, never by simulating time. ISL-147's test checks the result in true 3D over a full period of every structure in 10,000 systems.

- `slotClearKm` = 25 km between two structures' orbits, on top of both radii. NASA's ISS approach ellipsoid is 4 × 2 × 2 km, and its keep-out sphere is 200 m (NASA, *ISS Flight Rules*: visiting vehicle approach corridor). 25 km keeps two stations' approach and departure lanes well apart, and is half the game's 50 km combat bubble (`cruiseInterdictKm`).
- `slotHillFactor` = 1. A structure keeps out of each natural neighbour's whole Hill sphere (and its radius and the clearance), so another body's gravity does not tug its circular orbit out of shape. The Hill sphere is where a body's gravity dominates its parent's (`astro-moons.md`).
- Rings close their span plus the clearance: a station inside a ring plane would be ground away.
- Comets cross everyone's orbits on long ellipses. A circle is clear of a comet when the comet passes the circle's radius well above or below the plane: at least twice the clearance plus both sizes.
- Around a P-type binary, structures orbit the barycentre outside both stars' swing plus `placeStarRadii` stellar radii. Around an S-type primary, they stay inside the Holman-Wiegert stability limit (`astro-binaries.md`).

## Placing player structures

A point picked on the 3D map becomes an orbit on rails: a circle around the body whose stable zone holds the point, at the radius and angle the point has now. The orbit is checked as a slot, and then against the NPC exclusion zones. Warehouses and gates are station modules, so they are placed with their station.

- `placeHillFrac` = 0.49. A point counts as a body's when it lies inside this share of the body's Hill sphere. This is the prograde stability limit, the same as `hillStableFrac` (Domingos et al. 2006); further out, an orbit around the body is not stable and the point is treated as an orbit of the star.
- `npcExclusionKm` = 100 km around every NPC station and Antecedent gate. That is twice the combat bubble, so a player station is never inside an NPC station's defence zone or a gate's traffic lane. (Elite Dangerous's station no-fire zone is about 7.5 km; this game's stations are larger and its weapons longer-ranged.)
- `settlementExclusionKm` = 1,000 km above a body with an NPC city or colony. This covers the low-orbit traffic band over the settlement: ISS-like orbits sit 400 km up, and a busy port's parking and transfer orbits extend further.
- `placeStarRadii` = 10 stellar radii from a star. The arena's star-heat damage reaches 1.5 radii; ten radii (about 0.05 AU for the Sun) keeps a station's radiators working.
- Caps (owner decision E15.5): at most 2 player stations and 2 outposts per body, the star included, inside the galaxy-wide totals of 8 and 16 (`BASE_LIMITS`, `bases.ts`).

## Coordinates and belt entries

A coordinate picked for navigation rides the same kind of orbit: around the body whose zone holds it, or with the belt's own material when it lies in a belt or ring, so the point stays in the belt. A point in a Trojan swarm keeps its bearing from the giant. Each belt and ring has one named entry point: mid-belt, clear of resonance gaps, at an angle hashed from the belt's id, or the centre of a Trojan swarm.

## Sources

- NASA, *ISS Flight Rules*, visiting vehicle approach ellipsoid (4 × 2 × 2 km) and keep-out sphere (200 m).
- Domingos, R. C., Winter, O. C. & Yokoyama, T. (2006), *MNRAS* 373, 1227 (stable prograde orbits to 0.49 Hill radii).
- Holman, M. J. & Wiegert, P. A. (1999), *AJ* 117, 621 (planet stability in binaries).
- Kollmeier, J. A. & Raymond, S. N. (2019), *MNRAS* 483, L80 (sub-moons).
