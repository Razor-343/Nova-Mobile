# Point-defence cannons (PDC)

Rotary, revolver and chain-driven screen guns for anti-missile and anti-fighter work.

## `pdc762` - Sting-7 Point-Defence Gun
Real analogue: M134 Minigun, 7.62x51 mm NATO.

Six barrels, 2,000-6,000 rpm (3,000-4,000 typical). Muzzle velocity about 850 m/s. Weight about 20 kg with drive.

Hardpoint XS, calibre 7.62 mm, default ammo `pdc-ball`. Scaling: range 800 m x `DIST_SCALE` 0.05 = 40 units; velocity 850 m/s x `SPEED_SCALE` 0.75 = 638 u/s. See `scaling.md`.
In-game name: Sting-7 Point-Defence Gun (original).

## `pdc127` - Gnat-12 Point-Defence Gun
Real analogue: GAU-19 / M2HB, 12.7x99 mm (.50 BMG).

GAU-19: three barrels, up to 2,000 rpm (1,300 in the field). Muzzle velocity about 890 m/s. Mass about 64 kg.

Hardpoint XS, calibre 12.7 mm, default ammo `pdc-ball`. Scaling: range 1,200 m x `DIST_SCALE` 0.05 = 60 units; velocity 890 m/s x `SPEED_SCALE` 0.75 = 668 u/s. See `scaling.md`.
In-game name: Gnat-12 Point-Defence Gun (original).

## `pdc20` - Hail-20 Point-Defence Cannon
Real analogue: M61A1 Vulcan / Phalanx CIWS, 20x102 mm.

Rate of fire: 6,000 rpm for the aircraft gun; Phalanx runs 3,000-4,500 rpm. Game uses 4,500. Muzzle velocity about 1,030 m/s (PGU-28/B about 1,050 m/s). Round mass about 100 g. Effective range against missiles about 1.5 km. Gun mass about 112 kg unfed; a whole Phalanx mount is about 5,800 kg. Game mounts 0.2 tonnes (the gun plus a short feed), mass is a balance knob, not a measurement.

Hardpoint XS, calibre 20 mm, default ammo `pdc20-api`. Scaling: range 1,500 m x `DIST_SCALE` 0.05 = 75 units; velocity 1,030 m/s x `SPEED_SCALE` 0.75 = 772 u/s. See `scaling.md`.
In-game name: Hail-20 Point-Defence Cannon (original).

## `pdc25` - Sentry-25 Point-Defence Cannon
Real analogue: GAU-12/U Equalizer, 25x137 mm.

Five barrels, 3,600-4,200 rpm. Muzzle velocity about 1,050 m/s (ball). Gun weight about 122 kg.

Hardpoint S, calibre 25 mm, default ammo `pdc-ball`. Scaling: range 2,000 m x `DIST_SCALE` 0.05 = 100 units; velocity 1,050 m/s x `SPEED_SCALE` 0.75 = 788 u/s. See `scaling.md`.
In-game name: Sentry-25 Point-Defence Cannon (original).

## `pdc30` - Warden-30 Point-Defence Cannon
Real analogue: GAU-8/A Avenger (3,900 rpm) and Goalkeeper CIWS 30x173 mm (4,200 rpm).

Muzzle velocity about 1,000-1,070 m/s. Goalkeeper effective range about 2 km; GAU-8 gun weight about 281 kg.

Hardpoint S, calibre 30 mm, default ammo `ap-core`. Scaling: range 3,000 m x `DIST_SCALE` 0.05 = 150 units; velocity 1,070 m/s x `SPEED_SCALE` 0.75 = 802 u/s. See `scaling.md`.
In-game name: Warden-30 Point-Defence Cannon (original).

## `pdc35` - Bastion-35 Programmable Screen Gun
Real analogue: Oerlikon Millennium Gun, 35x228 mm (AHEAD programmable).

Rate 1,000 rpm, muzzle velocity about 1,175 m/s, effective range about 3.5 km, gun weight about 3.5 t with mount. The muzzle programmer sets each round fuze.

