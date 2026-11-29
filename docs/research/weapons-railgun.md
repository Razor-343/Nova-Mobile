# Railguns

Capacitor-fed electromagnetic launchers. Slug energy is E = m v^2 / 2; heat per shot assumes about 35% electrical efficiency, so waste heat is roughly twice the muzzle energy in kJ.

## `rail25` - Longarm LR-25 Skirmish Rail
Real analogue: Low-energy railgun (scaled down from the BAE Systems / US Navy EMRG demonstrator).

Scaled 25 mm: slug about 0.6 kg at 2.2 km/s, about 1.5 MJ. Charge time about 3 s.

Hardpoint S, calibre 25 mm, default ammo `rail-ferrous`. Scaling: range 25,000 m x `DIST_SCALE` 0.05 = 1,250 units; velocity 2,200 m/s x `SPEED_SCALE` 0.75 = 1,650 u/s. See `scaling.md`.
In-game name: Longarm LR-25 Skirmish Rail (original).

## `rail40` - Longarm LR-40 Light Railgun
Real analogue: US Navy/BAE electromagnetic railgun (EMRG) demonstrator, 32 MJ, ~2.5 km/s.

Muzzle energy: 32 MJ (the rated design point). Muzzle velocity about 2.5 km/s (Mach 7 to 7.5). Projectile: the hypervelocity projectile (HVP) is about 13 lb (5.9 kg) in service concept; EMRG test slugs were about 10 kg. Range: over 160 km claimed for the full-size naval gun; game uses 40 km for a 40 mm light mount. Practical limits: bore wear (barrel life of tens of shots in early tests), heavy capacitor banks and rail heating dominate real designs. Game weapon is a deliberately scaled-down "light" version (40 mm, 2.5 kg slug); the muzzle energy at 2,500 m/s is about 7.8 MJ.

Hardpoint M, calibre 40 mm, default ammo `rail-ferrous`. Scaling: range 40,000 m x `DIST_SCALE` 0.05 = 2,000 units; velocity 2,500 m/s x `SPEED_SCALE` 0.75 = 1,875 u/s. See `scaling.md`.
In-game name: Longarm LR-40 Light Railgun (original).

## `rail60` - Longarm LR-60 Naval Railgun
Real analogue: General Atomics / BAE EMRG, 32 MJ class (full-size naval gun).

Scaled 60 mm: slug about 8.4 kg, about 26 MJ at 2.5 km/s. Charge about 6 s.

Hardpoint L, calibre 60 mm, default ammo `rail-ferrous`. Scaling: range 60,000 m x `DIST_SCALE` 0.05 = 3,000 units; velocity 2,500 m/s x `SPEED_SCALE` 0.75 = 1,875 u/s. See `scaling.md`.
In-game name: Longarm LR-60 Naval Railgun (original).

## `rail90` - Longarm LR-90 Heavy Railgun
Real analogue: EMRG scaled to 64 MJ (Office of Naval Research design goals).

Scaled 90 mm: slug about 28 kg, about 95 MJ at 2.6 km/s; ONR targeted 64 MJ at the muzzle for the full-size system.

Hardpoint L, calibre 90 mm, default ammo `rail-sabot`. Scaling: range 90,000 m x `DIST_SCALE` 0.05 = 4,500 units; velocity 2,600 m/s x `SPEED_SCALE` 0.75 = 1,950 u/s. See `scaling.md`.
In-game name: Longarm LR-90 Heavy Railgun (original).

## `rail120` - Ironwright XR-120 Capital Railgun
Real analogue: EMRG scaled up (120 mm bore; 32-64 MJ class design points).

Scaled 120 mm: slug about 67 kg, about 260 MJ at 2.8 km/s. Charge about 14 s.

Hardpoint XL, calibre 120 mm, default ammo `rail-sabot`. Scaling: range 150,000 m x `DIST_SCALE` 0.05 = 7,500 units; velocity 2,800 m/s x `SPEED_SCALE` 0.75 = 2,100 u/s. See `scaling.md`.
In-game name: Ironwright XR-120 Capital Railgun (original).

## `rail200` - Ironwright XR-200 Siege Railgun
Real analogue: Extrapolated large EMRG (no real counterpart); 16 in Mk 7 gun for energy comparison.

Scaled 200 mm: slug about 312 kg, about 1.4 GJ at 3 km/s. Compared with the 16 in Mk 7 shell (1,225 kg at 820 m/s, about 410 MJ).

Hardpoint XL, calibre 200 mm, default ammo `tungsten-slug`. Scaling: range 250,000 m x `DIST_SCALE` 0.05 = 12,500 units; velocity 3,000 m/s x `SPEED_SCALE` 0.75 = 2,250 u/s. See `scaling.md`.
In-game name: Ironwright XR-200 Siege Railgun (original).

## `rail400` - Meridian Spinal Lance
Real analogue: Spinal-mount railgun concept (hull-length accelerator); no operational analogue.

Scaled 400 mm: slug about 2.5 t, about 15 GJ at 3.5 km/s. Recoil on a light hull is catastrophic: momentum about 8.8 MN.s.

