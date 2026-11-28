# Torpedoes

Heavy long-burn guided bodies. `muzzleVelocity` is launch speed; the sim adds thrust.

## `torp324` - Mite-324 Lightweight Torpedo
Real analogue: Mk 54 lightweight torpedo, 324 mm.

Diameter 324 mm, length about 2.7 m, mass about 276 kg, warhead 45 kg, speed about 40 kn (20 m/s), range about 20 km.

Hardpoint M, calibre 324 mm, default ammo `torp-blast`. Scaling: range 20,000 m x `DIST_SCALE` 0.05 = 1,000 units; velocity 25 m/s x `SPEED_SCALE` 0.75 = 19 u/s. See `scaling.md`.
In-game name: Mite-324 Lightweight Torpedo (original).

## `torp400` - Stinger-400 Torpedo Tube
Real analogue: Tp 62 / Tp 432 (400 mm) light torpedoes.

Diameter 400 mm, length about 2.8 m, mass about 280 kg (Tp 432); range about 20-50 km.

Hardpoint L, calibre 400 mm, default ammo `torp-blast`. Scaling: range 50,000 m x `DIST_SCALE` 0.05 = 2,500 units; velocity 25 m/s x `SPEED_SCALE` 0.75 = 19 u/s. See `scaling.md`.
In-game name: Stinger-400 Torpedo Tube (original).

## `torp533` - Anvil-533 Torpedo Tube
Real analogue: Mk 48 ADCAP heavyweight torpedo, 533 mm.

Diameter 533 mm (21 in), length about 5.8 m, mass about 1,675 kg. Warhead about 292 kg PBXN-103 high explosive. Speed more than 55 knots (about 28 m/s); range tens of km, wire-guided with active/passive homing. A real torpedo is water-borne and slow. The game torpedo keeps the form factor and warhead but is a rocket-boosted guided body with large delta-v, as spaceborne torpedoes would need. Mounted mass 25 tonnes covers tube, handling and magazine feed, not the real tube alone.

Hardpoint L, calibre 533 mm, default ammo `torp-blast`. Scaling: range 38,000 m x `DIST_SCALE` 0.05 = 1,900 units; velocity 30 m/s x `SPEED_SCALE` 0.75 = 22 u/s. See `scaling.md`.
In-game name: Anvil-533 Torpedo Tube (original).

## `torp650` - Colossus-650 Torpedo Tube
Real analogue: Type 65 / 65-76 torpedoes (650 mm), 50 kn.

Diameter 650 mm, length about 11 m, mass about 4,500 kg, warhead about 450 kg, speed about 50 kn (26 m/s), range about 50 km.

Hardpoint XL, calibre 650 mm, default ammo `pay-kkv`. Scaling: range 60,000 m x `DIST_SCALE` 0.05 = 3,000 units; velocity 26 m/s x `SPEED_SCALE` 0.75 = 20 u/s. See `scaling.md`.
In-game name: Colossus-650 Torpedo Tube (original).

## `torp1600` - Abyss Spinal Torpedo
Real analogue: Status-6 Poseidon autonomous torpedo, about 1.6 m diameter (reported).

Reported diameter about 1.6 m, length about 20-24 m, mass about 100 t, speed about 100 kn (50 m/s), range about 10,000 km. Game range capped at 300 km.

Hardpoint Spinal, calibre 1600 mm, default ammo `torp-blast`. Scaling: range 300,000 m x `DIST_SCALE` 0.05 = 15,000 units; velocity 40 m/s x `SPEED_SCALE` 0.75 = 30 u/s. See `scaling.md`.
In-game name: Abyss Spinal Torpedo (original).

## `torp324o` - Mite-324A Old Lightweight
Real analogue: Mk 46 lightweight torpedo, 324 mm.

Mass about 230 kg, warhead about 44 kg, speed about 40 knots, range about 11 km, active and passive acoustic homing.

Game role: Cheap 324 mm torpedo from an older fleet. Slow, forgiving and everywhere.

Hardpoint M, calibre 324 mm, default ammo `torp-blast`. Scaling: range 11,000 m x `DIST_SCALE` 0.05 = 550 units; velocity 20 m/s x `SPEED_SCALE` 0.75 = 15 u/s. See `scaling.md`.
In-game name: Mite-324A Old Lightweight (original).

## `torp324m` - Mite-324M Fast Lightweight
Real analogue: MU90 Impact lightweight torpedo, 324 mm.

Mass about 304 kg, speed above 50 knots, pump-jet drive, shaped-charge warhead, advanced acoustic homing.

Game role: Modern 324 mm torpedo with a quick shaped-charge head and a good seeker.

