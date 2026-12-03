# Interstellar travel (ISL-64, Addendum C3 and D2)

## Sub-light long haul: relativistic flip-and-burn

A ship that accelerates at constant proper acceleration `a` to the midpoint of a trip of length `d`, flips and brakes at `a`, follows hyperbolic motion (Rindler; see Misner, Thorne and Wheeler, *Gravitation* 1973, section 6.2, or Marder, *Time and the Space-Traveller* 1971). With c = 1, rapidity phi = a tau, coordinate time t = sinh(phi)/a and distance x = (cosh(phi) - 1)/a, so for a flip-and-burn

- cosh(phi_mid) = 1 + a d / 2
- ship time tau = (2/a) acosh(1 + a d / 2)
- galaxy time t = (2/a) sinh(a tau / 2) = 2 sqrt((d/2)^2 + d/a)

One g is 1.0323 ly/yr². For the Addendum C3 example, d = 5 ly at 1 g: ship time 3.78 years, galaxy time 6.66 years, peak speed 0.96 c. These closed forms are `planHaul` in `src/sim/relativity.ts`, tested against the equations written out independently (`tests/interstellar/relativity.test.ts`) and against the Addendum figures.

When a drive's top speed `lhBeta` is below the unconstrained peak, the ship accelerates to the cap, coasts at it and brakes: t = 2 sinh(phi_cap)/a + (d - 2 x_burn)/beta, tau = 2 phi_cap/a + (coast time)/gamma.

