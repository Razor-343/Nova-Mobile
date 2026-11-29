# Propulsion, steering and jump modules

Drives, attitude control and jump systems (slot C). `thrust`, `speed`, `turn` and `cruise` are fractional bonuses on the hull; `jump` cuts hyperjump fuel cost (capped at 0.7); `fuel` is extra jump fuel. Every module id is named in backticks under its family. Real analogues appear only here and in each module's `ref`; in-game names are original.

## Manoeuvring Jets (family `gyro`)
Real analogue: Apollo CSM reaction-control quads (R-4D, about 445 N each).

The Apollo Command and Service Module used 16 reaction-control thrusters in four quads, each R-4D engine producing about 445 N (100 lbf). Small jets give turn authority at the cost of propellant.

Game use: Faster turning. Slot C. Marks (balance figures, not derived from the analogue):
- `gyro1` Manoeuvring Jets I: tech 1, size 1, mass 3, power -4, cost 2400; turn +0.24000000000000002.
- `gyro2` Manoeuvring Jets II: tech 2, size 2, mass 7, power -8, cost 8150; turn +0.34.
- `gyro3` Manoeuvring Jets III: tech 3, size 3, mass 14, power -14, cost 24000; turn +0.44000000000000006.
In-game name: Manoeuvring Jets (original).

## Jump Coil (family `jumptuner`)
Real analogue: Alcubierre warp metric (1994), a speculative field-tuning analogue.

No real analogue exists for a hyperjump. Alcubierre's metric (1994) is the nearest field-tuning analogy; this is explicitly speculative. The tuner raises a jump's efficiency by trimming the field that the drive generates.

Game use: Each hyperjump burns less fuel and charges faster. Slot C. Marks (balance figures, not derived from the analogue):
- `jumptuner1` Jump Coil I: tech 2, size 1, mass 5, power -5, cost 6000; jump +0.22.
- `jumptuner2` Jump Coil II: tech 3, size 2, mass 11, power -9, cost 20400; jump +0.32.
- `jumptuner3` Jump Coil III: tech 4, size 3, mass 23, power -17, cost 60000; jump +0.42000000000000004.
In-game name: Jump Coil (original).

## Cruise Stabiliser (family `cruise`)
Real analogue: Dawn spacecraft ion cruise: three NSTAR engines, about 11 km/s total delta-v.

Dawn (2007 launch) used three NSTAR ion engines to change speed by about 11 km/s, far more than any chemical probe of its size, at very low thrust. Ion cruise stabilisers raise sustained in-system speed.

Game use: Higher in-system cruise speed. Slot C. Marks (balance figures, not derived from the analogue):
- `cruise1` Cruise Stabiliser I: tech 2, size 1, mass 4, power -4, cost 4500; cruise +0.35.
- `cruise2` Cruise Stabiliser II: tech 3, size 2, mass 9, power -8, cost 15300; cruise +0.5.
- `cruise3` Cruise Stabiliser III: tech 4, size 3, mass 18, power -14, cost 45000; cruise +0.6499999999999999.
In-game name: Cruise Stabiliser (original).

## Hall Thruster (family `hall`)
Real analogue: SPT-100 and BHT-1500 Hall-effect thrusters.

The SPT-100 Hall thruster (about 1.35 kW, about 83 mN, Isp about 1,600 s, efficiency about 50 percent) flew on many Russian satellites. SpaceX Starlink satellites use krypton Hall thrusters. High efficiency saves propellant but thrust is very low.

Game use: Efficient low-thrust drive. Stretches the in-system cruise and saves fuel. Slot C. Marks (balance figures, not derived from the analogue):
- `hall1` Hall Thruster I: tech 2, size 1, mass 4, power -5, cost 3000; cruise +0.3, fuel +1.
- `hall2` Hall Thruster II: tech 3, size 2, mass 9, power -9, cost 10200; cruise +0.45, fuel +2.
- `hall3` Hall Thruster III: tech 4, size 3, mass 18, power -17, cost 30000; cruise +0.6, fuel +3.
In-game name: Hall Thruster (original).

## Gridded Ion Array (family `ionarray`)
Real analogue: NASA NEXT gridded ion thruster (6.9 kW, 236 mN).

