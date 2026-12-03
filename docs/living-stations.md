# Living stations (ISL-195)

Owner direction (ISL-16, 2026-12-02): game time keeps running while the player is docked, and the player walks around a living
station. Each station looks and feels different depending on its faction, population, upgrade level, galaxy location and security.

## What runs while docked

"Docked" means the station screen is open after landing, or the player is inside an interior while in dock range. The arena holds
the dock in `Arena.docked`, which is set by `dock(body)` and cleared by `undock()`.

| What | Before ISL-195 | Now |
|---|---|---|
| Galaxy clock (ISL-65): day, deadlines, wages, rent, world tick, market recovery | wall time, never paused | unchanged: wall time, never paused (`syncWorld` every second from `main.ts`) |
| Flight sim (`Arena.step`): traffic, patrols, NPC fights, orbits, sensors, missiles, debris, `P.clock` | paused behind any panel and inside interiors | **runs at the normal 60 Hz rate** behind the station screen and inside interiors |
| Your ship | — | held in the dock clamp: zero velocity, rides with the station's orbit, controls ignored |
| Interior NPCs | swayed on the interior's own timer | walkers follow the galaxy clock's wall time, so a station keeps its rhythm whether or not you are inside |
| Flight view, HUD, tutorial, hails, boarding offers | not drawn | not drawn (`World.skipFrame` drops queued impact effects so they do not all play at once on the way out) |

These rules protect a docked ship. Each one is a rule, not a pause:

- **No damage.** `Arena.hitShip` and `Arena.damage` refuse damage to the docked player, and the projectile filter lets shots pass by.
  This covers weapons, debris, ramming fragments and star heat.
- **Not a target.** Hostile AI does not pick the docked ship and drops it if it was already chasing it (`Arena.engageable`).
- **No ambushes.** The ambush roll is skipped while docked.

The dock ends when you are back in the flight view, with no panel and no interior open. Depart from the station screen undocks, and so
does leaving the interior. A police chase called on Depart starts after you undock, as before.

Still paused: a panel opened **in flight** (map, menu, orbit screen of a planet). That pause is a separate decision and is unchanged.
Inside your own ship in open space (zero-g, not docked), the system now also keeps running. Nothing protects you there, so a hostile
within 2,200 gu takes you back to the controls.

## Station profile

`sim/game/stationProfile.ts` defines `deriveProfile` (pure) and `siteProfile` (reads the game). Tuning lives in
`content/data/stationProfiles.ts` and is checked by `validateStationProfiles` (tests/content/stationProfiles.test.ts). The profile is
derived and never saved, so old saves regenerate it deterministically and the save version is unchanged.

`StationProfile` follows the Interiors v2 contract (ISL-198 thread), which interiors read:

| Field | Range | From |
|---|---|---|
| `population` | 0..1 | log10(headcount) mapped from 10^1.5 (0) to 10^6 (1) |
| `upgrade` | 0..3 whole (Patched, Standard, Modern, Flagship) | see below |
| `security` | 0..1 | the system's security status (-1..1, the stand-in for patrol cover) mapped to 0..1 |
| `wealth` | 0..1 | type baseline + security + core + tech + capital + faction trait + spread |
| `faction` | id | the owning faction, `player` for your holdings |
| `condition` | `clean` / `worn` / `patched` | wear: high in null-sec, at low upgrade levels and for pirate or frontier factions |

It also carries `headcount`, the population `band` (Skeleton crew, Sparse, Settled, Busy, Teeming), `secBand`, `core`, the services
and the owner's colour for the station screen and tests.

NPC stations and settlements:

- **Headcount**: log10(headcount) = type baseline + security + core (0 at the galaxy's rim, 1 at its centre) + tech + capital
  + faction trait + a deterministic per-station spread.
- **Upgrade level**: type baseline + security + core + tech + capital + faction trait + spread, rounded to 0..3.
- **Services**: the site's own list. The profile never adds or removes a counter, so trade and missions are unaffected.

Player stations and outposts: headcount = staff plus a per-module figure for every built module (`PLAYER_POP`). The upgrade level is
(built modules + module levels above 1) / 3, capped at 3. Wealth grows with the upgrade level and staff. Modules still under construction do
not count. Security and location do not change what you built.

## Interiors

`interior/dock.ts` fills `StationInput.profile` and puts the profile on the layout it hands to the interior view (`stationLayoutFor`).

- **NPC count** (`interior/npcs.ts`, `planCrowd`): the figures `stations.ts` places are the Settled band. A sparser station keeps a
  subset; a busier one adds walkers, up to `MAX_FIGURES` (40). The crowd is still two instanced meshes.
- **Walkers**: the band's `walkers` share of the figures, plus every extra figure, walks from a spot in its room, through the door,
  along the spine and into another open room. It waits there and walks back (`interior/routes.ts`). Every route is checked against the
  walkable cells; one that is not clear is dropped. When ISL-194's `roomPath` lands, routes switch to it.
- **Schedule**: `tick(seconds, galaxyHours)` takes the galaxy clock hour. On the day shift (07:00 to 22:00 galaxy time) every walker walks;
  at night 35% of them do, and the rest wait at their home spot.
- **Room set and decor** belong to ISL-194 (`stationSets.ts` `minUpgrade`, `scene.ts`), which read `profile.upgrade`, `condition` and `wealth`.

## UI

The station screen shows a strip on every tab: the owner (faction tag, or "Yours"), the population band and headcount, and the
upgrade level out of 3 (`#st-profile`).
