# The Antecedent jump-gate network (ISL-145, Addendum E2)

Code: `src/content/data/jumpgates.ts` (every figure, `JUMPGATE`), `src/sim/game/formation.ts` (`gateCount`), `src/sim/game/gateNet.ts` (graph rules), `galaxy.ts` `gateLinks180` and `galaxyScale.ts` `wantsIn` (the network at each size), `src/sim/game/jumpGates.ts` (where the gates stand, arrival, the drive's lockout), `arena.ts` (flying into a gate).

The gates are fiction: nobody knows how to fold space. The fiction is applied consistently, and every rule below is built on real physics or real graph theory so the network looks like something a physical process made.

## How many gates a star holds

An Antecedent gate is anchored in a star's gravity well, so only stars that are "deep enough" and stable carry them.

- Depth is measured as log₂ of the star's mass over `depthMassSun` (0.5 M☉): every doubling of mass adds `capSlope` (8) to the capacity, on top of `capBase` (2). The capacity is zero at about 0.42 M☉, so a red dwarf (0.08–0.45 M☉, 75–80% of all stars: Kroupa IMF, astro-stars.md) rarely holds a gate, and a star of a solar mass or more holds the most.
- Old, deep stars (older than `oldAgeGyr`, 5 Gyr, and above the reference mass) carry `oldBonus` (0.5) more: the oldest gates sit at the oldest heavy stars.
- Stability scales the whole capacity: a main-sequence star younger than `stableAgeGyr` (1 Gyr) is still settling, so its capacity scales with its age over that. Evolved stars and remnants use `stability` in place of age: giants 0.3 (shedding mass), white dwarfs 0.05 (a shallow, cooling well: few anchor a gate), neutron stars 0.5, black holes 1 (the quietest, deepest wells).
- The count is the capacity plus a seeded fraction, rounded down, from 0 to `maxGates` (6).

Measured over 20,000 systems at the Sun's radius (tests/formation): 77% of stars hold no gate (the dark systems, reached only by the interstellar drive), and the rest hold 1 to 6 (mean 4.0: 1 gate 4.5%, 2 gates 2%, 3 gates 2.5%, 4 gates 2.3%, 5 gates 2%, 6 gates 9.6% of all stars). The lane systems of the 180-system galaxy are then 36% orange (K) stars, 36% red dwarfs (the heaviest ones, early M), 22% yellow (G and F) stars, 4% white dwarfs and a few neutron stars and blue giants. The capacity figures were chosen so that the lane network keeps the connectivity the game was balanced on (mean 2.9 links a system at 180 systems, against 3.1 for the old nearest-neighbour lanes), which keeps the economy's balance gate inside its bands.

In a formed galaxy the lane systems of the map are the stars that hold gates: the system generator draws a lane system's primary from the IMF until it holds one (at most `primaryDraws` times) and a dark system's until it holds none, so lane and dark systems together keep the IMF's mix. Games from before ISL-145 keep their stars; a lane system there holds at least one gate.

## Which stars the gates link

- **Relative-neighbourhood graph within each sector.** Two stars are neighbours when no third star is closer to both than they are to each other (Toussaint 1980, *Pattern Recognition* 12, 261). It is the sparse, planar, connected graph a "shortest link without a nearer go-between" rule gives, and it is what physical networks grown by local links look like. The search considers each star's `rngNeighbours` (14) nearest; an RNG edge further out than that does not occur at these densities. Across a sector border the same rule runs on the two sectors' stars together.
- **Further partners:** each star also considers its `extraNeighbours` (6) nearest stars.
- **Preference:** partners are ranked by distance over (m₁ m₂)^`massPreference` (0.25): short links between heavy stars come first, as the addendum asks.
- **Counts are respected at both ends:** a link exists when each star ranks the other inside the room its gate count leaves. A red dwarf with one gate links once.
- **One connected piece:** every sector's minimum spanning tree is always linked (forced), and each sector's hub (the star with the most gates, then the heaviest) has a **trunk** to the hub of each 4-adjacent sector. Trunks are the long Antecedent lanes: up to √5 sector cells (`MAX_TRUNK`). The 180-system galaxy is one sector; its trunks join its `hubs180` (8) biggest hubs along their own relative-neighbourhood graph.

Every link joins the same or a 4-adjacent sector, so the sector Manhattan distance never overestimates the jumps left: route planning (A*) stays exact. Measured: a 1,000,000-system crossing is about 210 jumps (it was about 2,400 on the old lanes), a 100,000 crossing about 45 (it was about 470).

## Where a gate stands

Each gate of a link stands at its system's edge **on the bearing toward the system it leads to**, so its direction on the system map is the destination's direction on the galaxy map (tested within 1° at 180, 10,000 and 1,000,000 systems):

- past `hzMargin` (1.5) times the outer edge of the habitable zone, and past `beyondPlanets` (1.2) times the outermost major planet's aphelion: the stable region outside the planets, as the addendum's "stable point outside the outermost major planet";
- on the legacy layout (no habitable zone), at `legacyEdge` (1.15) times the system's extent;
- two gates closer in bearing than `crowdDeg` (3°) stand at different distances: each further one steps out by `stepOut` (6%) of the radius, so no two gates overlap.

A gate is a ring `ringKm` (3 km) across; a ship that flies within `captureKm` (4 km) of its centre is taken, and the gate opens in `openS` (1.5 s). The jump costs the drive's fuel as before. A ship arriving through a gate appears just inside the ring of the gate that links back, facing into the system.

Gates stand still relative to their star. In the real layout a ship rides in the frame of the body nearest it, so within `frameKm` (100 km) of a gate it rides in the star's frame instead: otherwise a gate near a planet, moon or belt would sweep past at that body's orbital speed (tens of km/s) and neither the autopilot nor a pilot could fly into it.

## Gameplay rules

- Jumps to other systems only happen at gates: fly into the gate. The JUMP button sets a course for the gate to the next system of the route; the route autopilot flies into each gate in turn.
- Many stars hold no gate: those are the dark systems, and only the interstellar drive reaches them (interstellar.md, "The flown drive").
- Old saves: the network is a pure function of the galaxy seed, the stars and the positions, so nothing about it is stored. A save from before ISL-145 migrates to v15 and finds its lanes replaced by the gate network; routes are re-planned on load.

## Multiplayer-readiness (Addendum D5)

World data: deterministic from the galaxy seed, lazily built per sector, never saved. Gate ids are structural (`gate:<sys>><to>`).
