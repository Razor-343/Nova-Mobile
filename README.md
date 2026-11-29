# Driftline

An original 3D space trading, mining, exploration and combat game for phones and tablets, built as an installable web app (PWA). It also plays on desktop with a keyboard.

Flight happens on a single plane, seen from a tilted camera. Planets, stars and stations are full 3D bodies that sit under that plane, so you fly over them.

![Flight near a station](docs/flight.png)
![Over a planet](docs/orbit.png)

Driftline is its own game with its own universe. It is in the same genre as the classic top-down space traders, but shares no code, names, art or story with any of them.

## Play

```bash
npm install
npm run dev        # dev server; open the printed Network URL on a phone on the same Wi-Fi
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
```

`dist/` is a static site and can be hosted anywhere. `.github/workflows/pages.yml` publishes it to GitHub Pages on every push to `main`, once Pages is set to "GitHub Actions" in the repository settings. On a phone, use "Add to Home Screen" to install it full-screen; it then works offline.

### Controls

| | Touch | Keyboard |
|---|---|---|
| Steer and thrust | Drag anywhere (a stick appears under your thumb) | Arrows / WASD |
| Fire guns and beams | FIRE (hold) | Space |
| Fire missiles | MSL (hold, needs a locked ship) | F |
| Target | Tap a ship or asteroid, or TGT | Tab |
| Set destination | Tap a planet or station, or SYSTEM | N |
| Autopilot / cruise drive | AUTO / CRUISE | G / C |
| Dock, orbit, anchor, board, jump | The blue context button | E |
| Zoom | Pinch, or + and − | Mouse wheel |
| Galaxy map / ship menu | MAP / SHIP | M / Esc |

## What is in the game

- **Galaxy**: 180 star systems joined by about 280 jump links, with roughly 3,900 bodies, 460 stations and 3,600 landing sites. All of it is generated from a fixed seed, so every player sees the same galaxy and saves stay small.
- **Large systems**: 3 to 10 planets with moons, asteroid belts, stations and derelicts on slow orbits. Systems average about 90,000 units across (a starter ship flies 300 units per second), so there is a cruise drive for long legs and an autopilot that uses it.
- **Nine factions** with territory, capitals, border wars, their own ship designs and a standing with you that opens or closes ports and shipyards.
- **36 hulls** from shuttles to dreadnoughts, in three size classes, each with weapon, turret, defence, core and utility slots.
- **About 100 modules**: cannons, beams, railguns, missiles, torpedoes, tracking turrets, shields, armour, point defence, reactors, engines, jump coils, cargo pods, scanners, fuel scoops, tractor beams, refineries, passenger cabins, thermal plating, repair drones, probes, salvage rigs and core drills. Fits are limited by slots, hull size and reactor power.
- **Orbital interaction**:
  - Planets and moons: enter orbit, run a survey scan to reveal deposits, and choose between several landing sites (port cities, colonies, outposts, mining camps, ruins, unclaimed ground). Scorched and high-gravity worlds need the right equipment.
  - Surface sites: expeditions are short text encounters with choices that depend on your equipment; ruins have three levels each. Any unclaimed ground can be drilled for ore.
  - Gas giants: skim the atmosphere for fuel and helium-3.
  - Asteroid clusters: break rocks with mining lasers and collect the ore, or anchor to the parent body and core-drill it.
  - Stations: nine types (trade hubs, shipyards, refineries, research stations, naval bases, fuel depots, habitats, mining stations, free ports) with different services and economies.
  - Derelicts: board them for salvage, at some risk.
  - Stars: fly too close and the hull cooks.
- **Economy**: 19 commodities and 11 economy types. Prices follow what each settlement produces and needs, and drift over time. Illegal goods sell only at free ports, and customs may search you elsewhere.
- **Contracts**: delivery, passengers, bounties, ore orders, survey jobs and smuggling runs.
- **Living systems**: traders, miners, patrols and pirates fly between bodies, fight each other, and arrive and leave by jump.
- **Saves**: automatic on landing, docking, launching and jumping, stored in the browser.

## Code layout

| File | Purpose |
|---|---|
| `src/data.ts` | Factions, commodities, economies, modules, hulls. Add content here. |
| `src/events.ts` | Expedition and derelict encounters, as data. |
| `src/galaxy.ts` | Galaxy and star-system generation, prices. |
| `src/world.ts` | Flight, AI, combat, mining, cruise, jumps, 3D scene. |
| `src/meshes.ts` | Procedural ship, station, planet and asteroid models. |
| `src/missions.ts` | Contract generation and completion. |
| `src/panels.ts` | Orbit, landing, market, outfitter, shipyard, maps, ship menu. |
| `src/hud.ts` | Touch controls, radar, markers, keyboard. |
| `src/state.ts` | Player state, ship statistics, saves. |

There are no art or audio assets; every model and texture is generated in code with three.js.

## Living galaxy and balance sim

The world changes only on game-day ticks (`src/sim/game/worldTick.ts`, `syncWorld()`): faction war moves control of
border systems and flips owners (`war.ts`); famine, plague, war and mining-boom events move local prices
(`worldEvents.ts`); a news ticker records it (`news.ts`). Law, bounties and the customs scan live in `law.ts`, market
depth in `market.ts`, insurance in `insurance.ts`. All tuning numbers are in `src/content/data/world.ts`.

`npm run balance` plays a scripted trader, miner and fighter for 30 hours on the real sim code and prints credits and
ship over time; CI fails if any of them leaves the design's progression curve. See [docs/balance-sim.md](docs/balance-sim.md).

## Not done yet

- No sound or music.
- No written storyline; play is open-ended.
- Combat balance and prices have only had light tuning.
- No escorts, fleets, boarding of live ships, or carrier fighters.
- Tested in desktop Chromium at phone screen sizes, not yet on physical phones, so frame rate on real devices is unmeasured.
