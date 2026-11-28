# Power and energy storage modules

Reactors, generators and energy stores (slot C). `eregen` is weapon-energy recovery per second, `ecap` the energy store; the module `power` figure is the electrical output (+) or draw (-) in game power units. Every module id is named in backticks under its family. Real analogues appear only here and in each module's `ref`; in-game names are original.

## Fusion Reactor (family `reactor`)
Real analogue: ITER-class tokamak fusion reactor; JET and Wendelstein 7-X as stepping stones.

ITER (Cadarache, under construction) is a tokamak designed for 500 MW of fusion power at Q = 10. JET and Wendelstein 7-X are real stepping stones. The game reactor is a mature fusion plant.

Game use: More power for systems, and faster weapon energy recovery. Slot C. Marks (balance figures, not derived from the analogue):
- `reactor1` Fusion Reactor I: tech 1, size 1, mass 8, power +26, cost 3500; eregen +7.
- `reactor2` Fusion Reactor II: tech 2, size 2, mass 18, power +49, cost 11900; eregen +13.299999999999999.
- `reactor3` Fusion Reactor III: tech 3, size 3, mass 36, power +88, cost 35000; eregen +24.5.
In-game name: Fusion Reactor (original).

## Capacitor Bank (family `capacitor`)
Real analogue: Pulse-power capacitor banks: NIF (about 400 MJ stored) and the Sandia Z machine (about 22 MJ).

The NIF's capacitor banks store about 400 MJ to drive its flash lamps. The Sandia Z machine releases about 22 MJ in about 100 ns. Capacitor banks are the standard way to store weapon energy for pulsed devices.

Game use: Stores more weapon energy. Slot C. Marks (balance figures, not derived from the analogue):
- `capacitor1` Capacitor Bank I: tech 1, size 1, mass 4, power -1, cost 2200; ecap +90.
- `capacitor2` Capacitor Bank II: tech 2, size 2, mass 9, power -2, cost 7500; ecap +171.
- `capacitor3` Capacitor Bank III: tech 3, size 3, mass 18, power -3, cost 22000; ecap +315.
In-game name: Capacitor Bank (original).

## Fission Pile (family `fission`)
Real analogue: SNAP-10A, TOPAZ-II and Kilopower (KRUSTY) space fission reactors.

SNAP-10A (US, launched 1965) was the first space reactor and made about 0.6 kWe. The KRUSTY ground test (2018) ran a 1 kWe Kilopower core, with 1 to 10 kWe the design range. TOPAZ-II (Soviet) made about 5 to 6 kWe. Fission is cheap and compact for its energy but needs heavy radiation shielding.

Game use: A compact fission pile behind heavy shielding. Cheap power, slow energy recovery. Slot C. Marks (balance figures, not derived from the analogue):
- `fission1` Fission Pile I: tech 2, size 1, mass 12, power +18, cost 2400; eregen +4.
- `fission2` Fission Pile II: tech 3, size 2, mass 26, power +34, cost 8150; eregen +7.6.
- `fission3` Fission Pile III: tech 4, size 3, mass 54, power +61, cost 24000; eregen +14.
In-game name: Fission Pile (original).

## Isotope Battery (family `rtg`)
Real analogue: Multi-Mission RTG (MMRTG) and GPHS-RTG radioisotope generators.

The MMRTG (Curiosity, Perseverance) gives about 110 We at launch for about 45 kg. The GPHS-RTG (Cassini, New Horizons) gives about 300 We for about 56 kg. Both run on Pu-238 decay heat, so output is small and steady but very costly per watt.

Game use: Decay-heat thermoelectrics: tiny, silent and expensive per watt. Slot C. Marks (balance figures, not derived from the analogue):
- `rtg1` Isotope Battery I: tech 2, size 1, mass 3, power +6, cost 5200; eregen +1.
- `rtg2` Isotope Battery II: tech 3, size 2, mass 7, power +11, cost 17700; eregen +1.9.
- `rtg3` Isotope Battery III: tech 4, size 3, mass 14, power +20, cost 52000; eregen +3.5.
In-game name: Isotope Battery (original).

