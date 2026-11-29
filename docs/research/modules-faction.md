# Faction modules

Modules a faction sells only to pilots at Trusted standing or better (design 9.2; gate in `src/sim/progression.ts` `moduleAccess`). All are size 2, tech 3, one per lawful major faction, and each is its own family so NPC autofit never uses them. Real analogues appear only here and in each module's `ref`; in-game names are original. Figures are balance values (about 1.4x a Mk II module of the same role at about twice its price), not derived from the analogue.

## Concord Aegis Lattice (family `fac_concord`)
Real analogue: SR2S superconducting active shield study (CERN/EU FP7, 2013-15), a magnet-based radiation shield for crewed deep-space craft.
- `fac_concord`: slot D, mass 8, power -14, cost 26000; shield +240, regen +9.

## Hegemony Warplate (family `fac_hegemony`)
Real analogue: Chobham-type ceramic and steel laminate armour (1970s onward), ceramic tiles bonded between metal plates.
- `fac_hegemony`: slot D, armour, mass 16, power 0, cost 24000; hull +320, resist +0.08.

## Combine Bonded Hold (family `fac_combine`)
Real analogue: ISO intermodal containers under TIR customs seals (1959 convention), sealed cargo that crosses borders unopened.
- `fac_combine`: slot U, mass 5, power 0, cost 18000; cargo +70.

## Freehold Long-Burn Cell (family `fac_freehold`)
Real analogue: Centaur upper-stage balloon tanks, thin stainless steel held rigid by internal pressure for a very high propellant fraction.
- `fac_freehold`: slot C, mass 6, power 0, cost 16000; fuel +6, jump +0.06.

## Covenant Reliquary Scanner (family `fac_covenant`)
Real analogue: Mars Reconnaissance Orbiter SHARAD subsurface radar and CRISM imaging spectrometer (2006 onward).
- `fac_covenant`: slot U, mass 3, power -4, cost 22000; scan +3, probes +1.

## Driftborn Belt Rig (family `fac_drift`)
Real analogue: OSIRIS-REx TAGSAM touch-and-go sampling head (asteroid Bennu, 2020), a gas-driven collector for loose regolith.
- `fac_drift`: slot U, mass 8, power -4, cost 20000; drill +2, tractor +80.
