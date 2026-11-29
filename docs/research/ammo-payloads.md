# Missile, rocket and torpedo payloads

Warheads. `massKg` is the whole weapon body at `refCalibreMm`; the sim scales it by calibre cubed.

## `pay-blastfrag` - Blast-Fragmentation Payload
Analogue: AIM-120 AMRAAM class WDU-33 blast-fragmentation warhead (about 23 kg); Hellfire 178 mm.

Reference body 178 mm, 100 kg all-up with a fill of about 23 kg. Mass scales by calibre cubed.

Game figures: velocity factor 1, penetration 1.2, price 1200. Strength: Standard warhead: good against fighters and light ships. Cost: Weak against armoured capitals.

## `pay-shaped` - Shaped-Charge Payload
Analogue: AGM-114 Hellfire tandem-shaped-charge warhead (about 9 kg); AGM-65 Maverick 57 kg shaped charge.

Reference 178 mm, 49 kg with a 9 kg hollow-charge. Penetration 3.5 versus steel; defeated by reactive tiles and Whipple spacing.

Game figures: velocity factor 1, penetration 3.5, price 2600. Strength: Penetrates capital armour that blast cannot. Cost: Reactive plate and spaced shields cut it; wasted on fighters.

## `pay-kkv` - Kinetic Kill Vehicle Payload
Analogue: Exo-atmospheric kill vehicle (EKV) and SM-3 Block IIA Kinetic Warhead; hit-to-kill (PAC-3 MSE).

Hit-to-kill: no warhead, damage comes from closing velocity (often above 5 km/s). Needs a high-resolution seeker and delta-v.

Game figures: velocity factor 1.1, penetration 4.5, price 6000. Strength: Huge damage with no warhead for point defence to detonate. Cost: Must hit precisely; decoys and manoeuvre defeat it; very expensive.

## `pay-cluster` - Cluster Submunition Payload
Analogue: Cluster munitions (CBU-97 SFW with BLU-108 skeet) and MIRV-style multiple-warhead payloads.

Reference 340 mm, 280 kg dispensing submunitions that fan out over about 120 m. Reduced against single hard targets.

Game figures: velocity factor 1, penetration 1.0, price 5000. Strength: Saturates a wide area: counters small craft and missile swarms. Cost: Wasted on a single target; submunition duds litter the lanes.

## `pay-fusion` - Fusion Warhead
Analogue: Boosted fission / thermonuclear devices (W80-class, 5-150 kt); Nuclear weapons treaties.

Blast radius several km at kiloton yield; reference 533 mm, 600 kg. Possession alone is illegal under every lawful charter.

Game figures: velocity factor 1, penetration 1.0, price 250000. Strength: Wins any engagement, instantly. Cost: Illegal, incredibly costly, collateral damage, and every faction hunts the owner.

## `rkt-flechette` - Flechette Rocket Warhead
Analogue: M255 flechette warhead for the Hydra 70 (about 1,180 darts); Mk 33 / M255A1.

Reference 70 mm, 6 kg. About 1,180 darts of 10 g in a cone. Airburst on a timer.

Game figures: velocity factor 1, penetration 0.15, price 90. Strength: Rocket pods turn into area-denial shotguns. Cost: Useless against anything with armour.

## `torp-blast` - Blast-Fragmentation Warhead
Analogue: Mk 48 ADCAP, 292 kg PBXN-103 warhead.

Existing seed record. Calibre widened to 300-1700 mm; mass scales with the cube of calibre from the 533 mm Mk 48.

Game figures: velocity factor 1, penetration 2, price 9000. Strength: Biggest bang per hardpoint without breaking the law. Cost: Slow and easy for point defence to kill.
