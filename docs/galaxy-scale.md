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

* **Route planning** across sectors: A* over the lazy graph (unit cost per jump) with the admissible heuristic `straight-line distance / MAX_LANE` (MAX_LANE = 400; the longest lane at any size is 377, and a test sweeps every lane at 600, 2,000 and 10,000). No corridor shortcut: the result is always a shortest route. Tested against plain breadth-first search from several starts at 10,000 systems (including seed case 0 -> 1850 = 53 jumps).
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

## Not done here

* Per-system procedural variety beyond what the existing system generator does (B4 lists it; B2 station mix owns that).
* Distant factions do move on their own: `farFront(sector, day)` is a stateless summary war. The sector's front tide (`sectorMood.front`) pushes on its border systems; each has a flip threshold and, while the tide stands past it, belongs to its strongest rival in the sector at war with the seeded owner. The map's faction counts and contested figure come from it. Entering the detailed window reconciles it: `war.reconcileSector` writes the flipped systems into `diff.owner` with control values that back the new holder (a contested system can only go to one of its claimants, so the strongest claimant stands in when the summary rival does not border it by lane), skipping anything the player already left a trace on; the first window after load or new game is taken as is. Fronts the player did touch relax and flip via `farWarDay`. Far-sector flips make no news. The rival is chosen from the cheap owner layer, so the map and the entered sector agree that a system changed hands, not always on who took it.