Hardpoint M, calibre 35 mm, default ammo `airburst-ahead`. Scaling: range 3,500 m x `DIST_SCALE` 0.05 = 175 units; velocity 1,175 m/s x `SPEED_SCALE` 0.75 = 881 u/s. See `scaling.md`.
In-game name: Bastion-35 Programmable Screen Gun (original).

## `pdc40` - Aegis-40 Screen Cannon
Real analogue: Bofors 40 Mk4 / 40 mm L/70 with 3P programmable rounds.

About 300 rpm (3P: 330 rpm), muzzle velocity about 1,005 m/s, range against missiles about 4 km. Gun mass about 2.3 t including mount.

Hardpoint M, calibre 40 mm, default ammo `prox-fuze`. Scaling: range 4,500 m x `DIST_SCALE` 0.05 = 225 units; velocity 1,005 m/s x `SPEED_SCALE` 0.75 = 754 u/s. See `scaling.md`.
In-game name: Aegis-40 Screen Cannon (original).

## `pdc57` - Citadel-57 Screen Cannon
Real analogue: Bofors 57 mm Mk 110 (Mk 3).

220 rpm, muzzle velocity about 1,020 m/s, effective range about 9 km, 3P programmable rounds. Mount mass about 6 t.

Hardpoint M, calibre 57 mm, default ammo `he-frag`. Scaling: range 9,000 m x `DIST_SCALE` 0.05 = 450 units; velocity 1,020 m/s x `SPEED_SCALE` 0.75 = 765 u/s. See `scaling.md`.
In-game name: Citadel-57 Screen Cannon (original).

## `pdc556` - Needle-5 Micro Rotary
Real analogue: XM214 Microgun, 5.56x45 mm NATO.

Six barrels, selectable 750 to 6,000 rpm, muzzle velocity about 900 m/s, gun mass about 15 kg without ammunition. A 1960s General Electric design that never entered service, kept here as the lightest rotary.

Game role: Six-barrel 5.56 mm micro-rotary. Almost weightless: a last screen for drones, sensor pods and lifeboats.

Hardpoint XS, calibre 5.56 mm, default ammo `pdc-ball`. Scaling: range 600 m x `DIST_SCALE` 0.05 = 30 units; velocity 900 m/s x `SPEED_SCALE` 0.75 = 675 u/s. See `scaling.md`.
In-game name: Needle-5 Micro Rotary (original).

## `pdc145` - Bruiser-14 Heavy Gun
Real analogue: KPV 14.5x114 mm heavy machine gun (KPVT / ZPU-4 mounts).

About 600 rpm, muzzle velocity about 1,000 m/s, gun mass about 52 kg. The 14.5x114 round delivers about three times the muzzle energy of 12.7x99 mm.

Game role: Heavy 14.5 mm machine gun on a light mount. Slow, hard-hitting and cheap; thumps through light plating at screen range.

Hardpoint XS, calibre 14.5 mm, default ammo `pdc-ball`. Scaling: range 1,500 m x `DIST_SCALE` 0.05 = 75 units; velocity 1,000 m/s x `SPEED_SCALE` 0.75 = 750 u/s. See `scaling.md`.
In-game name: Bruiser-14 Heavy Gun (original).

## `pdc23g` - Spindle-23 Twin Rotary
Real analogue: GSh-23L twin-barrel 23x115 mm cannon.

Rate about 3,000 to 3,400 rpm, muzzle velocity about 715 m/s, gun mass about 50 kg. Fitted to MiG-21 and Il-76 tail turrets.

Game role: Two-barrel 23 mm revolving-breech cannon. Very high rate from a light gun; short legs.

Hardpoint XS, calibre 23 mm, default ammo `he-frag`. Scaling: range 2,000 m x `DIST_SCALE` 0.05 = 100 units; velocity 715 m/s x `SPEED_SCALE` 0.75 = 536 u/s. See `scaling.md`.
In-game name: Spindle-23 Twin Rotary (original).

## `pdc23z` - Harrow-23 Twin Gun
Real analogue: ZU-23-2 twin 23x152 mm anti-aircraft gun.

Two barrels, about 2,000 rpm combined cyclic (practical rate about 400 rpm per barrel), muzzle velocity about 970 m/s, effective range about 2.5 km. Several hundred thousand were built.