NASA's NEXT gridded ion thruster is rated 6.9 kW, 236 mN, with Isp up to about 4,190 s. Dawn used three NSTAR ion engines to change speed by about 11 km/s over its mission. Ion engines are the most efficient but the weakest drive.

Game use: Very efficient ion engines: the best cruise, almost no push. Slot C. Marks (balance figures, not derived from the analogue):
- `ionarray1` Gridded Ion Array I: tech 2, size 1, mass 5, power -9, cost 4200; cruise +0.45, fuel +1.
- `ionarray2` Gridded Ion Array II: tech 3, size 2, mass 11, power -17, cost 14300; cruise +0.65, fuel +1.
- `ionarray3` Gridded Ion Array III: tech 4, size 3, mass 23, power -31, cost 42000; cruise +0.85, fuel +2.
In-game name: Gridded Ion Array (original).

## Variable-Impulse Plasma Drive (family `vasimr`)
Real analogue: VASIMR VX-200 (Ad Astra Rocket Company).

The VASIMR VX-200 (Ad Astra Rocket Company) was a 200 kW radio-frequency plasma engine giving about 5.7 N at Isp about 5,000 s with about 72 percent efficiency; a 100 kW, 88 hour run was demonstrated in 2015. It can trade thrust for Isp.

Game use: Throttles between thrust and efficiency. Fast and thirsty for power. Slot C. Marks (balance figures, not derived from the analogue):
- `vasimr1` Variable-Impulse Plasma Drive I: tech 4, size 1, mass 9, power -22, cost 9000; speed +0.1, cruise +0.3.
- `vasimr2` Variable-Impulse Plasma Drive II: tech 5, size 2, mass 20, power -42, cost 30600; speed +0.17, cruise +0.45.
- `vasimr3` Variable-Impulse Plasma Drive III: tech 5, size 3, mass 41, power -75, cost 90000; speed +0.24, cruise +0.6.
In-game name: Variable-Impulse Plasma Drive (original).

## Magnetoplasma Thruster (family `mpd`)
Real analogue: MPD arcjet thrusters (Space Flyer Unit, 1995).

Magnetoplasmadynamic arcjets reach Isp of roughly 2,000 to 5,000 s at 100 kW-class power in laboratory tests. A Japanese MPD thruster flew on the Space Flyer Unit in 1995, the first in-space operation of an MPD engine.

Game use: High-power plasma thruster: moderate push and top speed. Slot C. Marks (balance figures, not derived from the analogue):
- `mpd1` Magnetoplasma Thruster I: tech 3, size 1, mass 6, power -14, cost 5400; thrust +0.16, speed +0.05.
- `mpd2` Magnetoplasma Thruster II: tech 4, size 2, mass 13, power -27, cost 18350; thrust +0.24, speed +0.08.
- `mpd3` Magnetoplasma Thruster III: tech 5, size 3, mass 27, power -48, cost 54000; thrust +0.32, speed +0.11.
In-game name: Magnetoplasma Thruster (original).

## Nuclear Thermal Rocket (family `nerva`)
Real analogue: NERVA NRX-A6 nuclear thermal rocket (1967).

NERVA NRX-A6 (1967) delivered about 334 kN at Isp about 800 s and ran for about 62 minutes at full power. Nuclear thermal rockets heat hydrogen in a reactor core: high thrust and high Isp, but heavy shielding.

Game use: Hot hydrogen from a reactor core: huge thrust, very heavy. Slot C. Marks (balance figures, not derived from the analogue):
- `nerva1` Nuclear Thermal Rocket I: tech 3, size 1, mass 16, power -3, cost 7000; thrust +0.3.
- `nerva2` Nuclear Thermal Rocket II: tech 4, size 2, mass 35, power -6, cost 23800; thrust +0.42.
- `nerva3` Nuclear Thermal Rocket III: tech 5, size 3, mass 72, power -10, cost 70000; thrust +0.55.
In-game name: Nuclear Thermal Rocket (original).

## Nuclear Pulse Drive (family `orion`)
Real analogue: Project Orion nuclear pulse propulsion (General Atomics, 1958-65).

Project Orion (General Atomics, 1958 to 1965) proposed ejecting small nuclear charges behind a pusher plate. Designers estimated specific impulses of several thousand seconds with very large thrust. The 1963 Partial Test Ban Treaty ended the project.

