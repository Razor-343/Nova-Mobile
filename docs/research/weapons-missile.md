# Guided missiles

Guided anti-ship and anti-fighter missiles. `muzzleVelocity` is the cruise speed.

## `msl70` - Needle-70 Micro-Missile Rack
Real analogue: APKWS (Hydra 70 with laser seeker kit), 70 mm.

APKWS: 70 mm, speed about Mach 1.5 (500 m/s), range up to about 11 km (air launch); semi-active laser guidance.

Hardpoint XS, calibre 70 mm, default ammo `pay-blastfrag`. Scaling: range 8,000 m x `DIST_SCALE` 0.05 = 400 units; velocity 500 m/s x `SPEED_SCALE` 0.75 = 375 u/s. See `scaling.md`.
In-game name: Needle-70 Micro-Missile Rack (original).

## `msl127` - Dart-127 Infrared Missile
Real analogue: AIM-9X Sidewinder, 127 mm.

Diameter 127 mm, mass about 85 kg, speed above Mach 2.5 (about 850 m/s), range about 35 km, passive imaging IR seeker with thrust vectoring.

Hardpoint S, calibre 127 mm, default ammo `pay-blastfrag`. Scaling: range 35,000 m x `DIST_SCALE` 0.05 = 1,750 units; velocity 900 m/s x `SPEED_SCALE` 0.75 = 675 u/s. See `scaling.md`.
In-game name: Dart-127 Infrared Missile (original).

## `msl178r` - Falcon-178 Radar Missile
Real analogue: AIM-120 AMRAAM, 178 mm.

Diameter 178 mm, mass about 152 kg, speed above Mach 4 (about 1,360 m/s), range about 100+ km, active radar seeker with inertial mid-course update.

Hardpoint M, calibre 178 mm, default ammo `pay-blastfrag`. Scaling: range 100,000 m x `DIST_SCALE` 0.05 = 5,000 units; velocity 1,360 m/s x `SPEED_SCALE` 0.75 = 1,020 u/s. See `scaling.md`.
In-game name: Falcon-178 Radar Missile (original).

## `msl178g` - Lance-178 Tactical Missile
Real analogue: AGM-114 Hellfire / MBDA Brimstone, 178 mm.

Diameter 178 mm, mass about 49 kg, speed about Mach 1.3 (450 m/s), range about 8-11 km, semi-active laser or mmW radar seeker.

Hardpoint M, calibre 178 mm, default ammo `pay-shaped`. Scaling: range 11,000 m x `DIST_SCALE` 0.05 = 550 units; velocity 450 m/s x `SPEED_SCALE` 0.75 = 338 u/s. See `scaling.md`.
In-game name: Lance-178 Tactical Missile (original).

## `msl340` - Corsair-340 Anti-Ship Missile
Real analogue: RGM-84 Harpoon, 340 mm.

Diameter 340 mm, mass about 691 kg, speed about Mach 0.85 (290 m/s), range about 124 km, warhead 221 kg, active radar seeker.

Hardpoint L, calibre 340 mm, default ammo `pay-blastfrag`. Scaling: range 124,000 m x `DIST_SCALE` 0.05 = 6,200 units; velocity 290 m/s x `SPEED_SCALE` 0.75 = 218 u/s. See `scaling.md`.
In-game name: Corsair-340 Anti-Ship Missile (original).

## `msl340s` - Zephyr-340 Area Defence Missile
Real analogue: RIM-66 Standard Missile 2 (SM-2), 340 mm.

Diameter 340 mm, mass about 700 kg, speed about Mach 3.5 (1,200 m/s), range up to about 167 km, semi-active/active radar.

Hardpoint L, calibre 340 mm, default ammo `pay-blastfrag`. Scaling: range 167,000 m x `DIST_SCALE` 0.05 = 8,350 units; velocity 1,200 m/s x `SPEED_SCALE` 0.75 = 900 u/s. See `scaling.md`.
In-game name: Zephyr-340 Area Defence Missile (original).

