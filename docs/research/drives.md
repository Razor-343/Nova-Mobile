# Drive modules (`kind: 'drive'`)

Analogues for the prototype's `thruster` and `overdrive` module families:

- Main thruster: chemical bipropellant main engines (Space Shuttle RS-25: about 2.28 MN thrust at sea level in vacuum-optimised form, Isp about 452 s).
- Efficiency/cruise: gridded ion thrusters (NSTAR on Deep Space 1: about 92 mN, Isp about 3,100 s, 2.3 kW).

The prototype's drive stats are balance values (acceleration, top speed bonuses) and are not derived from these; the real figures set the intended trade-off: high thrust and low Isp versus low thrust and high Isp. Future physics (addendum A2) will derive delta-v from them. See `scaling.md`.

## Module ids: main thrusters and overdrives
Game modules for the analogues above. `thruster` (Main Thruster) follows the chemical main-engine analogue, `overdrive` (Engine Overdrive) the efficient-drive analogue. Further drives are in `modules-propulsion.md`.

- `thruster1` Main Thruster I: tech 1, size 1, mass 6, power -6, cost 3200; thrust +0.24000000000000002.
- `thruster2` Main Thruster II: tech 2, size 2, mass 13, power -11, cost 10900; thrust +0.34.
- `thruster3` Main Thruster III: tech 3, size 3, mass 27, power -20, cost 32000; thrust +0.44000000000000006.
- `overdrive1` Engine Overdrive I: tech 2, size 1, mass 5, power -8, cost 5000; speed +0.14.
- `overdrive2` Engine Overdrive II: tech 3, size 2, mass 11, power -15, cost 17000; speed +0.2.
- `overdrive3` Engine Overdrive III: tech 4, size 3, mass 23, power -27, cost 50000; speed +0.26.