## Tokamak Core (family `tokamak`)
Real analogue: ITER-class tokamak; JET fusion experiments.

ITER is designed for 500 MW of fusion power from 50 MW of heating (Q = 10). JET produced about 16 MW of fusion power in 1997 (Q about 0.67) and a record 69 MJ in a single pulse in 2023. Tokamaks run pulsed and need very large magnets.

Game use: Magnetic-confinement fusion with big output and fast energy recovery. Heavy. Slot C. Marks (balance figures, not derived from the analogue):
- `tokamak1` Tokamak Core I: tech 3, size 1, mass 14, power +36, cost 6800; eregen +10.
- `tokamak2` Tokamak Core II: tech 4, size 2, mass 31, power +68, cost 23100; eregen +19.
- `tokamak3` Tokamak Core III: tech 5, size 3, mass 63, power +122, cost 68000; eregen +35.
In-game name: Tokamak Core (original).

## Stellarator Core (family `stellarator`)
Real analogue: Wendelstein 7-X stellarator (Max Planck IPP).

Wendelstein 7-X (Greifswald, first plasma 2015) is a superconducting stellarator built for steady-state discharges lasting tens of minutes. Its twisted coils confine plasma without a driven plasma current, which is why the game gives it steadier, not faster, energy recovery than a tokamak.

Game use: Steady-state fusion: the most power per core, gentle energy recovery. Slot C. Marks (balance figures, not derived from the analogue):
- `stellarator1` Stellarator Core I: tech 3, size 1, mass 16, power +44, cost 7600; eregen +6.
- `stellarator2` Stellarator Core II: tech 4, size 2, mass 35, power +84, cost 25850; eregen +11.4.
- `stellarator3` Stellarator Core III: tech 5, size 3, mass 72, power +150, cost 76000; eregen +21.
In-game name: Stellarator Core (original).

## Solar Array (family `solar`)
Real analogue: ISS photovoltaic arrays; Orion and Juno solar wings.

The ISS arrays deliver roughly 84 to 120 kW in total (about 120 kW peak). Solar arrays have no fuel and almost no mass, but power falls with the square of distance from the star.

Game use: Deployable panels. Weak, but weightless and cheap. Slot C. Marks (balance figures, not derived from the analogue):
- `solar1` Solar Array I: tech 1, size 1, mass 2, power +8, cost 1400; eregen +1.
- `solar2` Solar Array II: tech 2, size 2, mass 4, power +15, cost 4750; eregen +1.9.
- `solar3` Solar Array III: tech 3, size 3, mass 9, power +27, cost 14000; eregen +3.5.
In-game name: Solar Array (original).

## Flywheel Store (family `flywheel`)
Real analogue: Beacon Power flywheel energy storage; NASA G2 flywheel.

Beacon Power flywheels store about 25 kWh and deliver 100 kW each, spinning at up to about 16,000 rpm. NASA's G2 flywheel project studied the same idea for spacecraft energy storage and attitude control.

Game use: Spinning-mass energy store: moderate capacity, quick release. Slot C. Marks (balance figures, not derived from the analogue):
- `flywheel1` Flywheel Store I: tech 2, size 1, mass 6, power -1, cost 2400; ecap +60, eregen +3.
- `flywheel2` Flywheel Store II: tech 3, size 2, mass 13, power -2, cost 8150; ecap +114, eregen +5.7.
- `flywheel3` Flywheel Store III: tech 4, size 3, mass 27, power -3, cost 24000; ecap +210, eregen +10.5.
In-game name: Flywheel Store (original).

## Supercapacitor Stack (family `supercap`)
Real analogue: Electric double-layer supercapacitors (Maxwell BCAP3000 class).

A Maxwell BCAP3000 cell is 3,000 F at 2.7 V, which stores about 11 kJ (3 Wh). Specific energy is roughly 5 Wh/kg against 150 to 250 Wh/kg for lithium-ion, but power density is far higher, so a supercapacitor recovers energy quickly and holds little.

