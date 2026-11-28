# Lasers

Directed energy: no consumable ammunition, so each beam mode is an ammo record with negligible mass. `heatPerShot` is per second of beam time.

## `las50` - Glint-50 Point-Defence Laser
Real analogue: Compact kilowatt-class solid-state laser (e.g. ODIN 30 kW), 50 mm class aperture.

Kilowatt class solid-state lasers: ODIN (30 kW) and HELIOS (60 kW) used to dazzle and destroy drones. 3 km class.

Hardpoint XS, calibre 50 mm, default ammo `laser-cw`. Scaling: range 3,000 m x `DIST_SCALE` 0.05 = 150 units; beam is hit-scan. See `scaling.md`.
In-game name: Glint-50 Point-Defence Laser (original).

## `las150` - Glint-150 Defence Laser
Real analogue: HELIOS 60-150 kW (Lockheed Martin), 150 mm.

HELIOS 60 kW at launch, upgradeable to 150 kW. Range about 6 km against drones and rockets.

Hardpoint S, calibre 150 mm, default ammo `laser-pulse`. Scaling: range 6,000 m x `DIST_SCALE` 0.05 = 300 units; beam is hit-scan. See `scaling.md`.
In-game name: Glint-150 Defence Laser (original).

## `las300` - Prism-300 Naval Laser
Real analogue: LaWS (Laser Weapon System) 30 kW; Iron Beam 100 kW class, 300 mm aperture.

Iron Beam: about 100 kW, range up to about 7 km; the US Navy 300 kW class is under development.

Hardpoint M, calibre 300 mm, default ammo `laser-cw`. Scaling: range 12,000 m x `DIST_SCALE` 0.05 = 600 units; beam is hit-scan. See `scaling.md`.
In-game name: Prism-300 Naval Laser (original).

## `las600` - Prism-600 Heavy Laser
Real analogue: Airborne Laser (YAL-1) 1 MW COIL; Navy 300-500 kW class.

YAL-1: 1.5 MW chemical oxygen-iodine laser with a 1.5 m aperture. Range about 100+ km in vacuum, with no air to attenuate.

Hardpoint L, calibre 600 mm, default ammo `laser-pulse`. Scaling: range 25,000 m x `DIST_SCALE` 0.05 = 1,250 units; beam is hit-scan. See `scaling.md`.
In-game name: Prism-600 Heavy Laser (original).

## `las1000` - Corona-1000 Siege Laser
Real analogue: Airborne Laser (YAL-1), megawatt class; MIRACL (2.2 MW).

MIRACL: 2.2 MW deuterium fluoride laser, reached 1.5 m class optics. Range tens of km with beam divergence about 1 microradian.

Hardpoint XL, calibre 1000 mm, default ammo `laser-cw`. Scaling: range 60,000 m x `DIST_SCALE` 0.05 = 3,000 units; beam is hit-scan. See `scaling.md`.
In-game name: Corona-1000 Siege Laser (original).

## `las2000` - Sun-Eater Spinal Laser
Real analogue: Free-electron laser concepts (US Navy 100 kW FEL), X-ray laser (Excalibur concept).

FEL tunable across wavelengths, scaled to megawatts in studies; X-ray lasers need nuclear pumping in the original Excalibur concept (game version is electric).

Hardpoint Spinal, calibre 2000 mm, default ammo `laser-xuv`. Scaling: range 150,000 m x `DIST_SCALE` 0.05 = 7,500 units; beam is hit-scan. See `scaling.md`.
In-game name: Sun-Eater Spinal Laser (original).

## `las20` - Glint-20 Drone Laser
Real analogue: Compact fibre-laser counter-drone systems (e.g. Rheinmetall HEL, 10 to 20 kW class).

Vehicle-mounted fibre lasers in the 10 to 20 kW class engage small drones at 1 to 2 km with dwell times of several seconds.

Game role: Tiny fibre laser for clearing drones and sensor ghosts. Low power, almost no recoil.

Hardpoint XS, calibre 20 mm, default ammo `laser-cw`. Scaling: range 1,500 m x `DIST_SCALE` 0.05 = 75 units; beam is hit-scan. See `scaling.md`.
In-game name: Glint-20 Drone Laser (original).

