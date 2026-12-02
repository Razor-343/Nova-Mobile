# Survey value and payout ceilings (ISL-139)

Survey data is valued on the physical size of what is surveyed, not on orbit geometry. Real-layout belt patches carry an orbital
extent as `radius` (up to 1.7e11 km), which the old `180 + radius * 1.2` turned into billions of credits.

- Planets, moons, stars, comets: `180 + 140 * log10(1 + radiusKm / 100)`, capped at 900 cr base. Earth about 430, Jupiter about 580, the Sun about 720. A log curve keeps a gas giant worth about 1.3x an Earth-size world; a linear one would make it 11x.
- Asteroid fields (one dense belt segment): a flat 320 cr per surveyed segment, independent of the belt's orbit or extent.
- Pilot multipliers (probes, scanner, crew, unclaimed system) apply after, and the result is capped at 12,000 cr.
- Contract rewards are capped at 40,000 cr (hull-priced bounties scale with hull cost). Both caps sit under 3x the starter ship's resale value (about 15,600 cr).

Panel sizes use the body's real radius in km (`radiusKm`), a patch's extent as a diameter, and ring span/width from the renderer's ring radii (1.35 to 2.3 planet radii).
