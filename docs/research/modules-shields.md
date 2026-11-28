# Shield modules

Shield generators and recharge systems (slot D). `shield` is barrier capacity, `regen` the recharge rate per second. Real shield analogues are research concepts or heat shields; see each entry. Every module id is named in backticks under its family. Real analogues appear only here and in each module's `ref`; in-game names are original.

## Shield Generator (family `shield`)
Real analogue: Magnetic and plasma shielding research: mini-magnetosphere (RAL, 2008), M2P2, SR2S superconducting shield.

Magnetic and plasma shielding research (Bamford 2008, M2P2, SR2S) is the nearest real analogue to a regenerating barrier around a ship; no flight system exists. The game's shield is an energy barrier that regrows between hits.

Game use: Projects a regenerating barrier. Slot D. Marks (balance figures, not derived from the analogue):
- `shield1` Shield Generator I: tech 1, size 1, mass 5, power -8, cost 3000; shield +90, regen +3.
- `shield2` Shield Generator II: tech 2, size 2, mass 11, power -15, cost 10200; shield +171, regen +5.699999999999999.
- `shield3` Shield Generator III: tech 3, size 3, mass 23, power -27, cost 30000; shield +315, regen +10.5.
In-game name: Shield Generator (original).

## Shield Recharger (family `recharger`)
Real analogue: Pulse-power recharging: EMALS disc alternators (about 122 MJ per launch, recharged between launches).

The Electromagnetic Aircraft Launch System (EMALS, Gerald R. Ford class) stores about 122 MJ in disc alternators and replenishes it between launches. Fast recharge of a pulsed energy store is the nearest real analogue to rebuilding a collapsed shield.

Game use: Rebuilds a collapsed shield much faster. Slot D. Marks (balance figures, not derived from the analogue):
- `recharger1` Shield Recharger I: tech 2, size 1, mass 3, power -7, cost 2600; regen +8, shield +20.
- `recharger2` Shield Recharger II: tech 3, size 2, mass 7, power -13, cost 8850; regen +15.2, shield +38.
- `recharger3` Shield Recharger III: tech 4, size 3, mass 14, power -24, cost 26000; regen +28, shield +70.
In-game name: Shield Recharger (original).

## Ablative Screen (family `ablative`)
Real analogue: Ablative heat shields: PICA (Stardust, Mars Science Laboratory) and Avcoat (Apollo, Orion).

PICA (phenolic-impregnated carbon ablator) protected Stardust, which re-entered at about 12.9 km/s in 2006, and the Mars Science Laboratory. Avcoat protected Apollo and Orion. An ablator chars and sheds material to carry heat away, then must be replaced.

Game use: A sacrificial layer that regrows fast but never holds much. Slot D. Marks (balance figures, not derived from the analogue):
- `ablative1` Ablative Screen I: tech 1, size 1, mass 4, power -5, cost 2400; shield +40, regen +6.
- `ablative2` Ablative Screen II: tech 2, size 2, mass 9, power -9, cost 8150; shield +76, regen +11.4.
- `ablative3` Ablative Screen III: tech 3, size 3, mass 18, power -17, cost 24000; shield +140, regen +21.
In-game name: Ablative Screen (original).

## Magnetic Deflector (family `magshield`)
Real analogue: Mini-magnetosphere plasma shield (Bamford et al., Rutherford Appleton Laboratory, 2008; Winglee M2P2, 2000).

In 2008 a Rutherford Appleton Laboratory experiment (Bamford et al.) showed a magnetised plasma bubble deflecting a solar-wind-like plasma beam. Winglee's M2P2 (2000) proposed the same effect for spacecraft propulsion and shielding. No flight hardware exists.

Game use: A mini-magnetosphere: a deep barrier that regenerates slowly. Slot D. Marks (balance figures, not derived from the analogue):
- `magshield1` Magnetic Deflector I: tech 2, size 1, mass 7, power -11, cost 4400; shield +115, regen +2.
- `magshield2` Magnetic Deflector II: tech 3, size 2, mass 15, power -21, cost 14950; shield +218.5, regen +3.8.
- `magshield3` Magnetic Deflector III: tech 4, size 3, mass 32, power -37, cost 44000; shield +402.5, regen +7.
In-game name: Magnetic Deflector (original).

## Plasma Sheet (family `plasmawall`)
Real analogue: Plasma window (Hershcovitch, Brookhaven National Laboratory, 1995).

The plasma window (Ady Hershcovitch, Brookhaven, 1995) uses a confined arc plasma at several thousand kelvin to hold an atmosphere against vacuum without a solid wall. Used as a shield it is only an analogy: the real device is a pressure barrier.

Game use: A confined plasma sheet: the deepest barrier, the slowest to rebuild. Slot D. Marks (balance figures, not derived from the analogue):
- `plasmawall1` Plasma Sheet I: tech 3, size 1, mass 8, power -14, cost 5600; shield +135, regen +1.
- `plasmawall2` Plasma Sheet II: tech 4, size 2, mass 18, power -27, cost 19050; shield +256.5, regen +1.9.
- `plasmawall3` Plasma Sheet III: tech 5, size 3, mass 36, power -48, cost 56000; shield +472.5, regen +3.5.
In-game name: Plasma Window (original).

## Superconducting Radiation Shield (family `srs`)
Real analogue: SR2S superconducting space radiation shield (EU FP7, MgB2 coils).

SR2S (Space Radiation Superconducting Shield) was an EU FP7 project (about 2013 to 2015) that studied MgB2 superconducting coils to deflect charged cosmic-ray particles around a crewed spacecraft. It remains a ground study.

Game use: Strong field coils: a balanced barrier that also shrugs off part of every hit. Slot D. Marks (balance figures, not derived from the analogue):
- `srs1` Superconducting Radiation Shield I: tech 2, size 1, mass 9, power -10, cost 4800; shield +95, regen +4, resist +0.02.
- `srs2` Superconducting Radiation Shield II: tech 3, size 2, mass 20, power -19, cost 16300; shield +180.5, regen +7.6, resist +0.038.
- `srs3` Superconducting Radiation Shield III: tech 4, size 3, mass 41, power -34, cost 48000; shield +332.5, regen +14, resist +0.07.
In-game name: Superconducting Radiation Shield (original).

## Electrostatic Screen (family `electrostatic`)
Real analogue: Electrostatic radiation shielding studies (NASA Innovative Advanced Concepts).

Studies for the NASA Innovative Advanced Concepts programme looked at charged spheres and grids to repel ions from a spacecraft. They showed that megavolt potentials would be needed, with serious electron-leakage problems.

Game use: A light charged mesh: modest barrier, almost no power. Slot D. Marks (balance figures, not derived from the analogue):
- `electrostatic1` Electrostatic Screen I: tech 1, size 1, mass 3, power -4, cost 2200; shield +55, regen +3.
- `electrostatic2` Electrostatic Screen II: tech 2, size 2, mass 7, power -8, cost 7500; shield +104.5, regen +5.7.
- `electrostatic3` Electrostatic Screen III: tech 3, size 3, mass 14, power -14, cost 22000; shield +192.5, regen +10.5.
In-game name: Electrostatic Screen (original).