Game use: Charges detonated behind a pusher plate. Enormous thrust, enormous mass. Slot C. Marks (balance figures, not derived from the analogue):
- `orion1` Nuclear Pulse Drive I: tech 4, size 1, mass 30, power -6, cost 12000; thrust +0.55.
- `orion2` Nuclear Pulse Drive II: tech 5, size 2, mass 66, power -11, cost 40800; thrust +0.75.
- `orion3` Nuclear Pulse Drive III: tech 5, size 3, mass 135, power -20, cost 120000; thrust +0.95.
In-game name: Nuclear Pulse Drive (original).

## Solid Booster (family `srm`)
Real analogue: Space Shuttle solid rocket booster (SRB).

Each Space Shuttle Solid Rocket Booster delivered about 12.5 MN of thrust at sea level for about 123 seconds. Once lit it could not be throttled or shut down. Solid motors store well and are simple.

Game use: Cheap, unthrottleable solid rockets. Great push per credit. Slot C. Marks (balance figures, not derived from the analogue):
- `srm1` Solid Booster I: tech 1, size 1, mass 12, power +0, cost 2000; thrust +0.28.
- `srm2` Solid Booster II: tech 2, size 2, mass 26, power +0, cost 6800; thrust +0.4.
- `srm3` Solid Booster III: tech 3, size 3, mass 54, power +0, cost 20000; thrust +0.52.
In-game name: Solid Booster (original).

## Kerolox Engine (family `kerolox`)
Real analogue: SpaceX Merlin 1D kerolox engine.

SpaceX Merlin 1D burns RP-1 kerosene with liquid oxygen: about 845 kN at sea level, Isp about 282 s at sea level and about 311 s in vacuum. It is a mature, cheap gas-generator engine.

Game use: Plain kerosene engine: dependable and cheap. Slot C. Marks (balance figures, not derived from the analogue):
- `kerolox1` Kerolox Engine I: tech 1, size 1, mass 5, power -3, cost 2200; thrust +0.2.
- `kerolox2` Kerolox Engine II: tech 2, size 2, mass 11, power -6, cost 7500; thrust +0.3.
- `kerolox3` Kerolox Engine III: tech 3, size 3, mass 23, power -10, cost 22000; thrust +0.38.
In-game name: Kerolox Engine (original).

## Methalox Engine (family `raptor`)
Real analogue: SpaceX Raptor full-flow methalox engine.

SpaceX Raptor is a full-flow staged-combustion methane and oxygen engine: about 2.3 MN at sea level in the Raptor 2 version, Isp about 330 s at sea level. High chamber pressure gives high thrust in a compact engine.

Game use: High-pressure methane engine: strong and compact. Slot C. Marks (balance figures, not derived from the analogue):
- `raptor1` Methalox Engine I: tech 3, size 1, mass 6, power -5, cost 4200; thrust +0.28.
- `raptor2` Methalox Engine II: tech 4, size 2, mass 13, power -9, cost 14300; thrust +0.4.
- `raptor3` Methalox Engine III: tech 5, size 3, mass 27, power -17, cost 42000; thrust +0.52.
In-game name: Methalox Engine (original).

## Hydrolox Upper-Stage Engine (family `rl10`)
Real analogue: Aerojet Rocketdyne RL10 hydrolox upper-stage engine.

The RL10 (Aerojet Rocketdyne) is a liquid hydrogen and oxygen upper-stage engine of about 100 to 110 kN with Isp about 450 to 465 s in vacuum. It has flown since the 1960s on Centaur stages. Hydrogen gives high efficiency but low thrust.

Game use: Gentle but thrifty: modest thrust and a longer reach on the same fuel. Slot C. Marks (balance figures, not derived from the analogue):
- `rl101` Hydrolox Upper-Stage Engine I: tech 2, size 1, mass 4, power -4, cost 3600; thrust +0.12, fuel +1.
- `rl102` Hydrolox Upper-Stage Engine II: tech 3, size 2, mass 9, power -8, cost 12250; thrust +0.2, fuel +2.
- `rl103` Hydrolox Upper-Stage Engine III: tech 4, size 3, mass 18, power -14, cost 36000; thrust +0.28, fuel +3.
In-game name: Hydrolox Upper-Stage Engine (original).

## Solar Sail (family `solarsail`)
Real analogue: IKAROS (JAXA, 2010) and LightSail 2 solar sails.

