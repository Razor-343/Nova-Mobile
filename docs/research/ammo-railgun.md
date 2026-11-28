# Railgun slugs

Solid, sabot and fragmenting slugs for electromagnetic launchers. Mass scales with calibre cubed from the 40 mm reference (`refCalibreMm`).

## `rail-ferrous` - Solid Ferrous Slug
Analogue: Hypervelocity projectile (HVP) / EMRG guided slug, ~10 kg at 2.5 km/s (scaled to 40 mm).

Existing seed record. Calibre range widened to 10-1000 mm for coilguns and spinal mounts; mass scales with the cube of calibre from the 40 mm reference.

Game figures: velocity factor 1, penetration 3, price 150. Strength: Cheap, reliable, enormous kinetic energy at range. Cost: Plain steel: shatters on ceramic and reactive, no special effect.

## `rail-sabot` - Sabot Penetrator Slug
Analogue: EMRG sabot-launched tungsten dart; M829A4 APFSDS-class long rod scaled for electromagnetic launch.

Sub-calibre dart reaches about 20% higher velocity from the same pulse. Penetration 4.0, tiny wound channel.

Game figures: velocity factor 1.2, penetration 4.0, price 380. Strength: Cuts deep into capital armour from long range. Cost: Dart passes through fighters; sabot petals are a hazard; expensive.

## `rail-frag` - Fragmenting Slug
Analogue: Pre-fragmented hypervelocity projectile concept; proximity-fuzed hypervelocity rounds.

Slug body is prescored and fragmenting on a proximity trigger. Slower than ferrous (velocity factor 0.85) and low penetration (1.2).

Game figures: velocity factor 0.85, penetration 1.2, price 260. Strength: Area damage against fighters and small craft that dodge solid slugs. Cost: Short reach, low penetration, fuze can be fooled by decoys.

## Calibre range note (ISL-22)
The calibre range of `rail-sabot` was widened from 20-1000 mm to 12-1000 mm so the 12 mm and 16 mm hypervelocity rails (`rail12`, `rail16`) can fire a sub-calibre dart; small-bore APFSDS-type darts exist down to this size in research railguns.
