# Kinetic ammunition

Ball, armour-piercing and penetrator rounds. Penetration 1.0 is baseline ball ammunition. For `armourMult`, see `armour.md`.

## `pdc-ball` - Hail Ball Round
Analogue: M1021 / PGU-27 20x102 mm ball (full metal jacket); the same bullet family scales from 7.62x51 to 57x438 mm.

Ball ammunition is the baseline: penetration 1.0, price 1.5 per round at the 20 mm reference. Mass scales with the cube of calibre from the 100 g reference round.

Game figures: velocity factor 1, penetration 1.0, price 1.5. Strength: Cheap, flat-shooting, a sound default in every mount. Cost: Does nothing special against anything: bounces off composite and ceramic.

## `pdc20-api` - Hail Armour-Piercing Round
Analogue: PGU-14/B 20x102 mm armour-piercing incendiary.

Existing seed record, kept as is.

Game figures: velocity factor 1, penetration 1.6, price 4. Strength: Pushes through plating where ball bounces. Cost: Small wound channel: poor against fast fighters and useless against swarms.

## `ap-core` - Hard-Core Piercer
Analogue: Bofors 40 mm L/70 APFSDS-class tungsten-core shot; 25x137 mm M791 APDS-T for the small end.

A hardened or tungsten core inside a light jacket. Reference mass 0.96 kg at 40 mm, penetration 1.7.

Game figures: velocity factor 1.05, penetration 1.7, price 9. Strength: Defeats steel and light composite at medium range. Cost: Poor against fighters (clean through) and does nothing to ceramic or reactive plate.

## `apds` - Discard-Sabot Dart
Analogue: M791 25 mm APDS-T / L/70 40 mm APDS (Armour-Piercing Discarding Sabot).

Sub-calibre dart gets about 25% more velocity than ball at the same energy budget. Penetration 2.2.

Game figures: velocity factor 1.25, penetration 2.2, price 28. Strength: Highest penetration a deck gun can field; flat trajectory. Cost: Dart is narrow: little damage past the armour, poor against swarms.

## `apfsds` - Long-Rod Penetrator
Analogue: M829 120 mm APFSDS (about 4.6 kg DU/tungsten rod, 1.6 km/s).

Reference round is the 120 mm tank rod: about 8 kg all-up and 1.7 km/s. Scaled by the cube of calibre; in-game penetration 2.8.

Game figures: velocity factor 1.4, penetration 2.8, price 90. Strength: Cuts through composite and steel that stops everything else in a gun mount. Cost: Slow to cycle, expensive, and fighters and missiles are not worth a rod.

## `tungsten-slug` - Tungsten Heavy Slug
Analogue: Tungsten heavy alloy projectile; EMRG hypervelocity projectile is a tungsten/steel body.

Tungsten is about 2.4 times denser than steel (19.3 vs 7.8 g/cm3): same bore, 6 kg at 40 mm, velocity factor 0.9 for the same energy. Penetration 4.2.

Game figures: velocity factor 0.9, penetration 4.2, price 520. Strength: Best all-round armour killer when you can afford it. Cost: Costly, heavy (lower rate), and a total waste on fighters.

## `du-slug` - Spent-Fuel Dart
Analogue: Depleted-uranium (DU) penetrator, e.g. PGU-14/B-type 30 mm GAU-8 and 120 mm M829A1 rods.

U-238 density 19.1 g/cm3 and adiabatic shear failure keep the nose sharp as it erodes. Restricted: toxic, pyrophoric debris. Penetration 4.8.

Game figures: velocity factor 0.88, penetration 4.8, price 400. Strength: Highest penetration of any kinetic round; ignites what it passes through. Cost: Illegal in lawful space, toxic debris, ruinous reputation losses if scanned.

## Calibre range note (ISL-22)
The calibre range of `pdc-ball` was widened from 7-60 mm to 5-60 mm so the 5.56 mm micro-rotary (`pdc556`, XM214 Microgun analogue) can load ball ammunition. Ball, tracer and frangible rounds exist in 5.56x45 mm NATO, so the range is physically sound; mass scales with the cube of calibre from the 20 mm reference round.