## `msl520` - Wraith-520 Cruise Missile
Real analogue: BGM-109 Tomahawk, 520 mm.

Diameter 520 mm, mass about 1,200 kg, speed about Mach 0.72 (245 m/s), range up to 1,600 km (game caps at 400 km), warhead about 450 kg.

Hardpoint XL, calibre 520 mm, default ammo `pay-shaped`. Scaling: range 400,000 m x `DIST_SCALE` 0.05 = 20,000 units; velocity 245 m/s x `SPEED_SCALE` 0.75 = 184 u/s. See `scaling.md`.
In-game name: Wraith-520 Cruise Missile (original).

## `msl600` - Spear-600 Hypersonic Missile
Real analogue: 3M22 Zircon hypersonic anti-ship missile (about Mach 8-9), 600 mm.

Speed about Mach 8 (2,700 m/s), range about 500 km (reported). Hypersonic glide kills with kinetic energy as much as warhead.

Hardpoint XL, calibre 600 mm, default ammo `pay-kkv`. Scaling: range 500,000 m x `DIST_SCALE` 0.05 = 25,000 units; velocity 2,700 m/s x `SPEED_SCALE` 0.75 = 2,025 u/s. See `scaling.md`.
In-game name: Spear-600 Hypersonic Missile (original).

## `msl70s` - Wasp-70 Shoulder Missile
Real analogue: FIM-92 Stinger, 70 mm.

Diameter 70 mm, mass about 10 kg, speed about Mach 2.2 (about 750 m/s), range about 4.8 km (later versions to about 8 km).

Game role: Infrared shoulder missile in a light quad pack. Fast and cheap; easily spoofed by flares.

Hardpoint XS, calibre 70 mm, default ammo `pay-blastfrag`. Scaling: range 4,800 m x `DIST_SCALE` 0.05 = 240 units; velocity 750 m/s x `SPEED_SCALE` 0.75 = 563 u/s. See `scaling.md`.
In-game name: Wasp-70 Shoulder Missile (original).

## `msl90` - Wasp-90 Twin Missile
Real analogue: MBDA Mistral, 90 mm (Simbad twin naval mount).

Diameter 90 mm, mass about 19 kg, speed about Mach 2.5, effective range about 5.5 km (maximum about 6 km).

Game role: Heavier infrared missile on a twin mount. Longer reach and a better seeker than the 70 mm.

Hardpoint XS, calibre 90 mm, default ammo `pay-blastfrag`. Scaling: range 5,500 m x `DIST_SCALE` 0.05 = 275 units; velocity 800 m/s x `SPEED_SCALE` 0.75 = 600 u/s. See `scaling.md`.
In-game name: Wasp-90 Twin Missile (original).

## `msl127b` - Lash-127 Beam-Rider Rack
Real analogue: Thales Starstreak (laser beam-riding, three dart sub-projectiles), 127 mm.

Diameter 127 mm, speed above Mach 3, maximum range about 7 km (effective about 5.5 km); the three tungsten darts ride a laser beam to the target.

Game role: Beam-riding dart missile: three darts per round, almost immune to decoys but needs a steady aim.

Hardpoint S, calibre 127 mm, default ammo `pay-kkv`. Scaling: range 5,500 m x `DIST_SCALE` 0.05 = 275 units; velocity 1,100 m/s x `SPEED_SCALE` 0.75 = 825 u/s. See `scaling.md`.
In-game name: Lash-127 Beam-Rider Rack (original).

## `msl127j` - Stalker-127 Fire-and-Forget Rack
Real analogue: FGM-148 Javelin, 127 mm.

Diameter 127 mm, mass about 22 kg, imaging infrared seeker, tandem shaped charge, top-attack, range about 2.5 km (later 4.75 km), speed subsonic.

Game role: Top-attack tandem-warhead missile with an imaging seeker. Slow, deadly against armour.

