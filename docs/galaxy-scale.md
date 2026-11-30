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

* **Route planning** across sectors: A* over the lazy graph (unit cost per jump, straight-line heuristic), first confined to a corridor of sectors between the two ends, then unconfined if that fails. Tested against plain BFS for exact path length.
* **Memory:** sector and layout caches are bounded, system detail uses a 48-entry LRU above 180 (the owner overlay entry is dropped with it, so a regenerated detail is re-overlaid). Minor-group ids found in a save's reputation are re-registered by generating their sector before validation.

## Levels of detail and summary simulation

* Map (`ui/galaxyLod.ts`): zoom below 0.045 shows **regions** (territory colour, names, dominant power), 0.045-0.2 shows **sectors** (name, dominant faction, tech, fronts), above 0.2 shows **systems and lanes** for the sectors on screen only. Tapping a sector zooms one band in. The fourth level is the existing system screen. 180 keeps its single view.
* Far regions are simulated **in summary**: `sectorSummary(sector, day)` and `regionSummary` give territory counts (the galaxy diff laid over the seeded owners), a price index, traffic and front-line count as pure functions of (seed, sector, day). They generate no lanes or bodies and store nothing, so a save still holds only what the player changed.

## Not done here

* Per-system procedural variety beyond what the existing system generator does (B4 lists it; B2 station mix owns that).
* Summary figures are display-only: they do not feed back into prices or the war in the player's window.