## `las30` - Glint-30 Dazzler
Real analogue: Dazzling and blinding lasers (ZM-87 portable laser disturber, China); CCW Protocol IV (1995).

Dazzlers run at watt to tens-of-watt level and defeat sensors, not structures. The 1995 CCW Protocol IV bans laser weapons designed to blind people.

Game role: Low-power dazzling laser. Blinds seekers and cameras without doing hull damage.

Hardpoint XS, calibre 30 mm, default ammo `laser-dazzle`. Scaling: range 2,500 m x `DIST_SCALE` 0.05 = 125 units; beam is hit-scan. See `scaling.md`.
In-game name: Glint-30 Dazzler (original).

## `las80` - Glint-80 Light Laser
Real analogue: DragonFire laser directed energy weapon (UK Dstl / MBDA), 50 kW class.

DragonFire: 50 kW-class, tested at sea range against drones in 2024, quoted at roughly 10 pounds per shot.

Game role: Light 50 kW laser for small hardpoints. Cheap shots, short reach.

Hardpoint S, calibre 80 mm, default ammo `laser-cw`. Scaling: range 5,000 m x `DIST_SCALE` 0.05 = 250 units; beam is hit-scan. See `scaling.md`.
In-game name: Glint-80 Light Laser (original).

## `las120` - Glint-120 Vehicle Laser
Real analogue: High Energy Laser Tactical Vehicle Demonstrator (HEL TVD, US Army, 100 kW).

US Army HEL TVD: 100 kW class solid-state laser on a tactical truck; the Stryker M-SHORAD laser is 50 kW class.

Game role: Pulsed 100 kW vehicle-class laser. Compact and tough; the standard small-ship laser.

Hardpoint S, calibre 120 mm, default ammo `laser-pulse`. Scaling: range 6,000 m x `DIST_SCALE` 0.05 = 300 units; beam is hit-scan. See `scaling.md`.
In-game name: Glint-120 Vehicle Laser (original).

## `las200` - Lumen-200 Intercept Laser
Real analogue: Iron Beam (Rafael, Israel), 100 kW class.

Iron Beam: solid-state high-energy laser for rockets, mortars and drones, reported range several km, reported entering Israeli service in 2025.

Game role: 100 kW class intercept laser. Quick burn-through on missiles at medium range.

Hardpoint M, calibre 200 mm, default ammo `laser-cw`. Scaling: range 8,000 m x `DIST_SCALE` 0.05 = 400 units; beam is hit-scan. See `scaling.md`.
In-game name: Lumen-200 Intercept Laser (original).

## `las250` - Lumen-250 Slab Laser
Real analogue: Joint High Power Solid State Laser (JHPSSL, Northrop Grumman, 105 kW, 2009).

JHPSSL: Northrop Grumman slab laser that reached 105 kW in 2009, the first solid-state laser above 100 kW.

Game role: Solid-state slab laser with a fast pulse. Reliable and high-quality beam.

Hardpoint M, calibre 250 mm, default ammo `laser-pulse`. Scaling: range 10,000 m x `DIST_SCALE` 0.05 = 500 units; beam is hit-scan. See `scaling.md`.
In-game name: Lumen-250 Slab Laser (original).

## `las350` - Lumen-350 Compact Laser
Real analogue: DARPA HELLADS (High Energy Liquid Laser Area Defense System), 150 kW goal.

HELLADS target: 150 kW in a package below about 750 kg (5 kg per kW), a compact liquid-cooled laser for fighters and ships.

Game role: Power-dense compact laser. Light for its output; runs hot.

Hardpoint M, calibre 350 mm, default ammo `laser-cw`. Scaling: range 12,000 m x `DIST_SCALE` 0.05 = 600 units; beam is hit-scan. See `scaling.md`.
In-game name: Lumen-350 Compact Laser (original).

## `las400` - Lumen-400 Chemical Laser
Real analogue: THEL (Tactical High Energy Laser), deuterium fluoride chemical laser, Northrop Grumman / Israel.