IKAROS (JAXA, 2010) unfolded a 14 m by 14 m polyimide sail (about 196 square metres) and demonstrated solar sailing. LightSail 2 (2019) used a 32 square metre sail. Radiation pressure at 1 AU is only about 9 micronewtons per square metre for a perfect reflector.

Game use: A thin reflective sail. Free push in sunlight, nothing in the dark. Slot C. Marks (balance figures, not derived from the analogue):
- `solarsail1` Solar Sail I: tech 1, size 1, mass 1, power +0, cost 1600; cruise +0.2.
- `solarsail2` Solar Sail II: tech 2, size 2, mass 2, power +0, cost 5450; cruise +0.3.
- `solarsail3` Solar Sail III: tech 3, size 3, mass 5, power +0, cost 16000; cruise +0.45.
In-game name: Solar Sail (original).

## Magnetic Sail (family `magsail`)
Real analogue: Magsail (Zubrin and Andrews, 1991).

Zubrin and Andrews proposed the magsail in 1991: a superconducting loop tens of kilometres across whose magnetic field interacts with the solar wind or interstellar medium to produce thrust or drag. It has never been built.

Game use: A superconducting loop that pushes against the solar wind. Slot C. Marks (balance figures, not derived from the analogue):
- `magsail1` Magnetic Sail I: tech 2, size 1, mass 4, power -4, cost 3800; cruise +0.3.
- `magsail2` Magnetic Sail II: tech 3, size 2, mass 9, power -8, cost 12900; cruise +0.45.
- `magsail3` Magnetic Sail III: tech 4, size 3, mass 18, power -14, cost 38000; cruise +0.65.
In-game name: Magnetic Sail (original).

## Hypergolic Thruster Quads (family `hypergol`)
Real analogue: Space Shuttle primary reaction control system (870 lbf thrusters).

The Space Shuttle's primary reaction control thrusters gave about 3.87 kN (870 lbf) each, burning monomethylhydrazine and nitrogen tetroxide, which ignite on contact. Hypergolic thrusters start instantly and reliably but use toxic propellant.

Game use: Instant-start storable thrusters. Strong turning, burns propellant. Slot C. Marks (balance figures, not derived from the analogue):
- `hypergol1` Hypergolic Thruster Quads I: tech 1, size 1, mass 3, power -3, cost 2000; turn +0.2.
- `hypergol2` Hypergolic Thruster Quads II: tech 2, size 2, mass 7, power -6, cost 6800; turn +0.3.
- `hypergol3` Hypergolic Thruster Quads III: tech 3, size 3, mass 14, power -10, cost 20000; turn +0.4.
In-game name: Hypergolic Thruster Quads (original).

## Control-Moment Gyros (family `cmg`)
Real analogue: ISS control moment gyroscopes (CMGs).

The ISS carries four control moment gyroscopes on the Z1 truss, each a spinning flywheel of about 270 kg that gimbals to produce torque with no propellant. They hold orientation and are desaturated by thrusters occasionally.

Game use: Spinning flywheels that turn the ship without propellant. Heavy. Slot C. Marks (balance figures, not derived from the analogue):
- `cmg1` Control-Moment Gyros I: tech 2, size 1, mass 7, power -5, cost 3600; turn +0.3.
- `cmg2` Control-Moment Gyros II: tech 3, size 2, mass 15, power -9, cost 12250; turn +0.45.
- `cmg3` Control-Moment Gyros III: tech 4, size 3, mass 32, power -17, cost 36000; turn +0.6.
In-game name: Control-Moment Gyros (original).

## Thrust-Vectoring Nozzles (family `vector`)
Real analogue: F-22 F119 two-dimensional thrust-vectoring nozzle; X-31.

The F-22's Pratt and Whitney F119 engines have two-dimensional thrust-vectoring nozzles (about 20 degrees pitch). The Rockwell-MBB X-31 (1990 to 1995) demonstrated post-stall manoeuvring using thrust vectoring paddles.

Game use: Steerable nozzles add agility and a little push. Slot C. Marks (balance figures, not derived from the analogue):
- `vector1` Thrust-Vectoring Nozzles I: tech 2, size 1, mass 5, power -4, cost 4600; turn +0.2, thrust +0.05.
- `vector2` Thrust-Vectoring Nozzles II: tech 3, size 2, mass 11, power -8, cost 15650; turn +0.3, thrust +0.08.
- `vector3` Thrust-Vectoring Nozzles III: tech 4, size 3, mass 23, power -14, cost 46000; turn +0.4, thrust +0.11.
In-game name: Thrust-Vectoring Nozzles (original).