Hardpoint Spinal, calibre 400 mm, default ammo `rail-sabot`. Scaling: range 500,000 m x `DIST_SCALE` 0.05 = 25,000 units; velocity 3,500 m/s x `SPEED_SCALE` 0.75 = 2,625 u/s. See `scaling.md`.
In-game name: Meridian Spinal Lance (original).

## `rail800` - Judgement Spinal Cannon
Real analogue: Hypothetical super-spinal accelerator; no real analogue.

Scaled 800 mm: slug about 20 t, about 160 GJ at 4 km/s.

Hardpoint Spinal, calibre 800 mm, default ammo `tungsten-slug`. Scaling: range 800,000 m x `DIST_SCALE` 0.05 = 40,000 units; velocity 4,000 m/s x `SPEED_SCALE` 0.75 = 3,000 u/s. See `scaling.md`.
In-game name: Judgement Spinal Cannon (original).

## `rail12` - Quill-12 Hyper Rail
Real analogue: Australian National University homopolar-powered railgun (Marshall, 1978) and SDI-era hypervelocity railguns (Lawrence Livermore, Sandia).

ANU: a 500 MJ homopolar generator accelerated a 3 g projectile to about 5.9 km/s in 1978, the record at the time. Game slug is much heavier and slower.

Game role: Tiny rail with a short barrel and extreme velocity. A needle of metal that tears through light craft.

Hardpoint XS, calibre 12 mm, default ammo `rail-ferrous`. Scaling: range 20,000 m x `DIST_SCALE` 0.05 = 1,000 units; velocity 4,200 m/s x `SPEED_SCALE` 0.75 = 3,150 u/s. See `scaling.md`.
In-game name: Quill-12 Hyper Rail (original).

## `rail16` - Dart-16 Needle Rail
Real analogue: SDI-era (1980s) hypervelocity railgun experiments, Lawrence Livermore and Sandia National Laboratories.

Small-bore laboratory railguns launched gram-class projectiles at 4 to 7 km/s using pulsed-power banks; the programmes studied kinetic anti-satellite and missile defence.

Game role: Small repeating rail with very high velocity and low heat. Needs steady power more than big capacitors.

Hardpoint S, calibre 16 mm, default ammo `rail-ferrous`. Scaling: range 25,000 m x `DIST_SCALE` 0.05 = 1,250 units; velocity 3,800 m/s x `SPEED_SCALE` 0.75 = 2,850 u/s. See `scaling.md`.
In-game name: Dart-16 Needle Rail (original).

## `rail20` - Longarm LR-20 Repeater
Real analogue: General Atomics Blitzer railgun (air-defence oriented, shown 2014).

Blitzer was a General Atomics electromagnetic railgun design aimed at missile and aircraft defence; a lower-energy, higher-rate design point than the 32 MJ naval gun. Figures here are scaled estimates.

Game role: Light railgun with a quick charge. Flatter and quicker than the 25 mm skirmish rail; the short-range sniper.

Hardpoint S, calibre 20 mm, default ammo `rail-ferrous`. Scaling: range 20,000 m x `DIST_SCALE` 0.05 = 1,000 units; velocity 2,000 m/s x `SPEED_SCALE` 0.75 = 1,500 u/s. See `scaling.md`.
In-game name: Longarm LR-20 Repeater (original).

## `rail32` - Longarm LR-32 Range Rail
Real analogue: Institute for Advanced Technology (University of Texas at Austin) research railguns, megajoule class.

IAT and Center for Electromechanics research guns launched kilogram-class projectiles in the 2 to 3 km/s range with multi-megajoule pulse-power; rough design-point only.

Game role: Mid-light rail with long range for its size. A good fit for corvette-class hulls.

Hardpoint S, calibre 32 mm, default ammo `rail-ferrous`. Scaling: range 32,000 m x `DIST_SCALE` 0.05 = 1,600 units; velocity 2,300 m/s x `SPEED_SCALE` 0.75 = 1,725 u/s. See `scaling.md`.
In-game name: Longarm LR-32 Range Rail (original).

## `rail50` - Lancer LR-50 Rail
Real analogue: Naval Surface Warfare Center Dahlgren / BAE EMRG laboratory records: 10 MJ (2008), 33 MJ (December 2010).

Dahlgren recorded about 10 MJ muzzle energy in 2008 and 33 MJ in December 2010, firing a 3.2 kg projectile at about 2.5 km/s from a 32 MJ-class gun.

Game role: Mid-weight naval rail at the Dahlgren record energy. Fast enough to engage fighters at range.

Hardpoint M, calibre 50 mm, default ammo `rail-ferrous`. Scaling: range 50,000 m x `DIST_SCALE` 0.05 = 2,500 units; velocity 2,500 m/s x `SPEED_SCALE` 0.75 = 1,875 u/s. See `scaling.md`.
In-game name: Lancer LR-50 Rail (original).

## `rail55` - Lancer LR-55 Rapid Rail
Real analogue: Office of Naval Research EMRG design goal of 10 rounds per minute.

ONR set a goal of 10 rounds per minute from the 32 MJ gun, with a barrel life of order a thousand shots; the game rate sits slightly above that goal.

