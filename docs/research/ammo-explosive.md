# Explosive ammunition

Blast, fragmentation, incendiary and shaped-charge shells.

## `pdc20-heif` - Hail Burst Round
Analogue: PGU-28/B 20x102 mm semi-armour-piercing high-explosive incendiary.

Existing seed record, kept as is.

Game figures: velocity factor 1.02, penetration 0.7, price 6. Strength: Bursts inside thin skins: strong against missiles and light craft. Cost: Cannot hurt armour.

## `he-blast` - Plain High-Explosive Shell
Analogue: OTO Melara 76/62 mm HE shell (about 6.3 kg, 0.7 kg fill).

Reference shell: 76 mm, about 6.3 kg with about 0.7 kg of explosive. Penetration 0.6.

Game figures: velocity factor 0.95, penetration 0.6, price 14. Strength: Blast hurts exposed hardpoints and sensors. Cost: Spends its blast on the surface: bounces off thick armour.

## `he-frag` - Fragmentation Shell
Analogue: HE-FRAG 76 mm, 57 mm Mk 295 and 40 mm 3P shells.

Thin case, large fragment count; lethal radius about 20 m for the 76 mm reference. Penetration 0.4.

Game figures: velocity factor 0.97, penetration 0.4, price 16. Strength: Fighter and missile killer: wide lethal cloud. Cost: Fragments do nothing to armour, and are weak at long range.

## `hei` - Incendiary Burst Shell
Analogue: PGU-28/B and 40 mm HEI-T shells (high-explosive incendiary, tracer).

Zirconium or magnesium fill; fires burn components for several seconds. Penetration 0.9.

Game figures: velocity factor 1.0, penetration 0.9, price 18. Strength: Fires in magazines and fuel tanks cripple a frigate. Cost: Fire needs air and fuel: weak on sealed, armoured capitals.

## `saphe` - Delay-Burst Piercing Shell
Analogue: PGU-28/B semi-armour-piercing high-explosive incendiary; 40 mm Mk 2 SAPHE.

Thick base with a delayed base fuze, about 10% fill. Penetration 1.2.

Game figures: velocity factor 1.0, penetration 1.2, price 22. Strength: Bursts inside light armour for bigger damage than AP. Cost: Overpenetrates fighters, stops at heavy plate.

## `heat-shell` - Shaped-Charge Shell
Analogue: 76 mm HEAT shell; 105 mm M456 HEAT-T; 30 mm HEAT on the 2A42.

Copper-liner hollow charge, penetration about 3.0 in game terms against steel; the jet is slow and spent against spaced or reactive plate.

Game figures: velocity factor 0.8, penetration 3.0, price 60. Strength: Defeats thick steel at any range, independent of velocity. Cost: Slow, spent against reactive and Whipple shielding.

## Calibre range note (ISL-22)
The calibre range of `he-blast` was widened from 25-155 mm to 25-480 mm so the large naval guns (`ac203` 8-inch, `ac406` 16-inch, `ac460` 46 cm) can fire high-explosive shells. Mass scales with the cube of calibre from the 76 mm reference shell (6.3 kg): 203 mm gives about 120 kg (Mk 71 8-inch shell about 118 kg), 406 mm about 960 kg (Mk 7 HC shell about 862 kg) and 460 mm about 1,400 kg (Type 91 shell about 1,460 kg).