Hardpoint S, calibre 127 mm, default ammo `pay-shaped`. Scaling: range 4,750 m x `DIST_SCALE` 0.05 = 237.5 units; velocity 150 m/s x `SPEED_SCALE` 0.75 = 113 u/s. See `scaling.md`.
In-game name: Stalker-127 Fire-and-Forget Rack (original).

## `msl127r` - Ring-127 Screen Missile Pod
Real analogue: RIM-116 Rolling Airframe Missile (RAM), 127 mm.

RAM: 127 mm, 21-cell launcher, passive RF and infrared homing, speed about Mach 2, range about 9 to 10 km.

Game role: Twenty-one cell dual-seeker point-defence missile pod. Ripple-launched salvos break up leaker waves.

Hardpoint S, calibre 127 mm, default ammo `pay-blastfrag`. Scaling: range 9,000 m x `DIST_SCALE` 0.05 = 450 units; velocity 680 m/s x `SPEED_SCALE` 0.75 = 510 u/s. See `scaling.md`.
In-game name: Ring-127 Screen Missile Pod (original).

## `msl166` - Warder-166 Soft-Launch Missile
Real analogue: MBDA CAMM (Sea Ceptor), 166 mm.

Diameter 166 mm, mass about 99 kg, active radar seeker, speed about Mach 3, range 25 km or more, soft vertical launch.

Game role: Active-radar close-in missile with a soft launch. Compact and quick; the modern screen missile.

Hardpoint M, calibre 166 mm, default ammo `pay-blastfrag`. Scaling: range 25,000 m x `DIST_SCALE` 0.05 = 1,250 units; velocity 1,000 m/s x `SPEED_SCALE` 0.75 = 750 u/s. See `scaling.md`.
In-game name: Warder-166 Soft-Launch Missile (original).

## `msl170` - Tether-170 Datalink Missile
Real analogue: Rafael Spike-ER / Spike-NLOS, 170 mm.

Spike-ER: 170 mm, mass about 34 kg, electro-optical or imaging infrared seeker with a data link, range about 8 km; the NLOS variant reaches about 25 km.

Game role: Electro-optical missile steered through a data link. Slow, patient, picks its target from the picture.

Hardpoint M, calibre 170 mm, default ammo `pay-shaped`. Scaling: range 8,000 m x `DIST_SCALE` 0.05 = 400 units; velocity 200 m/s x `SPEED_SCALE` 0.75 = 150 u/s. See `scaling.md`.
In-game name: Tether-170 Datalink Missile (original).

## `msl180` - Warder-180 Area-Defence Missile
Real analogue: MBDA Aster 30 (PAAMS / SAMP/T), 180 mm.

Aster 15/30 family: 180 mm, speed about Mach 4.5, Aster 30 range about 120 km, two-stage with a thrust-vectored dart.

Game role: Long-range active-radar interceptor for escorts. Wide umbrella over a squadron.

Hardpoint M, calibre 180 mm, default ammo `pay-blastfrag`. Scaling: range 120,000 m x `DIST_SCALE` 0.05 = 6,000 units; velocity 1,400 m/s x `SPEED_SCALE` 0.75 = 1,050 u/s. See `scaling.md`.
In-game name: Warder-180 Area-Defence Missile (original).

## `msl254e` - Warder-254 Fleet Escort Missile
Real analogue: RIM-162 Evolved Sea Sparrow Missile (ESSM), 254 mm.

Diameter 254 mm (10 in), four per Mk 41 cell, speed above Mach 4, range about 50 km.

Game role: Quad-packed escort missile. A thick screen for a battle line.

Hardpoint L, calibre 254 mm, default ammo `pay-blastfrag`. Scaling: range 50,000 m x `DIST_SCALE` 0.05 = 2,500 units; velocity 1,360 m/s x `SPEED_SCALE` 0.75 = 1,020 u/s. See `scaling.md`.
In-game name: Warder-254 Fleet Escort Missile (original).

## `msl254h` - Hush-254 Radiation Hunter
Real analogue: AGM-88 HARM anti-radiation missile, 254 mm.