**Reaction mass.** The relativistic rocket equation (Ackeret 1946, *Schweiz. Bauzeitung* 128, 103) gives m0/m1 = exp(dphi/ve) for a rapidity change dphi at exhaust speed ve (c = 1). For a flip-and-burn dphi = 2 phi_mid. No chemical, fission or fusion drive reaches the accelerations in the game at a mass ratio a ship could carry (a 1 g trip of 5 ly needs dphi = 4 and so, at Daedalus's exhaust speed of 0.033 c, a mass ratio of e^120). The game therefore does not price fuel with the rocket equation. Fuel is a per-ship-year burn (`lhFlow` per drive), drawn from the same tank as the lane jump and supercruise, and the magsail saves a share of the braking half. This is stated plainly in `docs/research/modules-longhaul.md`: the game's torches are fiction past about 0.12 c.

## Time

Trips run on the galaxy clock (ISL-65). One galaxy day is one real hour at the default ratio of 24, so a trip of T galaxy years takes 15.2 T real days: 5 ly at 1 g (6.66 galaxy years) takes about 101 real days. The trip is a start and an end in wall-clock milliseconds, settled whenever anyone looks, so it carries on while the app is closed.

**Contacts and the safe hold.** A trip meets only the contacts its sensors see along its track. A contact stops the trip in a *safe hold*: the trip's clock pauses at the moment of the contact, and the time the pilot spends away is added to the end of the trip, so a contact reached while the app was closed loses nothing. Nothing attacks a ship in a safe hold (Addendum D1, protection while away).

**Catching the galaxy up.** Years can pass while the app is closed. The world tick (`worldTick.syncWorld`) runs the last 60 days in full; the days before that are skimmed in summary (`summarySkip`): at most 90 war ticks at an even stride, market depth recovery, and a news line. The summary uses the same rates as the detailed tick, so the result is bounded in cost and deterministic.

## Interstellar supercruise (Addendum D2)

A fictional drive, said honestly: no known physics allows faster-than-light travel. Research basis, speculative: the Alcubierre metric (1994, *Class. Quantum Grav.* 11, L73) and its positive-energy variants (Lentz 2021; Bobrick and Martire 2021). A leg takes 30 real minutes at the nearest-neighbour distance (3.9 ly) and 60 at the 15 ly maximum; a longer trip is several equal legs. It costs 0.4 fuel per ly (a gate jump costs 1), runs while the app is closed, and a leg has a 12% chance of a drop-out at a contact. Since ISL-145 it is flown: see "The flown drive" below.

## The flown drive (ISL-145, Addendum E2)

The interstellar drive is flown, not bought from a menu (code: `src/sim/game/arenaDrive.ts`, `jumpGates.ts` `driveBlock`, `interstellar.ts` `quote`/`depart`/`passing`/`dropOut`, the bubble view `src/ui/driveBubble.ts`). Figures are `SUPERCRUISE` parameters in `src/content/data/interstellar.ts`.

- **Where it engages.** Only past the outer edge of the habitable zone (the in-system zone where life-bearing worlds and traffic are) and outside every world's mass lock. A planet or moon locks the drive within `lockHill` (1) times its Hill radius, the region where its own gravity rules (Hill 1878; Hamilton & Burns 1992); a station within its cruise mass lock. On the legacy layout, which has no habitable zone or Hill spheres, the zone ends at `legacyHzFrac` (0.5) of the system's extent and a world locks within `legacyLockRadii` (12) of its radii. A refusal names what to do ("fly out past 1.7 AU").
- **Spool.** `spoolS` (12 s) of charge with the nose held within `alignDeg` (10°) of the target star's bearing; off the bearing the charge bleeds away at twice the rate. Spooling dumps `spoolHeat` (5% a second) of the ship's heat-sink capacity into its own thermal system (the same sink weapons and drives heat: sim/combat/heat.ts), so a hot ship cannot spool and a spool that drives the sink to `abortLoad` (95%) aborts. Gameplay figures: a full spool costs 60% of the sink, so a ship that has just fought must cool first.
- **Transit.** The trip is the same wall-clock trip as before (legs of 30–60 minutes, below), so it runs while the app is closed and a save made mid-transit resumes. The pilot is in a drive bubble: a small space of `bubbleRadius` (400 units) to fly in at up to `bubbleSpeed` (60 units/s). The view is drawn from the real stars within 24 ly of the ship's position along the track, projected in perspective (true parallax: near stars sweep past faster), with the target brightening as the inverse square of the distance left.
- **Sensor contacts.** Deep-space sites within `sensorLy` (2 ly) of the track that the ship's sensors detect pass by. Each is in reach for `dropWindowS` (90 real seconds) once abeam; the pilot may drop out to it (a safe hold, as before), or let it pass.
- **Space weather.** A leg meets an ion storm or flare front with chance `stormChance` (0.08): the drive field cannot hold through it and drops the ship out (choices: ride it out, or burn clear for fuel). Flares are commonest on young and M-dwarf stars (Davenport 2016); their CMEs reach light-weeks only as diffuse plasma, so the storm is a gameplay compression of that.
- **Interdiction.** Near a dangerous end of the trip, within `interdictLy` (1.5 ly) of it, pirates pull the ship out with chance `interdictChance` (0.5) times that system's danger (choices: fight, pay, or dump the field and run).
- **Arrival.** The ship drops out at the destination's edge past its habitable zone, on the side facing where it came from, and cruises in.

**Dark systems of a formed galaxy** (`DARK_FORMED`). Every star that holds no Antecedent gate is a dark system (about 77% of stars: jump-gates.md), so there are about 3.3 dark systems per lane system. A grid cell of `cell` 75 units holds one with chance `chance` 0.9, kept `minSeparation` 40 units (2.4 ly) clear of lane systems, which gives that ratio at the sector generator's density (100 systems per 1600 × 1600 units). Ids start at `idBase` 300,000,000 with `idStride` 2001 and `idOffset` 1000, above every first-grid id, so the two grids never collide and a save from before ISL-145 keeps its dark ids. Unlit dark stars are seen on the map within `sightLy` 15 ly (nearer than the first grid's 30, as there are many more). Their stars are drawn from the same population model, mostly red and white dwarfs.

## Life support, crew and wages