Game role: Paired 23 mm autocannons. Old, simple and unfussy; wide burst against light craft and missiles.

Hardpoint S, calibre 23 mm, default ammo `he-frag`. Scaling: range 2,500 m x `DIST_SCALE` 0.05 = 125 units; velocity 970 m/s x `SPEED_SCALE` 0.75 = 728 u/s. See `scaling.md`.
In-game name: Harrow-23 Twin Gun (original).

## `pdc27` - Vane-27 Revolver Gun
Real analogue: Mauser BK-27 revolver cannon, 27x145 mm.

Revolver action, up to about 1,700 rpm, muzzle velocity about 1,020 m/s, gun mass about 100 kg. Fitted to Tornado, Typhoon and Gripen.

Game role: Single-barrel 27 mm revolver cannon. Quick to the first round and steady in long bursts.

Hardpoint S, calibre 27 mm, default ammo `ap-core`. Scaling: range 2,500 m x `DIST_SCALE` 0.05 = 125 units; velocity 1,025 m/s x `SPEED_SCALE` 0.75 = 769 u/s. See `scaling.md`.
In-game name: Vane-27 Revolver Gun (original).

## `pdc20m` - Gauntlet-20 Volley Gun
Real analogue: Meroka CIWS, twelve-barrel 20x128 mm (Bazan, Spain).

Twelve Oerlikon 20 mm barrels in two rows, firing volleys of 12 rounds, about 3,600 rpm, muzzle velocity about 1,100 m/s, about 720 rounds ready.

Game role: Twelve fixed 20 mm barrels fired in ripple volleys. The cloud of rounds is the weapon.

Hardpoint XS, calibre 20 mm, default ammo `pdc20-heif`. Scaling: range 2,000 m x `DIST_SCALE` 0.05 = 100 units; velocity 1,100 m/s x `SPEED_SCALE` 0.75 = 825 u/s. See `scaling.md`.
In-game name: Gauntlet-20 Volley Gun (original).

## `pdc30ak` - Reaper-30 Six-Barrel
Real analogue: AK-630 CIWS, six-barrel GSh-6-30 30x165 mm.

About 5,000 rpm, muzzle velocity about 900 m/s, effective range about 4 km, 2,000 rounds in the mount.

Game role: Six-barrel 30 mm Gatling with a deep belt. The workhorse screen gun of a thousand patrol hulls.

Hardpoint S, calibre 30 mm, default ammo `he-frag`. Scaling: range 4,000 m x `DIST_SCALE` 0.05 = 200 units; velocity 900 m/s x `SPEED_SCALE` 0.75 = 675 u/s. See `scaling.md`.
In-game name: Reaper-30 Six-Barrel (original).

## `pdc30pj` - Cyclone-30 Eleven-Barrel
Real analogue: Type 1130 CIWS (China), eleven-barrel 30x165 mm.

Reported rate 9,000 to 11,000 rpm, muzzle velocity about 1,000 m/s (reported). Figures are from open-source reporting, not manufacturer data.

Game role: Eleven-barrel 30 mm rotary with the highest rate of any gun here. Burns its belt in seconds.

Hardpoint S, calibre 30 mm, default ammo `apds`. Scaling: range 3,000 m x `DIST_SCALE` 0.05 = 150 units; velocity 1,000 m/s x `SPEED_SCALE` 0.75 = 750 u/s. See `scaling.md`.
In-game name: Cyclone-30 Eleven-Barrel (original).

## `pdc40t` - Tallow-40 Twin Mount
Real analogue: Leonardo / Breda Dardo 40L70 twin mount (40x365R).

Two Bofors 40 mm L/70 barrels, about 300 rpm each, muzzle velocity about 1,000 m/s, effective range about 4 km against aircraft.

Game role: Compact twin 40 mm with a sustained rate. Reaches past the screen guns, fuzed for bursts.

Hardpoint M, calibre 40 mm, default ammo `he-frag`. Scaling: range 4,000 m x `DIST_SCALE` 0.05 = 200 units; velocity 1,000 m/s x `SPEED_SCALE` 0.75 = 750 u/s. See `scaling.md`.
In-game name: Tallow-40 Twin Mount (original).
