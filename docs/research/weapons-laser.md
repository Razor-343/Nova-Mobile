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
