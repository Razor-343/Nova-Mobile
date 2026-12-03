# Galaxy sizes and the galaxy-scale world (ISL-58, Addendum A1 + B4)

## Sizes

The size is chosen on the title screen at new game: **Cluster 180** (default), **Province 600**, **Sector arm 2,000**, **Galaxy 10,000**.

* **180** is the original generator (`sim/game/galaxy.ts`), untouched. Its output is pinned by a digest test taken from `origin/main` before this work, so existing seeds reproduce exactly.
* **600, 2,000, 10,000** use the sector generator in `sim/game/galaxyScale.ts`.
* The size lives in an **optional** `Player.galaxySize` field. A save without it is a 180 galaxy. No `SAVE_VERSION` bump and no migration step were added. `src/save/galaxySize.ts` sets the size before `migrateSave` runs (it checks the system id against `galaxy().length`) and stamps it back on the result, so `migrate.ts` is not touched. Listing slots or importing a save restores the size of the game in progress.

## Hierarchy (B4)

```
galaxy -> region (up to 10 sectors, 5x2 block) -> sector (100 systems, 1600 x 1600 map units) -> system
```

* System ids are `sector * 100 + local`, so an id alone names the sector to generate. Sectors are laid out on a grid and the 6 / 20 / 100 closest to the centre exist (a rough disc). Regions and sectors have seeded names.
* A sector is a pure function of `(GALAXY_SEED, size, sector)`: positions (spiral-arm density), stars, a globally unique name per id, lanes, owner, tech, danger and minor groups. Lanes need only the sector and its 8 neighbours: each system links to its 2-3 nearest, islands are joined, short lanes cross borders, and every pair of 4-adjacent sectors gets two gate lanes so the galaxy is always connected.
* Faction territory tiles the 26 original seats across the galaxy (the centre copy is the original layout, with Concord's capital as home; outer copies permute the faction roles). Territory uses the same scoring rules as the 180 galaxy.
* `galaxy()` returns the plain array at 180 and a lazy array view above that: `g[id]` and `g.length` generate only what is asked. Anything that iterates the view generates every sector, so the whole-galaxy scans were made scale-aware:

| Caller | At Galaxy size |
|---|---|
| `war.contestedSystems`, `warDay`, `warBulletin` | the player's sector and its 8 neighbours; contested sets are per sector (cap 20), so `claimants(id)` never depends on where the player is |
| `economy.averagePrice` | markets within 4 jumps (max 60 systems) |
| `worldEvents` target pool | the same active window |
| `storyPlaces.gateRegion`, `rivals.home` | the original-sized core (radius 1250 around the centre); `byJumps` stops at 12 jumps |
| new game start | `homeSystemId()` (registry lookup), not a scan |

* **Route planning** across sectors: A* over the lazy graph (unit cost per jump) with the admissible heuristic `straight-line distance / MAX_LANE` (MAX_LANE = 400; the longest lane at any size is 377, and a test sweeps every lane at 600, 2,000 and 10,000). No corridor shortcut up to 10,000 systems: the result is always a shortest route (it is planned in slices like the larger sizes, see the route contract). Tested against plain breadth-first search from several starts at 10,000 systems (including seed case 0 -> 1850 = 53 jumps).
* **Memory:** sector and layout caches are bounded, system detail uses a 48-entry LRU above 180 (the owner overlay entry is dropped with it, so a regenerated detail is re-overlaid). Minor-group ids found in a save's reputation are re-registered by generating their sector before validation.

## Levels of detail and summary simulation

* Map (`ui/galaxyLod.ts`): zoom below 0.045 shows **regions** (territory colour, names, dominant power), 0.045-0.2 shows **sectors** (name, dominant faction, tech, fronts), above 0.2 shows **systems and lanes** for the sectors on screen only. Tapping a sector zooms one band in. The fourth level is the existing system screen. 180 keeps its single view.
* Far regions are simulated **in summary**, and the summary is wired into the real simulation:
  * `sectorMood(sector, day)` is a pure function of (seed, size, sector, day): front pressure, price index, traffic. `sectorSummary` / `regionSummary` (map) read it, and so does the sim.
  * **Markets:** `galaxy.undisturbedPrice` multiplies every price in a scaled galaxy by its sector's price index (0.82 to 1.18), so the index the map shows is the factor the market applies when the player arrives.
  * **War:** `war.frontBias` moves the resting control of challengers by up to +/-5 with the sector's front pressure, in both the detailed tick and the summary tick.
  * **Summary tick:** `war.farWarDay` runs after each `warDay` at scaled sizes. For every control value the player left in the galaxy diff outside the detailed window, control relaxes toward its resting level at the same rates the detailed tick uses (minus the random walk), and a front that swings past the flip margin takes the system (with news). Cost is the number of stored control values, never the galaxy size, and nothing new is saved.
  * **Reconcile:** because both ticks share the same targets and rates, a sector entering the window continues from the same value (tested: no change by moving in, next detailed day within drift).
  * Summary caches are cleared whenever the galaxy size changes.

## Measured (ISL-58 review round 1)

Unit: `tests/world/galaxy-scale.test.ts` (52 tests): 200-jump soak plus 200 days of waiting at 10,000 systems gives a **36.5 KB save** (193 visited systems, 1,357 control values, 82 owner overrides), sectors cached capped at 100.

Playwright mobile profile (`e2e/galaxy-scale.spec.ts`; Chromium, 412x915 @2.625, 4x CPU throttle, software GL on a loaded shared runner, so pessimistic), explicit budgets asserted:

| Metric (budget) | 180 | 10,000 |
|---|---|---|
| New game to world (<= 1.5x the 180 run + 1.5 s) | 5.9 s | 5.8 s |
| Map open (< 500 ms) | 43 ms | 284 ms |
| Map redraw while zooming p95 (< 100 ms) | 4.9 ms | 72 ms (max 410 ms at a LOD switch) |
| JS heap playing (< 64 MB) | 12.3 MB | 13.5 MB |
| JS heap growth over the 200-jump soak (< 10 / < 25 MB) | +2.0 MB | +7.3 MB |
| Slowest jump excluding scene build (< 1.5 s) | 9.6 ms | 77 ms |
| Save after the soak (< 100 KB) | 5.7 KB | 35.3 KB |
| Sectors generated (<= 100) | 0 | 99 |

The soak is 400 jumps along real cross-sector routes (about 100 hours; a day ticks every 4th jump, so far-sector war runs). All 400 generate their system and advance the world; every 10th (40) also builds and renders the scene. The first 200 are warm-up (the sector cache fills to its 100-sector bound); the second 200 must run flat: JS heap growth under 6 MB, estimated GPU growth under 2 MB. Per-50-jump samples of heap and estimated GPU bytes are in the PERF line. `Scene.gpuBytes()` estimates GPU memory by summing uploaded geometry and texture bytes plus frame buffers (three.js reports only object counts); it is a close lower bound, gated against design 11.1's 150 MB (measured 61 to 67 MB at both sizes). Frame time: 60 fps on a phone cannot be shown on software GL. The gate is what the galaxy could change: idle frame p95 at 10k within 1.25x of the 180 run, and not degrading across the soak (applied when the runner renders at least 20 frames in 3 s; this loaded box rendered about 1 per second, CI about 15 per second). A real-phone frame and GPU measurement still needs the M0 devices. Building every scene is not possible on this runner. Design 11.1's 6 s is cold start to title, so the new-game gate is relative to the 180 run of the same session.

## 100,000 and 1,000,000 systems (ISL-84)

The two largest sizes (Expanse, Milky Way) use a real-shaped layout (`galaxyShape.ts`, parameters and sources in `docs/research/galaxy-shape.md`) and a sector grid that is **not a table of sectors**:

* **A pure function of the cell, nothing stored.** A sector's index is its grid cell (`gy * gw + gx`), so the index says where the sector is. Whether a cell holds a sector is a function of the density model alone: the cell is dense if the model reaches a fixed cut (`SHAPE_CUT`; the model is a fraction of the disc radius, so one cut serves every size) at its centre or four inner points, and a sector is any cell within one cell of a dense one (so thin arms stay several cells wide and 4-connected). Grid size, disc radius (`discRadius`, fitted so the number of sectors lands within 6 percent of size / 100) and the map window (a fixed 180 rays) are closed form or fixed work. **Start-up does not depend on the size of the galaxy**: no row table, no per-sector table, nothing counted. Storage is one bounded cache (65,536 cells) of cells that were looked at. The cost of this is that sector indexes and system ids are **sparse**: ids run to `idLimit()` (about 4.6 x the nominal id count), some ids belong to no sector (`galaxy()[id]` is undefined there), and the number of systems is about, not exactly, the nominal size (100,000 and 1,000,000 are names, like the other sizes). Tests (`tests/world/galaxy-scale-large.test.ts`) check 100k to 1B systems for fixed start-up and an empty store, and 100k, 1M and 10M for the sector count and 4-connectivity.
* **Regions** are blocks of 5 x 2 cells numbered by position (so region ids are sparse: skip empty ones); their membership is read from the cells and cached with a bound. **Arms** (the level above regions) are classified from the density model at a region's centre; arm centres and sector shares are estimated once from a fixed 64 x 64 sample.
* **The map** never enumerates sectors at whole-galaxy zoom: the territory tint is a fixed 128 x 128 image of the strongest seat claim at each pixel, the glow a fixed 192 x 192 image, and labels use a bounded stride-anchored sample of the grid cells in view (`sectorsInRect(..., maxCells)`). Below that zoom only the sectors on screen are looked at.
* **Routes**: see the route contract below. Corridor ring 3, plotted in slices.

## Route contract (Technical Director ruling, ISL-117)

Authority: [ISL-117](/ISL/issues/ISL-117), "Technical Director ruling: far routes (review finding 2)". *Near-shortest far routes are authorised.* Exact shortest routes at 1M systems conflict with the no-cap requirement, and a detour of about 3% on a crossing of more than 800 jumps is not visible to the player. The contract is:

* every hop is a lane, and the planner always finds a route when one exists (the galaxy is connected);
* routes whose ends are within 4 sectors of each other (`HIERARCHICAL_GAP`), and every route up to 10,000 systems, are exactly BFS-shortest;
* on sampled far pairs, at least 90% are exactly shortest and the worst ratio to BFS is at most 1.05.

`tests/world/galaxy-scale-large.test.ts` asserts exactly these bounds (88 of 92 sampled far pairs exact, worst 1.035 at 100k). The same text is the comment on `route()` in `src/sim/game/galaxy.ts`.

**How far routes are planned.** A coarse chain of 4-adjacent sectors (A* over the sector grid), then exact A* over the lazy lane graph inside the chain's corridor, a ring of 3 sectors around it. The search weights the straight-line heuristic by 2 (the real lane cost per unit is higher than `MAX_LANE` implies), which cuts the work by about 40% with the same sampled exactness. Exact far routes need either a precomputed hierarchy over the whole galaxy, which the no-cap rule forbids, or the unweighted search over a blob of thousands of sectors.

**No call does work that follows the route's length.** The whole search, the chain included, is *time-sliced* (`plotRoute` / `extendRoute` in `galaxyScale.ts`): every call does at most `SLICE_NODES` (800) units of work, counted in one budget across all phases (sector pops for the chain, sectors added building the corridor, system expansions, where an expansion that has to build its sector's gate links counts `COLD_SECTOR_UNITS` (100; ISL-145: a gate trunk carries the search into fresh sectors, and one such slice took 2.4 s unthrottled when it counted 1), and path hops written when the finished search is read back in place, with no `unshift`), the same at 100,000 and 1,000,000 systems and for every route length. The plan reports `plotting` until the exact search ends. A corner-to-corner crossing of the 1M galaxy (2,443 jumps) takes 145 calls and about 115,000 expansions; a crossing at 100k takes about 30 calls.

