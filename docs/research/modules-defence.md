# Armour, damage control and countermeasure modules

Passive plating (`hull`, `resist`), repair lockers and point-defence/electronic-warfare systems (slot D). `pd` is the missile-intercept rating, `stealth` a reduction in detection. Every module id is named in backticks under its family. Real analogues appear only here and in each module's `ref`; in-game names are original.

## Point-Defence Grid (family `pd`)
Real analogue: Layered close-in weapon systems: Phalanx CIWS with RIM-116 RAM (Block 1B era).

The Phalanx CIWS (20 mm Vulcan, about 4,500 rpm) and the RIM-116 RAM (21-cell launcher) are combined as SeaRAM and layered close-in defences on US Navy ships. A point-defence grid in the game shoots down missiles automatically; see the weapon records for individual PDC guns.

Game use: Shoots down incoming missiles. Slot D. Marks (balance figures, not derived from the analogue):
- `pd1` Point-Defence Grid I: tech 3, size 1, mass 4, power -6, cost 4800; pd +2.
- `pd2` Point-Defence Grid II: tech 4, size 2, mass 9, power -11, cost 16300; pd +4.
- `pd3` Point-Defence Grid III: tech 5, size 3, mass 18, power -20, cost 48000; pd +6.
In-game name: Point-Defence Grid (original).

## Whipple Bumper (family `whipple`)
Real analogue: Whipple shield (Whipple, 1946); ISS aluminium debris bumpers.

Fred Whipple proposed the spaced bumper shield in 1946 to defend against micrometeoroids. A thin outer skin shatters and vaporises the projectile so that the debris cloud spreads over a larger area of the main wall. ISS modules use aluminium bumpers a few centimetres to about 10 cm in front of the pressure shell, often with Nextel and Kevlar stuffing.

Game use: A spaced sacrificial skin that breaks up hits before they reach the hull. Slot D. Marks (balance figures, not derived from the analogue):
- `whipple1` Whipple Bumper I: tech 1, size 1, mass 10, power +0, cost 2600; hull +60, resist +0.03.
- `whipple2` Whipple Bumper II: tech 2, size 2, mass 22, power +0, cost 8850; hull +114, resist +0.057.
- `whipple3` Whipple Bumper III: tech 3, size 3, mass 45, power +0, cost 26000; hull +210, resist +0.105.
In-game name: Whipple Bumper (original).

## Ceramic Tile Plate (family `ceramic`)
Real analogue: Boron carbide and silicon carbide ceramic tile armour.

Boron carbide has a density of about 2.5 g/cm3 and a hardness of about 30 GPa, one of the hardest materials after diamond and cubic boron nitride. Ceramic tiles shatter small and medium penetrators but are weaker against heavy long rods and tungsten.

Game use: Hard tiles shatter small penetrators. Very heavy. Slot D. Marks (balance figures, not derived from the analogue):
- `ceramic1` Ceramic Tile Plate I: tech 2, size 1, mass 20, power +0, cost 3800; hull +90, resist +0.03.
- `ceramic2` Ceramic Tile Plate II: tech 3, size 2, mass 44, power +0, cost 12900; hull +171, resist +0.057.
- `ceramic3` Ceramic Tile Plate III: tech 4, size 3, mass 90, power +0, cost 38000; hull +315, resist +0.105.
In-game name: Ceramic Tile Plate (original).

## Spaced Composite Plate (family `chobham`)
Real analogue: Chobham armour (FV 4030/4 Challenger 1, M1 Abrams).

Chobham armour (developed at the British Fighting Vehicles Research and Development Establishment, Chobham Common) is a ceramic-tile composite in a metal matrix, fitted to Challenger 1 and M1 Abrams. Its composition is classified; it is reported to give about 2 to 3 times RHA protection against shaped charges.

