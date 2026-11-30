# Stations and wrecks on the real layout (ISL-63 switch-over)

`src/sim/game/realSites.ts` lays the inhabited galaxy over a real system. It uses the same rules as the legacy layout for *which* settlements, stations and derelicts a system has (faction, tech level, danger and capital status decide; see `galaxy.ts` `generateDetail`). That keeps the campaign, missions, the tutorial and ISL-61's expedition places working the same way on both layouts. This note covers *where* they go.

## Orbital stations

- `stationAltKm` = [400, 36,000] km, log-uniform altitude above the planet's surface. Real crewed and serviced stations span low Earth orbit (ISS at about 420 km; Tiangong at about 390 km) to geostationary orbit (35,786 km above the equator, where communications and refuelling platforms sit). A log-uniform draw puts as many stations in LEO as near GEO, which matches how both bands are used. The station's orbit is circular, with its period from Kepler III using the planet's mass (`astro.ts periodS`), so a LEO station around an Earth-mass world laps it in about 90 minutes.
- Stations that the legacy rules place "around the star" (the shipyard of a pirate capital, the Drift's mining stations) share the main world's orbit at its L4 or L5 point, 60° ahead of or behind it. Those points are stable when the planet is under about 1/25 of the star's mass (Gascheau's criterion; `astro-orbits.md`). They are where trojan asteroids and, in real mission plans, depots and observatories collect.
- `stationHzFrac` = [0.3, 0.7]. With no planet to share an orbit with, a star-orbiting station sits that fraction of the way across the habitable zone (`astro-orbits.md`). That is where a crewed station would be warm enough to run without heavy heating or shielding from the star.

## Derelicts

- `derelictLagrangeShare` = 0.5. Half of all wrecks drift at a planet's L4 or L5 point. Those points trap debris and dust: Earth's trojan 2010 TK7 and the dust clouds Kordylewski reported at the Earth–Moon L4 and L5 points are examples. The other half drift on a free circular orbit of the star, log-uniform between the innermost planet and the edge of the planetary zone. Which systems have wrecks, and how many, follows the legacy danger rule.

## Sources

- NASA, *International Space Station facts and figures* (orbit about 400–420 km).
- Clarke, A. C. (1945), "Extra-terrestrial relays", *Wireless World* 51, 305 (geostationary orbit, 35,786 km).
- Gascheau, G. (1843), *Comptes Rendus* 16, 393 (stability of L4 and L5 for mass ratios under about 1/25).
- Connors, M., Wiegert, P. & Veillet, C. (2011), "Earth's Trojan asteroid", *Nature* 475, 481 (2010 TK7).
- Slíz-Balogh, J., Barta, A. & Horváth, G. (2018), *MNRAS* 480, 5550 (Kordylewski dust clouds at the Earth–Moon L5 point).