THEL (2000 to 2005): deuterium fluoride chemical laser at 3.8 micron, hundreds of kW, shot down Katyusha rockets and mortar shells in White Sands tests.

Game role: Chemical laser: heavy and short-lived in real life, here a heavy beam with a modest electrical draw.

Hardpoint M, calibre 400 mm, default ammo `laser-cw`. Scaling: range 14,000 m x `DIST_SCALE` 0.05 = 700 units; beam is hit-scan. See `scaling.md`.
In-game name: Lumen-400 Chemical Laser (original).

## `las500` - Lumen-500 Fleet Laser
Real analogue: US Navy Laser Weapon System Demonstrator (LWSD) Mk 2 Mod 0, 150 kW, and 300 to 500 kW roadmap.

LWSD (USS Portland, tested 2022): 150 kW class solid-state laser; the Navy roadmap targets 300 kW and above for destroyers.

Game role: Ship laser with a heavy beam and a large cooling load. Burns missiles and fighters from well past screen range.

Hardpoint L, calibre 500 mm, default ammo `laser-pulse`. Scaling: range 18,000 m x `DIST_SCALE` 0.05 = 900 units; beam is hit-scan. See `scaling.md`.
In-game name: Lumen-500 Fleet Laser (original).

## `las700` - Lumen-700 Heavy Gas Laser
Real analogue: Airborne Laser Laboratory (USAF NKC-135A, 1970s), CO2 gas-dynamic laser.

ALL: about 400 to 500 kW CO2 laser at 10.6 micron; in 1983 it destroyed five AIM-9 Sidewinders in flight.

Game role: Early gas-dynamic laser: huge, hungry and not very bright, but it works.

Hardpoint L, calibre 700 mm, default ammo `laser-cw`. Scaling: range 22,000 m x `DIST_SCALE` 0.05 = 1,100 units; beam is hit-scan. See `scaling.md`.
In-game name: Lumen-700 Heavy Gas Laser (original).

## `las1100` - Corona-1100 Tunable Laser
Real analogue: US Navy free-electron laser programme (ONR, 100 kW goal); Jefferson Lab IR Upgrade FEL (14 kW, 2006).

The Jefferson Lab FEL reached about 14 kW in 2006; ONR funded a 100 kW shipboard FEL concept, favoured for tunable wavelength.

Game role: Free-electron laser. Tunable wavelength, brilliant beam, needs a very large power plant.

Hardpoint XL, calibre 1100 mm, default ammo `laser-pulse`. Scaling: range 55,000 m x `DIST_SCALE` 0.05 = 2,750 units; beam is hit-scan. See `scaling.md`.
In-game name: Corona-1100 Tunable Laser (original).

## `las1400` - Corona-1400 Orbital Laser
Real analogue: Alpha hydrogen fluoride chemical laser (TRW, SDI) and Zenith Star space-based laser concept.

Alpha, tested in the 1990s, was a megawatt-class HF chemical laser built for space-based missile defence; it was never flown.

Game role: Megawatt-class chemical laser built for orbit. A battle-line weapon.

Hardpoint XL, calibre 1400 mm, default ammo `laser-cw`. Scaling: range 90,000 m x `DIST_SCALE` 0.05 = 4,500 units; beam is hit-scan. See `scaling.md`.
In-game name: Corona-1400 Orbital Laser (original).

## `las2400` - Corona-2400 Pulse Spinal
Real analogue: National Ignition Facility (Lawrence Livermore), 192 beams, 1.8 to 2.05 MJ UV pulse.

NIF fires 192 beams delivering about 2 MJ in a few nanoseconds (about 500 TW); in December 2022 it produced 3.15 MJ of fusion yield from 2.05 MJ of laser energy.

Game role: Spinal-mount pulsed laser delivering a giant burst. Not a beam, a flash.

Hardpoint Spinal, calibre 2400 mm, default ammo `laser-pulse`. Scaling: range 200,000 m x `DIST_SCALE` 0.05 = 10,000 units; beam is hit-scan. See `scaling.md`.
In-game name: Corona-2400 Pulse Spinal (original).