HARM: 254 mm, speed above Mach 2, range about 150 km (reported), passive radar-homing seeker.

Game role: Passive homing missile that rides an enemy emitter. Silences radars; blind against a dark target.

Hardpoint L, calibre 254 mm, default ammo `pay-blastfrag`. Scaling: range 150,000 m x `DIST_SCALE` 0.05 = 7,500 units; velocity 680 m/s x `SPEED_SCALE` 0.75 = 510 u/s. See `scaling.md`.
In-game name: Hush-254 Radiation Hunter (original).

## `msl255k` - Catcher-255 Hit-to-Kill Interceptor
Real analogue: Lockheed Martin PAC-3 MSE hit-to-kill interceptor, 255 mm.

PAC-3 MSE: about 255 mm, about 300 kg, speed about Mach 5, range 60 km or more, Ka-band active seeker, hit-to-kill with a small lethality enhancer.

Game role: No warhead at all: an active-radar dart that collides with its target at closing speed.

Hardpoint L, calibre 255 mm, default ammo `pay-kkv`. Scaling: range 60,000 m x `DIST_SCALE` 0.05 = 3,000 units; velocity 1,700 m/s x `SPEED_SCALE` 0.75 = 1,275 u/s. See `scaling.md`.
In-game name: Catcher-255 Hit-to-Kill Interceptor (original).

## `msl305` - Cobra-305 Strike Missile
Real analogue: AGM-65 Maverick, 305 mm (12 in).

Diameter 305 mm, mass 210 to 300 kg depending on variant, electro-optical, imaging-infrared or laser seekers, range about 22 to 27 km.

Game role: Large infrared strike missile with a shaped warhead. A short-range hull cracker.

Hardpoint L, calibre 305 mm, default ammo `pay-shaped`. Scaling: range 25,000 m x `DIST_SCALE` 0.05 = 1,250 units; velocity 350 m/s x `SPEED_SCALE` 0.75 = 263 u/s. See `scaling.md`.
In-game name: Cobra-305 Strike Missile (original).

## `msl343` - Catcher-343 Exo Interceptor
Real analogue: RIM-161 SM-3 Block IA / IB exo-atmospheric interceptor, 343 mm.

SM-3: 343 mm third-stage kinetic warhead, burnout speed about 3 km/s, range several hundred km, long-wave infrared seeker.

Game role: Exo-atmospheric kinetic interceptor with an infrared seeker. Hits things a long way out.

Hardpoint L, calibre 343 mm, default ammo `pay-kkv`. Scaling: range 700,000 m x `DIST_SCALE` 0.05 = 35,000 units; velocity 3,000 m/s x `SPEED_SCALE` 0.75 = 2,250 u/s. See `scaling.md`.
In-game name: Catcher-343 Exo Interceptor (original).

## `msl370` - Catcher-370 High-Altitude Interceptor
Real analogue: THAAD interceptor, 370 mm.

THAAD: 370 mm, burnout speed about Mach 8, range about 200 km, imaging infrared seeker, hit-to-kill.

Game role: Hit-to-kill interceptor with a very high closing speed. Slow to reload; unforgiving of misses.

Hardpoint L, calibre 370 mm, default ammo `pay-kkv`. Scaling: range 200,000 m x `DIST_SCALE` 0.05 = 10,000 units; velocity 2,800 m/s x `SPEED_SCALE` 0.75 = 2,100 u/s. See `scaling.md`.
In-game name: Catcher-370 High-Altitude Interceptor (original).

## `msl380` - Longbow-380 Long-Range Missile
Real analogue: AIM-54 Phoenix, 380 mm.

Diameter about 380 mm (15 in), speed above Mach 5, range over 100 nautical miles (185 km), semi-active then active radar terminal seeker.

Game role: Huge fleet-defence missile with an active terminal seeker. Reaches out beyond any screen.