Game use: Ceramic in a metal matrix: more hull per tonne than plain plate. Slot D. Marks (balance figures, not derived from the analogue):
- `chobham1` Spaced Composite Plate I: tech 3, size 1, mass 18, power +0, cost 5200; hull +150, resist +0.02.
- `chobham2` Spaced Composite Plate II: tech 4, size 2, mass 40, power +0, cost 17700; hull +285, resist +0.038.
- `chobham3` Spaced Composite Plate III: tech 5, size 3, mass 81, power +0, cost 52000; hull +525, resist +0.07.
In-game name: Spaced Composite Plate (original).

## Elastomer Sandwich Plate (family `nera`)
Real analogue: Non-explosive reactive armour (NERA), steel-elastomer-steel sandwiches.

Non-explosive reactive armour is a steel, elastomer and steel sandwich. On a shaped-charge hit the elastomer layer bulges and the plates move, bending the jet. It is fitted as add-on armour to vehicles such as the Leopard 2 and Challenger 2.

Game use: Rubber between steel plates blunts hits without any explosive tiles. Slot D. Marks (balance figures, not derived from the analogue):
- `nera1` Elastomer Sandwich Plate I: tech 2, size 1, mass 12, power +0, cost 3400; hull +40, resist +0.04.
- `nera2` Elastomer Sandwich Plate II: tech 3, size 2, mass 26, power +0, cost 11550; hull +76, resist +0.076.
- `nera3` Elastomer Sandwich Plate III: tech 4, size 3, mass 54, power +0, cost 34000; hull +140, resist +0.14.
In-game name: Elastomer Sandwich Plate (original).

## Slat Cage (family `slat`)
Real analogue: Slat armour (Stryker SLAT cages against RPG-7).

Stryker SLAT cages (about 2007) are standoff bars that crush an RPG-7 nose fuze before the warhead reaches the hull, or yaw the round so its jet misses. They add little weight.

Game use: Light standoff bars. Cheap, thin protection. Slot D. Marks (balance figures, not derived from the analogue):
- `slat1` Slat Cage I: tech 1, size 1, mass 4, power +0, cost 900; hull +15, resist +0.015.
- `slat2` Slat Cage II: tech 2, size 2, mass 9, power +0, cost 3050; hull +28.5, resist +0.028.
- `slat3` Slat Cage III: tech 3, size 3, mass 18, power +0, cost 9000; hull +52.5, resist +0.052.
In-game name: Slat Cage (original).

## Rolled Steel Plate (family `rha`)
Real analogue: Rolled homogeneous armour (RHA, MIL-DTL-12560).

Rolled homogeneous armour (MIL-DTL-12560) is the baseline against which armour thickness is quoted. Density is about 7.85 g/cm3. Plain steel is heavy, cheap and well understood.

Game use: Plain armour steel. Heavy and cheap. Slot D. Marks (balance figures, not derived from the analogue):
- `rha1` Rolled Steel Plate I: tech 1, size 1, mass 17, power +0, cost 900; hull +85.
- `rha2` Rolled Steel Plate II: tech 2, size 2, mass 37, power +0, cost 3050; hull +161.5.
- `rha3` Rolled Steel Plate III: tech 3, size 3, mass 77, power +0, cost 9000; hull +297.5.
In-game name: Rolled Steel Plate (original).

## Titanium Plate (family `titanium`)
Real analogue: Ti-6Al-4V titanium plate; Project 705 Lira and Project 685 Komsomolets titanium hulls.

Ti-6Al-4V has a density of about 4.43 g/cm3 against 7.85 for steel, with strength comparable to many armour steels. The Soviet Project 705 (Alfa) and Project 685 (Komsomolets) submarines had titanium pressure hulls; Komsomolets dived to about 1,000 m.

Game use: Light for its strength; expensive to buy. Slot D. Marks (balance figures, not derived from the analogue):
- `titanium1` Titanium Plate I: tech 2, size 1, mass 9, power +0, cost 4200; hull +100.
- `titanium2` Titanium Plate II: tech 3, size 2, mass 20, power +0, cost 14300; hull +190.
- `titanium3` Titanium Plate III: tech 4, size 3, mass 41, power +0, cost 42000; hull +350.
In-game name: Titanium Plate (original).

## Nanotube Weave (family `cnt`)
Real analogue: Carbon-nanotube yarn composites (laboratory tensile strength 60-100 GPa).

