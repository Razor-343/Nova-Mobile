# Coilguns

Induction accelerators. Lower velocity than a railgun, quicker cycle, far less barrel wear. Heat per shot is about the muzzle energy in kJ (about 50% efficiency).

## `coil12` - Tick-12 Coil Carbine
Real analogue: Experimental multi-stage induction coilgun (Sandia National Laboratories, University of Texas Center for Electromechanics).

Small coilguns reach hundreds of m/s at 5-10% efficiency. Game 12 mm slug about 70 g at 800 m/s.

Hardpoint XS, calibre 12 mm, default ammo `rail-ferrous`. Scaling: range 2,000 m x `DIST_SCALE` 0.05 = 100 units; velocity 800 m/s x `SPEED_SCALE` 0.75 = 600 u/s. See `scaling.md`.
In-game name: Tick-12 Coil Carbine (original).

## `coil20` - Tick-20 Coil Rifle
Real analogue: Experimental multi-stage induction coilgun, electromagnetic launch research.

20 mm slug about 310 g at 1,000 m/s, about 150 kJ.

Hardpoint S, calibre 20 mm, default ammo `rail-ferrous`. Scaling: range 3,000 m x `DIST_SCALE` 0.05 = 150 units; velocity 1,000 m/s x `SPEED_SCALE` 0.75 = 750 u/s. See `scaling.md`.
In-game name: Tick-20 Coil Rifle (original).

## `coil30` - Tick-30 Coil Cannon
Real analogue: Coil launchers developed as railgun alternatives (electromagnetic launch research).

30 mm slug about 1 kg at 1,300 m/s, about 0.85 MJ.

Hardpoint S, calibre 30 mm, default ammo `rail-ferrous`. Scaling: range 5,000 m x `DIST_SCALE` 0.05 = 250 units; velocity 1,300 m/s x `SPEED_SCALE` 0.75 = 975 u/s. See `scaling.md`.
In-game name: Tick-30 Coil Cannon (original).

## `coil45` - Pylon-45 Coil Gun
Real analogue: Large-bore coil launchers (university Gauss gun research; naval EM launch systems).

45 mm slug about 3.6 kg at 1,600 m/s, about 4.6 MJ.

Hardpoint M, calibre 45 mm, default ammo `rail-ferrous`. Scaling: range 12,000 m x `DIST_SCALE` 0.05 = 600 units; velocity 1,600 m/s x `SPEED_SCALE` 0.75 = 1,200 u/s. See `scaling.md`.
In-game name: Pylon-45 Coil Gun (original).

## `coil60` - Pylon-60 Coil Cannon
Real analogue: Large-bore coil launchers (electromagnetic aircraft launch system, EMALS-type linear motors).

60 mm slug about 8 kg (tungsten 18 kg) at 1,800 m/s.

Hardpoint M, calibre 60 mm, default ammo `tungsten-slug`. Scaling: range 18,000 m x `DIST_SCALE` 0.05 = 900 units; velocity 1,800 m/s x `SPEED_SCALE` 0.75 = 1,350 u/s. See `scaling.md`.
In-game name: Pylon-60 Coil Cannon (original).

## `coil10` - Tick-10 Gauss Pistol
Real analogue: Hobbyist and university Gauss guns (multi-stage coil launchers).

Home-built coilguns reach about 50 to 300 m/s with efficiency of a few percent; the game assumes a mature, far more efficient design.

Game role: Tiny induction pistol: slow, silent and cheap. The sidearm of a crowded corridor.

Hardpoint XS, calibre 10 mm, default ammo `rail-ferrous`. Scaling: range 1,500 m x `DIST_SCALE` 0.05 = 75 units; velocity 700 m/s x `SPEED_SCALE` 0.75 = 525 u/s. See `scaling.md`.
In-game name: Tick-10 Gauss Pistol (original).

## `coil16` - Tick-16 Needle Coil
Real analogue: Multi-stage induction coilgun research (Sandia National Laboratories, University of Texas Center for Electromechanics).

Multi-stage coil launchers fire projectile stacks through sequenced coils; laboratory efficiency is typically below 30%.

Game role: Fast-cycling needle coilgun. A very high rate of light slugs for swatting drones.

Hardpoint XS, calibre 16 mm, default ammo `rail-ferrous`. Scaling: range 2,500 m x `DIST_SCALE` 0.05 = 125 units; velocity 1,100 m/s x `SPEED_SCALE` 0.75 = 825 u/s. See `scaling.md`.
In-game name: Tick-16 Needle Coil (original).

## `coil25` - Tock-25 Burst Coil
Real analogue: Electromagnetic launch research (EM launcher programmes, Dahlgren and Picatinny).

Coil guns trade the sliding-contact wear of a railgun for coil heating and switching losses; sustained fire is limited by thermal management.

Game role: Burst-fire coil with a sustained rate and almost no barrel wear.

Hardpoint S, calibre 25 mm, default ammo `rail-ferrous`. Scaling: range 3,500 m x `DIST_SCALE` 0.05 = 175 units; velocity 1,150 m/s x `SPEED_SCALE` 0.75 = 863 u/s. See `scaling.md`.
In-game name: Tock-25 Burst Coil (original).

## `coil35` - Tock-35 Assault Coil
Real analogue: Large-bore coil launchers (naval electromagnetic launch research).

Larger coil guns need staged capacitor banks; modelled around a repeating cycle of a few hundred rounds per minute.