## Pulsed Fusion Drive (family `fusiondrive`)
Real analogue: Project Daedalus (British Interplanetary Society, 1973-78) fusion rocket.

Project Daedalus (British Interplanetary Society, 1973 to 1978) designed an uncrewed interstellar probe of about 54,000 tonnes using deuterium and helium-3 pellets ignited by electron beams in a magnetic nozzle, reaching about 12 percent of light speed. Pulsed fusion drives remain studies.

Game use: Pellets of fusion fuel burned in a magnetic nozzle: strong push and top speed. Slot C. Marks (balance figures, not derived from the analogue):
- `fusiondrive1` Pulsed Fusion Drive I: tech 4, size 1, mass 20, power -12, cost 14000; thrust +0.4, speed +0.12.
- `fusiondrive2` Pulsed Fusion Drive II: tech 5, size 2, mass 44, power -23, cost 47600; thrust +0.55, speed +0.18.
- `fusiondrive3` Pulsed Fusion Drive III: tech 5, size 3, mass 90, power -41, cost 140000; thrust +0.7, speed +0.24.
In-game name: Pulsed Fusion Drive (original).

## Warp Ring (family `warpring`)
Real analogue: Alcubierre metric (1994) and the White toroidal warp-ring variant (NASA, 2011).

Miguel Alcubierre's metric (1994) describes a bubble that contracts space ahead and expands it behind. Harold White (NASA Eagleworks, 2011) proposed a toroidal ring geometry that cut the required negative energy from about a Jupiter mass to about the mass-energy of a small spacecraft such as Voyager 1 (about 700 kg). No experiment confirms it.

Game use: A toroid that bends space around the hull. Each jump costs less fuel. Slot C. Marks (balance figures, not derived from the analogue):
- `warpring1` Warp Ring I: tech 4, size 1, mass 8, power -18, cost 12000; jump +0.2.
- `warpring2` Warp Ring II: tech 5, size 2, mass 18, power -34, cost 40800; jump +0.3.
- `warpring3` Warp Ring III: tech 5, size 3, mass 36, power -61, cost 120000; jump +0.4.
In-game name: Warp Ring (original).

## Subspace Tunnel Coil (family `krasnikov`)
Real analogue: Krasnikov tube (1995).

Sergei Krasnikov (1995) described a tube of altered spacetime built behind a ship that allows fast return trips along the tube, but one-way travel remains slower than light until the tube exists. It is a theoretical construct.

Game use: Builds a flat shortcut behind the ship. Cheaper jumps, small gain. Slot C. Marks (balance figures, not derived from the analogue):
- `krasnikov1` Subspace Tunnel Coil I: tech 3, size 1, mass 6, power -10, cost 9000; jump +0.16.
- `krasnikov2` Subspace Tunnel Coil II: tech 4, size 2, mass 13, power -19, cost 30600; jump +0.26.
- `krasnikov3` Subspace Tunnel Coil III: tech 5, size 3, mass 27, power -34, cost 90000; jump +0.36.
In-game name: Subspace Tunnel Coil (original).

## Throat Stabiliser (family `wormhole`)
Real analogue: Morris-Thorne traversable wormhole (1988).

Morris and Thorne (1988) showed that traversable wormholes are consistent with general relativity if the throat is held open with exotic matter of negative energy density. The Casimir effect shows tiny regions of negative energy density exist, but nothing at that scale.

Game use: Holds a throat open with exotic matter. Cheaper jumps and a larger tank. Slot C. Marks (balance figures, not derived from the analogue):
- `wormhole1` Throat Stabiliser I: tech 4, size 1, mass 10, power -20, cost 16000; jump +0.25, fuel +1.
- `wormhole2` Throat Stabiliser II: tech 5, size 2, mass 22, power -38, cost 54400; jump +0.35, fuel +1.
- `wormhole3` Throat Stabiliser III: tech 5, size 3, mass 45, power -68, cost 160000; jump +0.45, fuel +2.
In-game name: Throat Stabiliser (original).
