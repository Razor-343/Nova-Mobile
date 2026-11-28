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