Game role: Light-medium coil rifle with a mid-rate and steady power draw.

Hardpoint S, calibre 35 mm, default ammo `rail-ferrous`. Scaling: range 6,000 m x `DIST_SCALE` 0.05 = 300 units; velocity 1,400 m/s x `SPEED_SCALE` 0.75 = 1,050 u/s. See `scaling.md`.
In-game name: Tock-35 Assault Coil (original).

## `coil50` - Tock-50 Coil Cannon
Real analogue: Linear-induction launcher studies, EMALS-type linear motors.

The Electromagnetic Aircraft Launch System (EMALS, Gerald R. Ford class) is a linear induction motor delivering about 122 MJ per launch over about 100 m of track.

Game role: Medium coil cannon. Slower than rails but cycles quickly and keeps firing.

Hardpoint M, calibre 50 mm, default ammo `rail-ferrous`. Scaling: range 14,000 m x `DIST_SCALE` 0.05 = 700 units; velocity 1,700 m/s x `SPEED_SCALE` 0.75 = 1,275 u/s. See `scaling.md`.
In-game name: Tock-50 Coil Cannon (original).

## `coil75` - Tock-75 Heavy Coil
Real analogue: EMALS / Advanced Arresting Gear linear-motor technology scaled to a weapon.

EMALS stores about 122 MJ in disc alternators and releases it in about 2 to 3 seconds; the game coil uses a similar store-and-discharge cycle on a lighter projectile.

Game role: Heavy tungsten coil gun with a respectable rate at long range.

Hardpoint M, calibre 75 mm, default ammo `tungsten-slug`. Scaling: range 24,000 m x `DIST_SCALE` 0.05 = 1,200 units; velocity 1,900 m/s x `SPEED_SCALE` 0.75 = 1,425 u/s. See `scaling.md`.
In-game name: Tock-75 Heavy Coil (original).

## `coil90` - Tock-90 Ship Coil
Real analogue: Naval electromagnetic launcher studies (US Navy ONR, Dahlgren).

Navy studies compared railguns with coil launchers; coil guns have lower barrel wear but need many more power-electronic switches.

Game role: Ship-sized coil gun with a good rate; the cruiser answer to rails.

Hardpoint L, calibre 90 mm, default ammo `tungsten-slug`. Scaling: range 35,000 m x `DIST_SCALE` 0.05 = 1,750 units; velocity 2,000 m/s x `SPEED_SCALE` 0.75 = 1,500 u/s. See `scaling.md`.
In-game name: Tock-90 Ship Coil (original).

## `coil120` - Tock-120 Battery Coil
Real analogue: Large-bore coil launcher concepts (linear synchronous motor launchers, Sandia / UT-CEM studies).

Linear synchronous motors, as on maglev trains, can accelerate heavy masses; a gun is a smaller, faster, short-stroke version.

Game role: Large coil battery with sustained fire; heavy but durable.

Hardpoint L, calibre 120 mm, default ammo `tungsten-slug`. Scaling: range 50,000 m x `DIST_SCALE` 0.05 = 2,500 units; velocity 2,100 m/s x `SPEED_SCALE` 0.75 = 1,575 u/s. See `scaling.md`.
In-game name: Tock-120 Battery Coil (original).

## `coil200` - Tock-200 Line Coil
Real analogue: Extrapolated large-bore linear synchronous coil launcher (no real counterpart).

No coil gun of this scale exists; EMALS at about 122 MJ per launch is the nearest real energy store.

Game role: Capital coil gun for frigates and cruisers. Slow rate, long reach, no barrel to replace.

Hardpoint XL, calibre 200 mm, default ammo `tungsten-slug`. Scaling: range 100,000 m x `DIST_SCALE` 0.05 = 5,000 units; velocity 2,400 m/s x `SPEED_SCALE` 0.75 = 1,800 u/s. See `scaling.md`.
In-game name: Tock-200 Line Coil (original).

## `coil300` - Tock-300 Capital Coil
Real analogue: Extrapolated capital-scale coil launcher; Hyperloop-style maglev linear motors for scale.

Maglev linear motors accelerate trains of hundreds of tonnes to hundreds of km/h; a coil gun applies the same principle to a kilogram-scale slug at km/s.

Game role: Big capital coil battery. The long-stroke alternative to a capital rail.

Hardpoint XL, calibre 300 mm, default ammo `tungsten-slug`. Scaling: range 150,000 m x `DIST_SCALE` 0.05 = 7,500 units; velocity 2,600 m/s x `SPEED_SCALE` 0.75 = 1,950 u/s. See `scaling.md`.
In-game name: Tock-300 Capital Coil (original).

## `coil500` - Tock-500 Mass Driver
Real analogue: Mass driver concepts (O'Neill and Kolm, MIT, 1976-77; Mass Driver 1 and 2 prototypes).

Gerard O'Neill's group built working mass-driver prototypes in the 1970s, accelerating small buckets at tens of g; the proposed lunar launcher was about 1 km long.

Game role: A kilometre of coils along the hull. Not a gun so much as a very fast catapult for a tungsten log.

Hardpoint XL, calibre 500 mm, default ammo `tungsten-slug`. Scaling: range 300,000 m x `DIST_SCALE` 0.05 = 15,000 units; velocity 3,000 m/s x `SPEED_SCALE` 0.75 = 2,250 u/s. See `scaling.md`.
In-game name: Tock-500 Mass Driver (original).