Game use: A small store that recovers weapon energy very quickly. Slot C. Marks (balance figures, not derived from the analogue):
- `supercap1` Supercapacitor Stack I: tech 2, size 1, mass 3, power -2, cost 2800; ecap +70, eregen +5.
- `supercap2` Supercapacitor Stack II: tech 3, size 2, mass 7, power -4, cost 9500; ecap +133, eregen +9.5.
- `supercap3` Supercapacitor Stack III: tech 4, size 3, mass 14, power -7, cost 28000; ecap +245, eregen +17.5.
In-game name: Supercapacitor Stack (original).

## Lithium Cell Bank (family `liion`)
Real analogue: Lithium-ion 18650 cell packs (Panasonic NCR18650B class).

Good 18650 lithium-ion cells reach about 250 Wh/kg at cell level (Panasonic NCR18650B, 3.4 Ah, about 243 Wh/kg). Packs add structure and cooling, so a bank gives deep storage but modest discharge power.

Game use: Cheap, dense energy store. Slow to recover but deep. Slot C. Marks (balance figures, not derived from the analogue):
- `liion1` Lithium Cell Bank I: tech 1, size 1, mass 6, power +0, cost 1600; ecap +130.
- `liion2` Lithium Cell Bank II: tech 2, size 2, mass 13, power +0, cost 5450; ecap +247.
- `liion3` Lithium Cell Bank III: tech 3, size 3, mass 27, power +0, cost 16000; ecap +455.
In-game name: Lithium Cell Bank (original).

## Solid-State Cell Bank (family `solidstate`)
Real analogue: Solid-state lithium-metal cells (QuantumScape and Toyota programmes).

Solid-state lithium-metal cells (QuantumScape, Toyota and others) target about 400 Wh/kg or more at cell level in laboratory and pilot lines. They promise denser, safer storage than liquid-electrolyte lithium-ion.

Game use: Next-generation cells: deeper and lighter than lithium. Slot C. Marks (balance figures, not derived from the analogue):
- `solidstate1` Solid-State Cell Bank I: tech 3, size 1, mass 4, power +0, cost 4400; ecap +170.
- `solidstate2` Solid-State Cell Bank II: tech 4, size 2, mass 9, power +0, cost 14950; ecap +323.
- `solidstate3` Solid-State Cell Bank III: tech 5, size 3, mass 18, power +0, cost 44000; ecap +595.
In-game name: Solid-State Cell Bank (original).

## MHD Topping Cycle (family `mhd`)
Real analogue: U-25 MHD plant (Moscow, 1971) and combined-cycle MHD topping studies.

The Soviet U-25 plant (Moscow, 1971) generated about 20 MW from a coal-fired plasma channel. Magnetohydrodynamic topping cycles are studied as a way to push combined-cycle efficiency towards about 60 percent.

Game use: A magnetohydrodynamic channel on a hot core. Big output, fast recovery. Slot C. Marks (balance figures, not derived from the analogue):
- `mhd1` MHD Topping Cycle I: tech 3, size 1, mass 10, power +30, cost 6000; eregen +8.
- `mhd2` MHD Topping Cycle II: tech 4, size 2, mass 22, power +57, cost 20400; eregen +15.2.
- `mhd3` MHD Topping Cycle III: tech 5, size 3, mass 45, power +102, cost 60000; eregen +28.
In-game name: MHD Topping Cycle (original).

## Inertial Fusion Core (family `icf`)
Real analogue: National Ignition Facility inertial-confinement fusion (3.15 MJ yield, 2022).

At the National Ignition Facility on 5 December 2022, 2.05 MJ of laser energy on target produced 3.15 MJ of fusion yield, the first fusion gain in a laboratory. The facility's capacitor banks and lasers make each shot a pulsed, high-peak event.

Game use: Pulsed fusion: a large store and brisk recovery. Slot C. Marks (balance figures, not derived from the analogue):
- `icf1` Inertial Fusion Core I: tech 4, size 1, mass 12, power +40, cost 9000; eregen +12, ecap +40.
- `icf2` Inertial Fusion Core II: tech 5, size 2, mass 26, power +76, cost 30600; eregen +22.8, ecap +76.
- `icf3` Inertial Fusion Core III: tech 5, size 3, mass 54, power +136, cost 90000; eregen +42, ecap +140.
In-game name: Inertial Fusion Core (original).