Hardpoint L, calibre 381 mm, default ammo `pay-blastfrag`. Scaling: range 190,000 m x `DIST_SCALE` 0.05 = 9,500 units; velocity 1,500 m/s x `SPEED_SCALE` 0.75 = 1,125 u/s. See `scaling.md`.
In-game name: Longbow-380 Long-Range Missile (original).

## `msl420` - Skimmer-420 Sea-Skimmer
Real analogue: Kh-35 Uran (3M24), 420 mm.

Diameter 420 mm, speed about Mach 0.8 to 0.9, range about 130 km (Kh-35U), active radar seeker, sea-skimming.

Game role: Subsonic anti-ship missile that crawls low. Slow, hard to see, easy to catch if seen.

Hardpoint L, calibre 420 mm, default ammo `pay-blastfrag`. Scaling: range 130,000 m x `DIST_SCALE` 0.05 = 6,500 units; velocity 280 m/s x `SPEED_SCALE` 0.75 = 210 u/s. See `scaling.md`.
In-game name: Skimmer-420 Sea-Skimmer (original).

## `msl610` - Scythe-610 Land-Attack Missile
Real analogue: MGM-140 ATACMS (M39), 610 mm.

Diameter 610 mm, inertial and GPS guidance (modelled as a hard-to-spoof terminal seeker), M39 range about 165 km (later 300 km), warhead of about 950 M74 submunitions.

Game role: Quasi-ballistic missile with a cluster dispenser. Wide-area punishment from far away.

Hardpoint XL, calibre 610 mm, default ammo `pay-cluster`. Scaling: range 300,000 m x `DIST_SCALE` 0.05 = 15,000 units; velocity 1,100 m/s x `SPEED_SCALE` 0.75 = 825 u/s. See `scaling.md`.
In-game name: Scythe-610 Land-Attack Missile (original).

## `msl670` - Scythe-670 Supersonic Cruiser
Real analogue: BrahMos (PJ-10), 670 mm.

Diameter 670 mm, ramjet, speed about Mach 2.8, range 290 to 450 km depending on version, active radar seeker.

Game role: Ramjet cruise missile at Mach 3. Fast enough to give a screen almost no time.

Hardpoint XL, calibre 670 mm, default ammo `pay-shaped`. Scaling: range 450,000 m x `DIST_SCALE` 0.05 = 22,500 units; velocity 960 m/s x `SPEED_SCALE` 0.75 = 720 u/s. See `scaling.md`.
In-game name: Scythe-670 Supersonic Cruiser (original).

## `msl850` - Behemoth-850 Heavy Cruise Missile
Real analogue: P-700 Granit (SS-N-19 Shipwreck), 850 mm.

Diameter about 0.85 m, length about 10 m, speed about Mach 2.5, range up to about 550 km in a high-low profile, warhead about 750 kg.

Game role: Vast supersonic anti-ship missile with a giant warhead. A few can finish a battleship.

Hardpoint XL, calibre 850 mm, default ammo `pay-shaped`. Scaling: range 550,000 m x `DIST_SCALE` 0.05 = 27,500 units; velocity 850 m/s x `SPEED_SCALE` 0.75 = 638 u/s. See `scaling.md`.
In-game name: Behemoth-850 Heavy Cruise Missile (original).

## `msl950` - Scythe-950 Ballistic Missile
Real analogue: 9M723 Iskander-M quasi-ballistic missile, 950 mm.

Diameter 0.95 m, range about 500 km, speed about Mach 6 to 7, flies a depressed trajectory and manoeuvres to defeat missile defences.

Game role: Quasi-ballistic missile that manoeuvres in flight. Very fast, hard for point defence to track.

Hardpoint XL, calibre 950 mm, default ammo `pay-cluster`. Scaling: range 500,000 m x `DIST_SCALE` 0.05 = 25,000 units; velocity 2,100 m/s x `SPEED_SCALE` 0.75 = 1,575 u/s. See `scaling.md`.
In-game name: Scythe-950 Ballistic Missile (original).
