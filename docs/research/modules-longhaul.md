# Long-haul modules (ISL-64, Addendum C3)

Parts for sub-light interstellar flight. Stats: `lhAccel` is the drive's acceleration in g (multiplied by the hull's mass factor), `lhBeta` its top speed as a fraction of c, `lhFlow` the reaction mass (fuel) a year of thrust burns. `lhBrake` is the share of the braking burn a magsail saves, `lhCryo` the cryosleep berths, `lhLife` the person-years of closed-loop life support, and `fuel` the reaction-mass tank. Every module id is named in backticks under its family. Real analogues appear only here and in each module's `ref`; in-game names are original.

**Honesty about speeds.** No drive built or designed to a mature level reaches the accelerations here. The values are gameplay-scaled so that a 5 ly trip at the Mk II torch's 0.8 g takes years of game time and months of real time (the owner's target in Addendum C3/D1, 5 ly at 1 g = 6.6 galaxy years = about 100 real days at the default 24:1 clock). Where a game value goes beyond the analogue, the analogue's own figure is given so the gap is visible.

## Pulse-Unit Drive (family `orionpulse`)
Real analogue: Project Orion nuclear pulse propulsion (General Atomics, 1958-65; Dyson, "Interstellar Transport", *Physics Today* 21(10), 41, 1968).

A pusher plate takes the impact of fission (or later fusion) pulse units detonated behind it. Dyson's interstellar Orion was a 400,000 t ship reaching about 3.3% of c (about 130 years to Alpha Centauri). It is the only drive concept in this list that could be built from 1960s technology, which is why it is the cheap, heavy, slow tier.

Game use: Slot C. Marks (balance figures, not derived from the analogue):
- `orionpulse1` Pulse-Unit Drive I: 0.3 g, top speed 0.04 c, 9 fuel per ship-year.
- `orionpulse2` Pulse-Unit Drive II: 0.5 g, top speed 0.07 c, 8 fuel per ship-year.
- `orionpulse3` Pulse-Unit Drive III: 0.7 g, top speed 0.1 c, 7 fuel per ship-year. Above Dyson's 0.033 c, near the advanced fusion-pulse variants.

## Fusion Torch (family `fusiontorch`)
Real analogue: Project Daedalus (British Interplanetary Society, 1973-78; Bond and Martin, *JBIS* 31, S5, 1978).

Daedalus was an unmanned two-stage fusion rocket of about 54,000 t burning deuterium and helium-3 pellets, cruising at 12% of c to Barnard's Star (5.9 ly) in about 50 years. Exhaust speed was about 10,000 km/s (3.3% of c). It never reached anything like 1 g: the first stage accelerated at about 0.03 g for years.

Game use: Slot C. Marks (balance figures, not derived from the analogue):
- `fusiontorch1` Fusion Torch I: 0.4 g, top speed 0.12 c (Daedalus's cruise speed), 6 fuel per ship-year.
- `fusiontorch2` Fusion Torch II: 0.8 g, top speed 0.4 c, 5 fuel per ship-year. Beyond Daedalus in both figures.
- `fusiontorch3` Fusion Torch III: 1.2 g, top speed 0.7 c, 4 fuel per ship-year. Speculative: it needs exhaust speeds near 0.3 c.

## Interstellar Ramscoop (family `bussard`)
Real analogue: Bussard interstellar ramjet (R. W. Bussard, "Galactic matter and interstellar flight", *Astronautica Acta* 6, 179, 1960).

A magnetic funnel collects interstellar hydrogen and feeds it to a fusion engine, so the ship carries no reaction mass. Later analysis (Fishback 1969; Whitmire 1975; Zubrin 1990s) found that the drag of the scoop and the proton-proton fusion rate make the original design marginal or net-braking. The game keeps the idea as a rare, late and weak drive.

Game use: Slot C, size 3 only, tech 5 (rare).
- `bussard3` Interstellar Ramscoop: 0.3 g, top speed 0.9 c, no fuel use.

## Braking Magsail (family `magbrake`)
Real analogue: magnetic sail (R. Zubrin and D. Andrews, "Magnetic sails and interplanetary travel", *J. Spacecraft and Rockets* 28, 197, 1991), and mini-magnetospheric plasma propulsion (Winglee, Slough, Ziemba, Goodson, *J. Geophys. Res.* 105, 21067, 2000).

A superconducting loop deflects the interstellar plasma and decelerates the ship without reaction mass. Zubrin and Andrews showed it works best as a brake from interstellar speed.

Game use: Slot U. Saves a share of the fuel spent in the braking half of the trip.
- `magbrake1` Braking Magsail I: saves 30% of the braking fuel.
- `magbrake2` Braking Magsail II: saves 50%.
- `magbrake3` Braking Magsail III: saves 70%.

## Reaction-Mass Tank (family `rmtank`)
Real analogue: the Space Shuttle External Tank (about 720 t of propellant) and Centaur stainless balloon tanks (a pressure-stabilised thin-wall design).

An interstellar flight is mostly propellant. The relativistic rocket equation (m0/m1 = exp(dphi/ve) for a rapidity change dphi at exhaust speed ve, Ackeret 1946) makes the tanks the largest part of the ship. These tanks add to the ship's one fuel store, which the lane jump drive and supercruise also draw on.

Game use: Slot U. Marks add fuel (balance figures):
- `rmtank1` Reaction-Mass Tank I: +12 fuel.
- `rmtank2` Reaction-Mass Tank II: +36 fuel.
- `rmtank3` Reaction-Mass Tank III: +100 fuel.

## Cryosleep Pods (family `cryopod`)
Real analogue: SpaceWorks' torpor habitat for Mars crews (Bradford, "Torpor Inducing Transfer Habitat for Human Stasis to Mars", NASA Innovative Advanced Concepts Phase 1, 2014), and therapeutic hypothermia after cardiac arrest (Bernard et al., *N. Engl. J. Med.* 346, 557, 2002; Hypothermia After Cardiac Arrest Study Group, 2002).

Cooling a patient to about 33 C for 12-24 hours is routine medicine. Days of induced torpor are proposed for Mars missions; years are not demonstrated. Hibernating mammals (bears, fat-tailed dwarf lemurs) show that long torpor is biologically possible. The pods are marked as speculative: nobody has slept for years.

Game use: Slot U. Persons in cryosleep do not age, eat or draw wages during the trip (the pilot is the last to be put under; berths fill with crew, then passengers).
- `cryopod1` Cryosleep Pods I: 2 berths.
- `cryopod2` Cryosleep Pods II: 6 berths.
- `cryopod3` Cryosleep Pods III: 16 berths.

## Long-Haul Life Support (family `lifeloop`)
Real analogue: Biosphere 2 (Arizona, 1991-93: eight people for two years; oxygen fell from 21% to 14.5% and had to be topped up), BIOS-3 (Krasnoyarsk, 1972-84: up to six months with 100% air and water recycling and 80% of the food), the ESA MELiSSA loop, and ISS water recovery (about 90% of urine and condensate in 2020).

A closed loop carries a crew for years but not indefinitely. The game gives each module a count of person-years it supports; once it runs dry the crew eats Provisions from the hold (`HAUL.rationT` = 0.45 t per person-year, a food-only figure of about 1.2 kg a day).

Game use: Slot U.
- `lifeloop1` Long-Haul Life Support I: 6 person-years.
- `lifeloop2` Long-Haul Life Support II: 20 person-years.
- `lifeloop3` Long-Haul Life Support III: 60 person-years.