Single carbon nanotubes show tensile strength of about 60 to 100 GPa in laboratory tests. Bulk yarns and composites reach only about 1 to 10 GPa so far, but they are very light, which is why the game rates the weave as light and very costly.

Game use: Woven nanotube sheet: very light, very costly. Slot D. Marks (balance figures, not derived from the analogue):
- `cnt1` Nanotube Weave I: tech 3, size 1, mass 6, power +0, cost 9000; hull +125, resist +0.02.
- `cnt2` Nanotube Weave II: tech 4, size 2, mass 13, power +0, cost 30600; hull +237.5, resist +0.038.
- `cnt3` Nanotube Weave III: tech 5, size 3, mass 27, power +0, cost 90000; hull +437.5, resist +0.07.
In-game name: Nanotube Weave (original).

## Water Wall (family `waterwall`)
Real analogue: Water and polyethylene radiation shielding (ISS crew quarters, Orion storm shelter).

Hydrogen-rich materials such as water and polyethylene are efficient shields against protons and neutrons. The ISS crew quarters and Orion's storm-shelter designs use water or polyethylene as a radiation barrier, and ISS Zvezda has polyethylene tiles.

Game use: Water jackets double as shielding. Cheap and bulky. Slot D. Marks (balance figures, not derived from the analogue):
- `waterwall1` Water Wall I: tech 1, size 1, mass 10, power +0, cost 1100; hull +45, resist +0.025.
- `waterwall2` Water Wall II: tech 2, size 2, mass 22, power +0, cost 3750; hull +85.5, resist +0.048.
- `waterwall3` Water Wall III: tech 3, size 3, mass 45, power +0, cost 11000; hull +157.5, resist +0.088.
In-game name: Water Wall (original).

## Damage-Control Lockers (family `dcteam`)
Real analogue: US Navy damage-control repair lockers and parties.

Naval damage-control parties work from repair lockers placed around a ship (the US Navy Repair Locker system) with patches, shoring, pumps and fire-fighting gear, and aim to restore buoyancy and fighting capability while under fire.

Game use: Sealed lockers of patches, pumps and crew. Slow hull repair in flight. Slot D. Marks (balance figures, not derived from the analogue):
- `dcteam1` Damage-Control Lockers I: tech 2, size 1, mass 5, power -1, cost 3200; repair +0.8.
- `dcteam2` Damage-Control Lockers II: tech 3, size 2, mass 11, power -2, cost 10900; repair +1.52.
- `dcteam3` Damage-Control Lockers III: tech 4, size 3, mass 23, power -3, cost 32000; repair +2.8.
In-game name: Damage-Control Lockers (original).

## Laser Point-Defence (family `pdlaser`)
Real analogue: Iron Beam laser counter-rocket system (Rafael), 100 kW class.

Iron Beam (Rafael, Israel) is a 100 kW-class laser counter-rocket and counter-drone system, reported entering Israeli service in 2025. It burns targets with a beam at several km, with no per-shot ammunition cost but a high electrical and thermal load.

Game use: Beam turrets that burn missiles. No ammunition; heavy on power. Slot D. Marks (balance figures, not derived from the analogue):
- `pdlaser1` Laser Point-Defence I: tech 3, size 1, mass 5, power -16, cost 8200; pd +3.
- `pdlaser2` Laser Point-Defence II: tech 4, size 2, mass 11, power -30, cost 27900; pd +6.
- `pdlaser3` Laser Point-Defence III: tech 5, size 3, mass 23, power -54, cost 82000; pd +9.
In-game name: Laser Point-Defence (original).

## Chaff Dispenser (family `chaff`)
Real analogue: Mk 36 SRBOC chaff and flare launcher (US Navy).

The Mk 36 Super Rapid Blooming Offboard Chaff (SRBOC) launcher is a six-tube 130 mm mortar firing rockets that bloom chaff or flares to seduce radar and infrared seekers. It was fitted widely to US and allied warships from the 1970s.