A long haul takes the pilot, crew aboard the flagship and passengers. Cryosleep berths (`lhCryo`) put people to sleep: they do not age, eat or draw wages (SpaceWorks torpor concept, NASA NIAC 2014; speculative). The rest draw wages for the ship time in advance and eat: the closed-loop life support (`lhLife`, person-years) first, then Provisions from the hold at 0.45 t per person-year. Crew age by ship time, so time dilation and cryosleep both save them years; a crew member who reaches 67 retires on arrival. The ages are derived from a seeded start age (24 to 48) and the galaxy days since hiring, less the time they did not live through (`CrewMember.dilation`).

## Survey probes

A Starshot-style light-sail probe (Lubin 2016, *JBIS* 69, 40; Breakthrough Starshot's design goal is 0.2 c) is launched at a dark system. The game flies it at 0.9 c so a nearby system is charted in months and not years of real time (gameplay-scaled; at 0.2 c a 10 ly trip would take 50 galaxy years, or two real years). The report comes home at the speed of light, so a probe's total time is d/beta + d. Collecting it charts the system (shown by name on the map) and pays survey data for each body.

## Dark-star density and the interstellar range (ISL-141)

Owner report (ISL-16, 2026-12-02): only one unconnected star was ever on the map. The cause had three parts. (1) The map and the planner showed dark systems within a fixed **30 ly**, while the grid made at most one per 36 ly cell, at a 0.7 chance, and dropped any within 62 units of a lane system. That left 0 to 2 within 30 ly of home at every galaxy size (measured: 180: 1, 600: 0, 2,000: 0, 10,000: 2, 100,000: 1, 1,000,000: 1). (2) The planner's list was cut at 12 rows, nearest first, lane systems included. (3) Dark ids only spanned +-100 cells (60,000 units), but the 1,000,000 galaxy reaches about 105,500 units, so its outer 40% had none.

Now:
- **Range.** `DARK.sightLy` = 45 ly is the interstellar range: the planner's reach (`destinations()`), and every dark star within it is on the map at every zoom and in the planner's list (no row cap for dark stars). Zoomed in (`DARK_K`), every dark star on screen is drawn and can be tapped as a target.
- **Density.** Each cell has `DARK.perCell` = 4 slots, each rolling the same 0.7 chance in its own stream, with the same 62-unit separation from lane systems and from each other. That gives 5 to 11 unlit stars within 45 ly of home at every size (measured), about one gate-less star for every five to nine lane systems. Gameplay-scaled: in the real solar neighbourhood almost every star is "dark" (there are no gates), and Addendum E2's formation model will raise this share when it lands. Here it is set so the frontier is visible without crowding the lane map.
- **Saves.** Slot 0 of a cell inside the old window keeps its original id and its original stream, so every dark system a save has visited or charted is the same star (`tests/fixtures/dark-slot0-isl64.json` pins 56 of them across 180, 10,000 and 1,000,000). Slots 1+ and cells outside the window use `DARK.extBase` ids (+-512 cells). Nothing in the save format changed.
- **Cost.** The lane-separation check reads sector layouts (positions only) instead of building sectors, and the map generates at most `REDRAW_BUDGET.darkCells` new cells a redraw.

## Multiplayer-readiness (D5)

1. One clock: trips and probes are wall-clock intervals from `sim/clock.ts`. Nothing speeds up or pauses.
2. Determinism: dark systems, deep-space sites, contacts and their outcomes come from the galaxy seed and the trip seed (`hashStr`), never from `Math.random`. A reload cannot re-roll an outcome.
3. Rules in the simulation: `src/sim/relativity.ts`, `deepSpace.ts`, `darkSystems.ts`, `interstellar.ts` are UI-free; the panel only formats.
4. World and pilot state: dark systems and deep-space sites are world content (derived from the seed, not saved). The trip, the deep-space position and the survey (found sites, probes, charted systems) are pilot state in `Player.trip`, `Player.deep`, `Player.survey`.
5. Stable ids: dark systems (`DARK.idBase` + cell for slot 0 in the original window, `DARK.extBase` + cell and slot otherwise), sites (`ds:cx:cy:k`, `oort:sys:k`, `bc:a:b:k`), probes (`prN`).
6. No networking, accounts or servers.