Game role: Medium rail tuned for rate: short charge, short range, heavy cooling. A rapid-fire answer to fighter swarms.

Hardpoint M, calibre 55 mm, default ammo `rail-ferrous`. Scaling: range 35,000 m x `DIST_SCALE` 0.05 = 1,750 units; velocity 2,400 m/s x `SPEED_SCALE` 0.75 = 1,800 u/s. See `scaling.md`.
In-game name: Lancer LR-55 Rapid Rail (original).

## `rail80` - Lancer LR-80 Reach Rail
Real analogue: ONR EMRG long-range goal: guided projectile out to about 100 nautical miles.

The programme set a goal of striking targets out to about 100 nautical miles (185 km) with a guided hypervelocity projectile, muzzle velocity above 2.5 km/s.

Game role: Long-barrelled sabot rail. Enormous reach for its calibre at the price of charge time and heat.

Hardpoint L, calibre 80 mm, default ammo `rail-sabot`. Scaling: range 100,000 m x `DIST_SCALE` 0.05 = 5,000 units; velocity 2,900 m/s x `SPEED_SCALE` 0.75 = 2,175 u/s. See `scaling.md`.
In-game name: Lancer LR-80 Reach Rail (original).

## `rail110` - Bulwark LR-110 Ship Rail
Real analogue: EMRG ship integration studies (JHSV USNS Millinocket test plan, 2016; DDG 1000 Zumwalt-class, about 78 MW installed).

The Navy planned an at-sea EMRG test on USNS Millinocket (cancelled). Zumwalt-class ships have about 78 MW of installed electrical power, the margin that makes a rail plausible.

Game role: Full-size ship rail with tungsten slugs. Power-hungry; needs a good reactor.

Hardpoint L, calibre 110 mm, default ammo `tungsten-slug`. Scaling: range 80,000 m x `DIST_SCALE` 0.05 = 4,000 units; velocity 2,400 m/s x `SPEED_SCALE` 0.75 = 1,800 u/s. See `scaling.md`.
In-game name: Bulwark LR-110 Ship Rail (original).

## `rail150` - Bulwark LR-150 Heavy Rail
Real analogue: Extrapolated large-bore EMRG (no real counterpart); 64 MJ design point and beyond.

The 32 MJ gun is the largest built; the 64 MJ point was the stated upper design goal. A 150 mm bore is an extrapolation.

Game role: Heavy slow-charging rail with long reach. A cruiser-class main gun.

Hardpoint XL, calibre 150 mm, default ammo `rail-sabot`. Scaling: range 200,000 m x `DIST_SCALE` 0.05 = 10,000 units; velocity 2,900 m/s x `SPEED_SCALE` 0.75 = 2,175 u/s. See `scaling.md`.
In-game name: Bulwark LR-150 Heavy Rail (original).

## `rail250` - Bulwark LR-250 Fleet Rail
Real analogue: Extrapolated large-bore railgun; 16-inch Mk 7 muzzle energy (about 160 MJ) for comparison.

A Mk 7 16-inch projectile of about 556 kg at 762 m/s carries about 160 MJ. The game 250 mm rail is an extrapolation to that class, no real equivalent.

Game role: Enormous bore, enormous energy. Needs capital reactors, cooling and a patient crew.

Hardpoint XL, calibre 250 mm, default ammo `tungsten-slug`. Scaling: range 320,000 m x `DIST_SCALE` 0.05 = 16,000 units; velocity 3,200 m/s x `SPEED_SCALE` 0.75 = 2,400 u/s. See `scaling.md`.
In-game name: Bulwark LR-250 Fleet Rail (original).

## `rail600` - Leviathan LR-600 Spinal Rail
Real analogue: Spinal-mount hull-length accelerator concept (no real equivalent).

No real accelerator of this class exists. The nearest comparison is the 32 MJ naval railgun scaled up several orders of magnitude in energy.

Game role: Hull-length accelerator. Fires once in four seconds a projectile that does not stop.

Hardpoint Spinal, calibre 600 mm, default ammo `rail-sabot`. Scaling: range 650,000 m x `DIST_SCALE` 0.05 = 32,500 units; velocity 3,800 m/s x `SPEED_SCALE` 0.75 = 2,850 u/s. See `scaling.md`.
In-game name: Leviathan LR-600 Spinal Rail (original).

## `rail1000` - Leviathan LR-1000 World Rail
Real analogue: Hypothetical super-spinal accelerator; O'Neill and Kolm mass-driver studies (1970s) for scale.

The 1970s MIT and Princeton mass driver studies proposed electromagnetic launchers kilometres long. Nothing of this scale has been built.

Game role: Planet-scale spinal rail: slow to charge, and what it hits is simply gone.

Hardpoint Spinal, calibre 1000 mm, default ammo `tungsten-slug`. Scaling: range 1,000,000 m x `DIST_SCALE` 0.05 = 50,000 units; velocity 4,300 m/s x `SPEED_SCALE` 0.75 = 3,225 u/s. See `scaling.md`.
In-game name: Leviathan LR-1000 World Rail (original).
