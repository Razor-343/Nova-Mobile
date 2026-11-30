# In-system cruise drive (ISL-63, Addendum D2, replacing C2's compressed torch cruise)

Addendum D (owner direction, ISL-16, 2026-11-30 02:29 UTC) puts the galaxy on **one real-time clock**. Nothing may speed up or pause world time. A true flip-and-burn at 1 g from Earth to Mars takes about 3.5 days (`astro-orbits.md`, Kepler distances; t = 2√(d/a)), so inside a system the game uses a **cruise drive that takes minutes**. Real torch and Newtonian physics stay for combat, approach and docking (`arena.ts`). The drive is in `src/sim/game/inSystemCruise.ts`, as pure functions in km and seconds.

## Physics status: fictional, said honestly

At cruise speed a ship crosses AU in minutes, which is many times light speed (up to `cruiseMaxC`). No known physics allows this. As with the interstellar supercruise (Addendum D, D0.5), the research basis is speculative: the Alcubierre (1994) warp metric (*Class. Quantum Grav.* 11, L73) moves a region of flat space faster than light without local motion through it, and needs negative energy density. Lentz (2021) and Bobrick & Martire (2021) discuss sub-luminal and positive-energy variants. The game design model is the "supercruise" of *Elite Dangerous* (Frontier, 2014). There, speed rises with distance from masses so that trip time grows with the *logarithm* of distance, and hops take minutes across very different system sizes.

## The speed law

v = `cruiseRate` × d_eff, capped at `cruiseMaxC` × c, and at least `cruiseMinKms`. Here d_eff = min over wells of (distance from the well's surface) / (M / M⊕)^`cruiseWellExp`.

- `cruiseRate` = 0.45 s⁻¹. With v ∝ distance, leaving a well grows the distance exponentially (e-folding every 1/0.45 ≈ 2.2 s), and arriving shrinks it the same way. A trip of length D from a start altitude h takes about (2/k) ln(D / 2h) plus the stretch dominated by the star. The test (`tests/sim/inSystemCruise.test.ts`) flies every adjacent planet pair across the galaxy seed, starting 500 km above the origin's surface and arriving 4 km above the destination's (`cruiseDockKm`). Over 325 trips: 5th percentile 62 s, median 2.2 min, 95th percentile 4.6 min, longest 6.2 min, and every trip arrives. This meets D2's "about 1–5 minutes between planets". Phase 1 used 0.35 with arrival at the 1,500 km drop-out zone. When the switch-over moved arrival down to docking range, the extra approach pushed the 95th percentile to 5.9 min, so the rate went up to 0.45 (0.40 gave 5.2 min).
- `cruiseWellExp` = 1/5. Heavier wells slow the drive from further out. The Sun weighs (333,000)^⅕ ≈ 12.7 Earths in this law, so near a star you cruise slower, and the star sets the pace across the inner system. The exponent was tuned with the rate to hit the 1–5 minute target. At ⅓ (a Hill-sphere-like scaling) trips around Sun-like stars took 8–10 minutes.
- `cruiseMaxC` = 2,000 c. Speed ceiling (Elite's supercruise ceiling is 2,001 c). It matters only far out in the heliosphere and Oort zone.
- `cruiseMinKms` = 1 km/s. Floor speed and the speed the drive drops to.

## Engaging, dropping out, arriving

- `cruiseChargeS` = 4 s to charge. `cruiseSpool` = speed can rise by at most a factor of 1.6 per second. Slowing is immediate, because the drive field collapses rather than brakes.
- `cruiseMassLockKm` = 8 km. Within this distance of a station or ship (plus its radius) the drive cannot charge (mass lock). Planets and stars never lock: they only slow you. The figure is set by play, not physics: a ship undocks at about 4 km/s (190 gu/s at 1 gu = 20 m), so it clears the lock in about two seconds. The phase-1 value of 2,000 km would have held a freshly undocked ship for eight minutes. Elite's mass lock is likewise a few kilometres.
- `cruiseArriveKm` = 1,500 km and `cruiseArriveRadii` = 3. Entering the zone of max(1,500 km, 3 radii) around any body that is *not* your destination drops you out (nearBody). Leaving the body you started at never drops you. A body whose zone holds the destination (the planet a station orbits) neither drops you out nor is steered around, because you are meant to go in.
- `cruiseDockKm` = 4 km. You arrive 4 km above the destination's surface. That is inside the arena's docking and orbit range (340 gu = 6.8 km from the surface), so the DOCK or ORBIT action is offered the moment the drive hands back to the thrusters. Because the speed law makes the speed proportional to the distance left, closing from 1,500 km to 4 km adds only ln(1500/4)/0.45 ≈ 13 s to a trip.
- `cruiseInterdictKm` = 50 km. A hostile contact within this range stops the drive charging and forces a drop-out (interdiction). This is the arena's combat bubble: legacy cruise dropped out for hostiles inside 2,200 gu (44 km). The phase-1 value of 25,000 km would have covered the whole arena, so no fight could ever be fled. Contacts come from the sensor model (ISL-62).
- `cruiseAvoidFactor` = 1.5, `cruiseAvoidOutward` = 0.3 rad and `cruiseAvoidHysteresis` = 0.8. The autopilot routes around bodies in its way:
  - It steers for the tangent of a clearance circle 1.5 times the body's drop-out radius.
  - If it starts inside that circle, it flies 0.3 rad outward of the tangent.
  - It treats the body as blocking only while the straight line passes inside 0.8 times that circle, so it leaves the curve once the line is clear.

## Time

Cruising runs at 1x on the galaxy clock (`src/sim/game/clock.ts`, the single clock reader for ISL-65). A 2-minute hop is 2 minutes of galaxy time. Economy, mission deadlines and wages advance only with that clock. There is no time-scale control.