* `plotRoute(from, to)` starts a plan and runs the first slice; `extendRoute(plan)` runs one more.
* `planFor(from, to)` keeps a few plans (by target) for callers that ask every frame: the map, the HUD and the autopilot each ask, each ask runs one slice, and a ship flying along a finished plan drops the hops it has flown. `isPlotting` / `navigation.routePlotting` say whether the next hop is still unknown.
* While plotting, the jump count and fuel are the **coarse estimate** (`routeEstimate`: straight-line distance at 1 jump per 105 map units, the median of sampled far pairs; the map shows it as "~N jumps · Plotting course…", and the autopilot waits and starts when the route is known). The estimate can be low for a route that bends round the arms (0.58 of the real count for the corner-to-corner crossing at 1M), so it is a hint, never a fuel promise: the real count replaces it when plotting ends.
* `route(from, to)` is exact and complete for near routes and every size up to 10,000; for a far pair at 100k or 1M it returns `[]` (a far plot is not one call). Near `route()` calls (within 4 sectors) drain their slices at once; that work is bounded by the gap, not the route length, and interactive code at scale uses `planFor` anyway. Fleet hauling takes danger from `sampleRoute` (the two ends plus systems in up to 8 sectors spread along the coarse chain) for far pairs, so far hauls keep a real, bounded raider risk. Callers that only need a count use `routeJumps` (the estimate for far pairs: mission distance, fleet cycle times); everything that needs hops uses `planFor`. Tests and the e2e soak resolve a whole route with `routeScaled`, which is only for them.
* Work bound test: each call expands at most `SLICE_NODES` nodes, at 100k and at 1M, with every hop a lane and the route reaching the far end when fully resolved (a count, not a clock, so coverage and slow runners do not change it). `e2e/galaxy-scale.spec.ts` also records the time of the first call, the slowest call and the whole plot of a whole-galaxy crossing at 10k, 100k and 1M and asserts each call against the ISL-58 jump-time budget (1.5 s at 4x CPU throttle); the CI numbers are in the PR.

## Not done here

* Per-system procedural variety beyond what the existing system generator does (B4 lists it; B2 station mix owns that).
* Distant factions do move on their own: `farFront(sector, day)` is a stateless summary war. The sector's front tide (`sectorMood.front`) pushes on its border systems; each has a flip threshold and, while the tide stands past it, belongs to its strongest rival in the sector at war with the seeded owner. The map's faction counts and contested figure come from it. Entering the detailed window reconciles it: `war.reconcileSector` writes the flipped systems into `diff.owner` with control values that back the new holder (a contested system can only go to one of its claimants, so the strongest claimant stands in when the summary rival does not border it by lane), skipping anything the player already left a trace on; the first window after load or new game is taken as is. Fronts the player did touch relax and flip via `farWarDay`. Far-sector flips make no news. The rival is chosen from the cheap owner layer, so the map and the entered sector agree that a system changed hands, not always on who took it.
