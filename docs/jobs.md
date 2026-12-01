# Industry jobs (ISL-66, Addendum D3)

Timed jobs that run on the real clock on ships and on player stations, so there is always something to do during supercruise and long hauls. They finish while the app is closed.

## Rules
- **One engine.** `src/sim/jobs.ts` is pure timing (`settle`): a queue of entries with wall-clock `start` and `end`. `src/sim/game/jobs.ts` supplies each host's limits and applies inputs and outputs. Hosts: `ship:flag` (the ship being flown), `ship:<id>` (a parked owned ship with crew), `base:<id>` (an ISL-27 outpost or station).
- **On the real clock.** A job stores its end as wall time (`wallNow()`, the galaxy clock's source). There are no ticks: a job that ended while the app was closed is simply done the next time anything settles the queue (`settleJobs`, called from `syncWorld`, from every job action and once a second while the Jobs tab is open). When a job ends, the next queued job starts at *that* moment, so a chain that finished offline is settled exactly as if it had been watched.
- **Limits.** How many jobs run at once is the least of: the host's bays, its crew on hand and its spare power. Each kind of job also has its own bays.
  - Ship: 1 bay plus one per workshop module (refinery, science, repair, salvage or drilling module), up to 4. Hands = crew aboard (+1 for the pilot on the flown ship). Power = reactor surplus + 2.
  - Station: each running module is a bay (times its level): `STATION_BAYS` in `content/jobs.ts` (refinery: refining; factory: fabrication and maintenance; sensor array: research and comms; habitat: training; market: trade and comms; dock and core: maintenance). Hands = staff ashore. Power = the holding's spare power.
  - Refining on a ship needs an ore-refinery module; research needs a scanner or science module.
- **Inputs are paid on queueing** (cargo from the host's hold or store, fabricated items, unsold survey data, credits) and **refunded in full on cancel**. Outputs wait in the finished job; **Collect** applies them. A full hold blocks collection (nothing is lost). Selling a parked ship is refused while it holds a finished, uncollected job; unfinished jobs on a sold ship are refunded.
- **Crew.** The recipe's role (engineer, scientist, nav, quartermaster) shortens a job by 3% per skill point, capped at 50% extra speed. Training takes a trainee aboard and gives xp (levels and wage follow the ISL-52 rules); a more skilled crew member of the same role aboard acts as instructor and shortens it.
- **Relay beacons.** Comms (`comm-uplink`) and trade (`trade-broker`) jobs need a relay beacon in range, both to queue and to collect. A settled (non-pirate) system's beacon covers it and its neighbours one jump out; a player station with a *running* sensor array reaches two jumps. The Jobs tab shows the range state.
- **Research** (ISL-60 data). Research jobs consume unsold survey data (the same pool the cartographers buy), pay it back worth more, unlock a codex entry (`unlock.by: 'research'`) and unlock recipes. `res-anomaly` needs an anomaly or void-storm find already in the codex. Missile, outpost-kit, station-kit and gate-kit fabrication are locked until the matching research is collected.
- **Items** (`JOB_ITEMS`): repair parts patch the hull (or feed maintenance); an outpost kit waives the credit cost of a ground claim; a station kit waives an orbit claim or the outpost-to-station upgrade; ammunition, missile and drone packs and gate kits are held and sold at any station market. They live in `P.jobs.stock`.

## Content and save
All recipes and items are content records in `src/content/jobs.ts`, each with a research note and a reference named in `docs/research/jobs.md`; `validateJobs` (called from `validatePack` when a pack carries `jobs`) checks references, unlock reachability, relay requirements, research notes and that every item is made by some recipe (`tests/content/jobs.test.ts`).

Save v11: `P.jobs = { list, stock, known, nextId, collected }`. `migrate.ts` adds it (v10 -> v11, defaults) and `cleanJobs` validates it (known recipes, hosts, finite times, known items). Older saves (v1, v6, v7 M5, v8) load with no jobs.

## Known limits
- A job's duration (with its crew bonus) is fixed when queued.
- Limits (bays, power, crew) are evaluated when jobs start: losing power or crew later does not stop a running job.
- Jobs stay with the physical hull: switching ships swaps the `ship:flag` and `ship:<id>` hosts of queued, running and finished jobs together, so nothing is cancelled and finished output stays collectable. A parked ship that is sold or sent on a fleet job has its unfinished jobs cancelled and refunded.
- Items have no combat or arsenal use yet (ammunition, missile and drone packs are for sale only); a gate kit has no consumer until gate building exists.

## Multiplayer-readiness (D5)
1. One clock: time comes from `sim/clock.ts` (`wallNow`); the engine takes `now` as an argument.
2. Determinism: no randomness anywhere; `settle` is a pure function of (queue, limits, now).
3. Rules in the simulation: every rule is in `sim/jobs.ts` and `sim/game/jobs.ts`; `ui/jobsPanel.ts` only formats and calls.
4. World and pilot state: jobs, stock and unlocks are pilot-side state in the Player payload; the station store they use is the existing ISL-55 store.
5. Stable IDs: jobs `j<n>`, hosts `ship:flag` / `ship:<id>` / `base:<id>`, recipes and items by content id.
6. No networking, accounts or servers.