Game use: Rocket-launched chaff clouds confuse radar seekers. Slot D. Marks (balance figures, not derived from the analogue):
- `chaff1` Chaff Dispenser I: tech 1, size 1, mass 2, power +0, cost 1800; pd +1.
- `chaff2` Chaff Dispenser II: tech 2, size 2, mass 4, power +0, cost 6100; pd +2.
- `chaff3` Chaff Dispenser III: tech 3, size 3, mass 9, power +0, cost 18000; pd +3.
In-game name: Chaff Dispenser (original).

## Jamming Suite (family `ecm`)
Real analogue: AN/SLQ-32 electronic warfare suite (US Navy).

The AN/SLQ-32 is the US Navy's shipboard electronic warfare suite (from the 1980s) that detects emitters and jams or deceives radar seekers. It runs as passive detection with active electronic attack.

Game use: Jams seekers and trims the ship's radar signature. Slot D. Marks (balance figures, not derived from the analogue):
- `ecm1` Jamming Suite I: tech 2, size 1, mass 3, power -6, cost 4000; pd +1.5, stealth +0.04.
- `ecm2` Jamming Suite II: tech 3, size 2, mass 7, power -11, cost 13600; pd +3, stealth +0.07.
- `ecm3` Jamming Suite III: tech 4, size 3, mass 14, power -20, cost 40000; pd +4.5, stealth +0.1.
In-game name: Jamming Suite (original).

## Towed Decoys (family `decoy`)
Real analogue: AN/SLQ-25 Nixie towed torpedo decoy; BriteCloud expendable active decoy.

The AN/SLQ-25 Nixie is a towed torpedo decoy that makes noise to draw acoustic homing torpedoes. BriteCloud (Leonardo) is a 55 mm expendable active decoy fired from aircraft countermeasure dispensers to defeat radar missiles.

Game use: Towed and expendable decoys draw missiles away. Slot D. Marks (balance figures, not derived from the analogue):
- `decoy1` Towed Decoys I: tech 1, size 1, mass 3, power -2, cost 2600; pd +2.
- `decoy2` Towed Decoys II: tech 2, size 2, mass 7, power -4, cost 8850; pd +3.5.
- `decoy3` Towed Decoys III: tech 3, size 3, mass 14, power -7, cost 26000; pd +5.
In-game name: Towed Decoys (original).

## Fire-Control Array (family `phased`)
Real analogue: AN/SPY-1 phased-array radar (Aegis).

The AN/SPY-1D radar on Aegis ships uses four fixed phased arrays (each about 4,000 elements) for 360 degree coverage, tracking hundreds of targets and guiding missiles and guns.

Game use: A flat-panel array that cues point defence and doubles as a sensor. Slot D. Marks (balance figures, not derived from the analogue):
- `phased1` Fire-Control Array I: tech 3, size 1, mass 6, power -9, cost 6400; pd +2, scan +1.
- `phased2` Fire-Control Array II: tech 4, size 2, mass 13, power -17, cost 21750; pd +3.5, scan +1.
- `phased3` Fire-Control Array III: tech 5, size 3, mass 27, power -31, cost 64000; pd +5, scan +2.
In-game name: Fire-Control Array (original).

## Infrared Suppression Funnels (family `irsup`)
Real analogue: Warship infrared suppression funnels (IRSS) that cool exhaust plumes.

Warship infrared suppression systems mix the exhaust plume with cool ambient air and screen hot metal from view, cutting the infrared signature that heat-seeking missiles see (for example the US Navy's 'Black Hole' IRSS and Royal Navy Type 23 funnel designs).

Game use: Mixes exhaust with cold gas to hide the ship from heat seekers. Slot D. Marks (balance figures, not derived from the analogue):
- `irsup1` Infrared Suppression Funnels I: tech 2, size 1, mass 4, power -1, cost 3400; stealth +0.06.
- `irsup2` Infrared Suppression Funnels II: tech 3, size 2, mass 9, power -2, cost 11550; stealth +0.11.
- `irsup3` Infrared Suppression Funnels III: tech 4, size 3, mass 18, power -3, cost 34000; stealth +0.16.
In-game name: Infrared Suppression Funnels (original).
