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

## Real sizes (ISL-147, Addendum E3)

Stations and wrecks are built at real sizes. The game unit is fixed at 20 m (`astro-scale.md`), so a 2 km station is 100 gu across.

- `stationSizeKm`: overall diameter by size class.
  - Outpost: 0.05–0.2 km. The ISS is about 0.11 km across its truss; small depots and relay platforms are this size.
  - Standard: 1–2 km. A rotating habitat with a docking hub (the classic "Coriolis" station of space games). Its 1-g spin radius is a few hundred metres at about 2 rpm (Globus & Hall 2017, *NSS Space Settlement Journal*: up to 4 rpm is comfortable).
  - Large: 5–10 km. Orbital shipyards and large habitats: the O'Neill-Glaser "Island One" design at about 0.5 km, and Stanford-torus and Island-Two designs at 1.8 km. A shipyard that builds 300–500 m capital hulls (`ship-classes.md`) needs slips and frames several times their length.
- `stationClass`: the class of each NPC station type.
  - Outpost: fuel depots.
  - Standard: trade hubs, naval bases, research stations, refineries, mining stations and free ports.
  - Large: shipyards and orbital habitats.
- `derelictSizeKm` = 0.2–0.4 km. A dead hull the size of a large freighter or warship.
- Ships keep the drawn-larger hull sizes of ISL-146 (`scaling.md`) for now. Bringing them down to the real class lengths changes every weapon's hit chance, so it belongs with the rebalance (Addendum E12).

## Orbital slots (ISL-147)

Every structure takes a slot: a distinct orbit radius around its parent, in a layer (`astro-layers.md`). Each NPC station still draws its preferred altitude from `stationAltKm`, and takes the free radius nearest that preference. If a world has no free radius below geostationary altitude, the station moves to the world's free L4 or L5 point, and failing that to the habitable zone. Each L4 and L5 point holds one structure: a station or a wreck.