Hardpoint M, calibre 324 mm, default ammo `torp-blast`. Scaling: range 20,000 m x `DIST_SCALE` 0.05 = 1,000 units; velocity 27 m/s x `SPEED_SCALE` 0.75 = 20 u/s. See `scaling.md`.
In-game name: Mite-324M Fast Lightweight (original).

## `torp483` - Pike-483 Legacy Torpedo
Real analogue: Mk 37 torpedo, 483 mm (19 in), US Navy.

Mk 37 was the first US Navy acoustic-homing ASW torpedo, 19 inch diameter, speed about 25 knots, in service from the 1950s.

Game role: Old 483 mm heavyweight. Big warhead, slow, vulnerable to decoys.

Hardpoint L, calibre 483 mm, default ammo `torp-blast`. Scaling: range 9,000 m x `DIST_SCALE` 0.05 = 450 units; velocity 13 m/s x `SPEED_SCALE` 0.75 = 10 u/s. See `scaling.md`.
In-game name: Pike-483 Legacy Torpedo (original).

## `torp533d` - Pike-533 Wire-Guided Torpedo
Real analogue: DM2A4 Seehecht heavyweight torpedo, 533 mm (Atlas Elektronik).

Mass about 1,370 kg, warhead about 260 kg, speed above 50 knots, fibre-optic wire guidance, range above 50 km.

Game role: Long-range 533 mm torpedo with a guidance wire. Steered by the launching ship until it finds the target.

Hardpoint L, calibre 533 mm, default ammo `torp-blast`. Scaling: range 50,000 m x `DIST_SCALE` 0.05 = 2,500 units; velocity 26 m/s x `SPEED_SCALE` 0.75 = 20 u/s. See `scaling.md`.
In-game name: Pike-533 Wire-Guided Torpedo (original).

## `torp533s` - Pike-533 Fast Torpedo
Real analogue: Spearfish heavyweight torpedo, 533 mm (Royal Navy).

Mass about 1,850 kg, warhead about 300 kg, speed above 60 knots, Otto Fuel II with HAP oxidant in a gas turbine, wire guided.

Game role: Fast heavyweight torpedo. Closes quickly and strikes hard, but burns its fuel quickly.

Hardpoint L, calibre 533 mm, default ammo `torp-blast`. Scaling: range 45,000 m x `DIST_SCALE` 0.05 = 2,250 units; velocity 33 m/s x `SPEED_SCALE` 0.75 = 25 u/s. See `scaling.md`.
In-game name: Pike-533 Fast Torpedo (original).

## `torp533w` - Pike-533 Wake-Hunter
Real analogue: Type 53-65 wake-homing torpedo, 533 mm (Soviet Union).

Mass about 2 tonnes, speed about 45 knots, wake-homing against surface ships, range about 19 km at that speed (figures approximate).

Game role: Wake-following heavyweight. Hard to decoy, blind to a target that does not leave a wake.

Hardpoint L, calibre 533 mm, default ammo `torp-blast`. Scaling: range 19,000 m x `DIST_SCALE` 0.05 = 950 units; velocity 23 m/s x `SPEED_SCALE` 0.75 = 17 u/s. See `scaling.md`.
In-game name: Pike-533 Wake-Hunter (original).

## `torp533k` - Spearhead-533 Rocket Torpedo
Real analogue: VA-111 Shkval supercavitating torpedo, 533 mm.

Rocket-propelled, supercavitating, about 200 knots (about 100 m/s), range about 7 to 13 km, inertial guidance only. The game models it with a hard-to-spoof passive seeker, the nearest option for a weapon with no real homing head.

Game role: Supercavitating rocket torpedo: five times the speed, but unguided and short-ranged.

Hardpoint L, calibre 533 mm, default ammo `torp-blast`. Scaling: range 10,000 m x `DIST_SCALE` 0.05 = 500 units; velocity 100 m/s x `SPEED_SCALE` 0.75 = 75 u/s. See `scaling.md`.
In-game name: Spearhead-533 Rocket Torpedo (original).

## `torp610` - Lance-610 Oxygen Torpedo
Real analogue: Type 93 "Long Lance" torpedo, 610 mm (Imperial Japanese Navy).

Pure-oxygen engine, 610 mm, warhead about 490 kg (Mod 1), speeds and ranges selectable: about 36 knots to 40 km, 40 knots to 32 km, 48 knots to 20 km. Unguided in reality; the game models it with a hard-to-spoof passive seeker.

Game role: Oxygen-fuelled monster torpedo. Long reach, huge warhead, no seeker; a gunner's torpedo.

Hardpoint XL, calibre 610 mm, default ammo `torp-blast`. Scaling: range 30,000 m x `DIST_SCALE` 0.05 = 1,500 units; velocity 22 m/s x `SPEED_SCALE` 0.75 = 17 u/s. See `scaling.md`.
In-game name: Lance-610 Oxygen Torpedo (original).
