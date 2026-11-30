# In-system cruise drive (ISL-63, Addendum D2, replacing C2's compressed torch cruise)

Addendum D (owner direction, ISL-16, 2026-11-30 02:29 UTC) puts the galaxy on **one real-time clock**. Nothing may speed up or pause world time. A true flip-and-burn at 1 g from Earth to Mars takes about 3.5 days (`astro-orbits.md`, Kepler distances; t = 2√(d/a)), so inside a system the game uses a **cruise drive that takes minutes**. Real torch and Newtonian physics stay for combat, approach and docking (`arena.ts`). The drive is in `src/sim/game/inSystemCruise.ts`, as pure functions in km and seconds.

## Physics status: fictional, said honestly

At cruise speed a ship crosses AU in minutes, which is many times light speed (up to `cruiseMaxC`). No known physics allows this. As with the interstellar supercruise (Addendum D, D0.5), the research basis is speculative: the Alcubierre (1994) warp metric (*Class. Quantum Grav.* 11, L73) moves a region of flat space faster than light without local motion through it, and needs negative energy density. Lentz (2021) and Bobrick & Martire (2021) discuss sub-luminal and positive-energy variants. The game design model is the "supercruise" of *Elite Dangerous* (Frontier, 2014). There, speed rises with distance from masses so that trip time grows with the *logarithm* of distance, and hops take minutes across very different system sizes.

## The speed law

v = `cruiseRate` × d_eff, capped at `cruiseMaxC` × c, and at least `cruiseMinKms`. Here d_eff = min over wells of (distance from the well's surface) / (M / M⊕)^`cruiseWellExp`.

- `cruiseRate` = 0.35 s⁻¹. With v ∝ distance, leaving a well grows the distance exponentially (e-folding every 1/0.35 ≈ 2.9 s), and arriving shrinks it the same way. A trip of length D from a start altitude h takes about (2/k) ln(D / 2h) plus the stretch dominated by the star. Measured across the galaxy seed, flying every adjacent planet pair from 500 km above the origin's surface (`tests/sim/inSystemCruise.test.ts`): median about 2.2 min, 5th percentile about 1 min, 95th percentile about 5 min, and every trip arrives. This meets D2's "about 1–5 minutes between planets".
- `cruiseWellExp` = 1/5. Heavier wells slow the drive from further out. The Sun weighs (333,000)^⅕ ≈ 12.7 Earths in this law, so near a star you cruise slower, and the star sets the pace across the inner system. The exponent was tuned with the rate to hit the 1–5 minute target. At ⅓ (a Hill-sphere-like scaling) trips around Sun-like stars took 8–10 minutes.
- `cruiseMaxC` = 2,000 c. Speed ceiling (Elite's supercruise ceiling is 2,001 c). It matters only far out in the heliosphere and Oort zone.
- `cruiseMinKms` = 1 km/s. Floor speed and the speed the drive drops to.

## Engaging, dropping out, arriving

- `cruiseChargeS` = 4 s to charge. `cruiseSpool` = speed can rise by at most a factor of 1.6 per second. Slowing is immediate, because the drive field collapses rather than brakes.
- `cruiseMassLockKm` = 2,000 km. Within this distance of a station or ship (plus its radius) the drive cannot charge (mass lock). Planets and stars never lock: they only slow you.
- `cruiseArriveKm` = 1,500 km and `cruiseArriveRadii` = 3. You arrive at max(1,500 km, 3 radii) from the destination's centre. The same zone around any *other* body drops you out on entry (nearBody). Leaving the body you started at never drops you.
- `cruiseInterdictKm` = 25,000 km. A hostile contact within this range stops the drive charging and forces a drop-out (interdiction). Contacts come from the sensor model (ISL-62).
- `cruiseAvoidFactor` = 1.5, `cruiseAvoidOutward` = 0.3 rad and `cruiseAvoidHysteresis` = 0.8. The autopilot routes around bodies in its way:
  - It steers for the tangent of a clearance circle 1.5 times the body's drop-out radius.
  - If it starts inside that circle, it flies 0.3 rad outward of the tangent.
  - It treats the body as blocking only while the straight line passes inside 0.8 times that circle, so it leaves the curve once the line is clear.

## Time

Cruising runs at 1x on the galaxy clock (`src/sim/game/clock.ts`, the single clock reader for ISL-65). A 2-minute hop is 2 minutes of galaxy time. Economy, mission deadlines and wages advance only with that clock. There is no time-scale control.
