# Balance sim and the living-galaxy economy (ISL-25 M4, design 10.1-10.3)

`npm run balance` runs `tests/world/balance.sim.test.ts`, which plays `scripts/balance-sim.ts` and prints the table.
CI runs the same file as its own step (`.github/workflows/ci.yml`), and `npm test` includes it. It takes about 8 s.

## What the sim is

Three scripted agents play 30 hours each, deterministically (galaxy seed, agent seed, day; no wall clock, no
`Math.random`), on the real game code:

- **trader**: best-margin trades from its current system to markets within two jumps, sized tonne by tonne against
  market depth on both ends, filling the hold with several commodities for one destination; takes freight contracts
  from the live mission board and delivers them before they lapse (a lapse costs standing, and M3's reputation tiers
  price that into every market of the faction).
- **miner**: refits every weapon slot with mining lasers, mines the richest field in reach, and sells ore over up to
  three markets while they still pay at least half the undisturbed price.
- **fighter**: bounty contracts from the live board when they beat hunting, otherwise moves to the most dangerous
  frontier within ten jumps and sweeps it for pirates.

Each agent climbs a ladder of unfactioned hulls (`BALANCE.ladders`), buying the next one when it has the price plus a
25% working reserve, at a yard of the right tech within three jumps, and insures every ship it buys.

**Live code used unchanged:** prices (`galaxy.price`, with depth, events and owner tariffs), `buyCommodity` /
`sellCommodity`, `shipQuote` / `buyShip`, `repairHull`, `refuelShip`, landing fees, `offers` / `accept` / `arriveAt`
(contract rewards), `insureShip`, `pickHull` / `pirateMaxSize` (which pirates the arena spawns), and the world tick
(`syncWorld`) for every day that passes.

**Abstracted, from `BALANCE` in `src/content/data/world.ts`:** how long docking, a fight and a hunting sweep take, how
many pirates a sweep finds per point of danger, how much ore a point of mining power cuts per day, and what a fight
costs in ammunition and hull.

### Fighter combat: a calibrated abstraction

The fighter does not fly the live Arena for its thousand-odd fights; that would take minutes. It uses a calibrated
abstraction that is itself checked against the live Arena in CI:

- `tests/world/balance.sim.test.ts` runs 16 live engagements (Gnat, Halberd, Bulwark and Warden with stock fits,
  against typical pirates, 45 s each, four seeds). It measures ammunition spent at record prices per hull+shield point
  destroyed. The median today is 117 cr per point (range 8 to 2,100: AI gunnery is noisy).
- `BALANCE.fighter.ammoCrPerPoint` is 115. The test fails if it drifts outside 0.5x to 2x of the live median, so a
  change to the arena, the weapons or the ammo prices forces a recalibration.
- The arena's pirate bounty formula (`cost x 0.04 + 300`) is asserted equal to the sim's `pirateBounty()`.

## Time

`BALANCE.daysPerHour = 30`: a jump costs `1 + distance / 90` game days (about 2), and a focused hour is about 15 jumps.
An in-system leg (flight, docking and trade screens) is `BALANCE.dockDays = 2.2` days, about four minutes.

## The gate

| Checkpoint | 10.1 band | Target | Pass range (target +-25%) |
|---|---|---|---|
| 2 h | 40k-80k | 60k (midpoint) | 45k-75k |
| 6 h | 200k-400k | 300k | 225k-375k |
| 15 h | 1M-2M | 1.5M | 1.125M-1.875M |
| 30 h | 4M+ | 4M (open band: the lower edge) | 3M-5M |

- **Wealth** = credits + resale value of ship and fit - resale value of the starting Skiff, so 0 h is exactly 6k.
  The gate reads the mean over a +-0.5 h window around each checkpoint (samples every 0.25 h). That way a ship purchase
  and its trade-in loss a minute either side of the checkpoint do not decide the result.
- **Ammo:** the fighter's ammunition spend must be 4% to 35% of its bounty income (pirate bounties plus bounty
  contracts).
- **Income parity:** in each segment (0-2, 2-6, 6-15 and 15-30 h), no strategy's wealth gain per hour may exceed 2x
  another's.

## Current result

```
            2 h      6 h      15 h     30 h     ships (30 h)
trader      60.5k    295.1k   1.26M    3.46M    Skiff > Mule > Drover > Colossus
miner       49.8k    276.7k   1.74M    4.22M    Skiff > Pickaxe > Deepcore > Leviathan
fighter     64.0k    298.4k   1.34M    3.94M    Skiff > Gnat > Halberd > Bulwark > Warden
fighter ammo 900.7k over 1,051 kills = 14.8% of 6.08M bounty income
income ratio per segment: 1.39, 1.03, 1.51, 1.19 (max 2)
```

Ship tiers lag the 10.1 example column. No agent owns a capital ship at 30 h: each keeps a working reserve, and
every purchase loses about 30% to resale. Tiers are printed, not gated.

## Tuning done in this pass (data only; the test bounds were not changed)

| Knob | Was | Now | Why |
|---|---|---|---|
| `ECON_SPREAD.out` (commodities.ts, was a literal in `galaxy.price`) | 0.66 | 0.80 | The 0.66 / 1.4 producer-consumer spread is a 2.1x markup; inside one capital system the trader compounded about 100% per hop and reached 495k by 2 h. `in` stays 1.4. |
| `DEPTH` (new) | - | scale 180 t at a station, x2.8 at cities, 35%-250% bounds, half-life 2.5 days | Depth is what lets income stop scaling with hold size late in the game. Selling 200 t of ferrous ore at a station drops it to the 35% floor. Retuned in ISL-43, below. |
| `AMMO_COST.mult` (new) | 1 | 0.017 | Ammo record prices are cargo prices for lots (tungsten slug 520 cr, missiles 1,200-6,000 per round). At 1x, one fight cost 10-50x its bounty. |
| `BALANCE.*` (new) | - | see world.ts | The agent abstractions: dock time, mining yield (0.062 t per mining-power day, 90 power per drill point), hunting (7 kills per sweep at danger 1, range 10, 20 sweeps per stay) and fight costs. |

Other modelling fixes found while tuning: lasers carry `maxRounds = Infinity`, so the rearm cost skips them. A
buy-then-sell round trip at one market used to gain one depth step per tonne; a sold tonne is now priced after it
lands, so the round trip can never profit (regression test in `tests/world/economy.test.ts`).

## M3/M4 integration retune (ISL-43)

Merging M3 (progression, reputation tiers, Trade perks) into M4 knocked the trader off the curve: 75.7k at 2 h and
402k at 6 h (too fast), then 1.07M at 15 h and 2.5M at 30 h (too slow). Two causes:

- M4's trader only met the curve because it let most of its freight contracts lapse, which cost nothing in M4. Under M3
  each lapse costs standing, and the tiers turn standing into prices, so the agent now delivers them.
- From the Drover on, the trader carried about 200 t per trip (5 goods of ~40 t) whatever its hold: depth stopped
  every good at ~40 t, so the Colossus's 1,490 t hold flew 85% empty and the ladder stopped paying. Early on the Skiff
  doubled its money on every run of arms or luxuries, limited only by its 29 t hold.

| Knob | Was | Now | Effect |
|---|---|---|---|
| `DEPTH.valueExp` / `refBase` | 0 / 55 | 1.2 / 160 | Depth now falls with value: ~1,900 t of ferrous or ~2,850 t of food moves a station by e, ~130 t of luxuries. Dear goods in a small hold saturate; bulk goods fill a big one. |
| `DEPTH.siteScale` station / city | 1 / 2.8 | 3 / 8.4 | Big ports are deep enough for bulk haulers. Colonies, outposts and digs keep their thin markets. |
| `DEPTH.halfLife` | 2.5 days | 3 days | Slightly slower recovery; with it the curve holds across the whole neighbourhood of settings, not one point. |

These are economy changes, not agent changes: the agents are as described above. The trader's curve is
path-dependent (route choices and upgrade timing), so nearby values were checked as well. With `valueExp` 1.2 and
half-life 3, station depth 2.8, 2.9, 3.0 and 3.1 all pass. The miner gains a little from deeper ports for cheap ore
(4.22M at 30 h); the fighter does not trade and is unchanged.

## Gate-network retune attempt (ISL-145): in-system margin

The formed galaxy moves the trader's home to system 160: two stations and a city that make and buy each other's
crystal, electronics and arms. The Skiff loops between them at one `dockDays` per hop and has about 78k by 1.05 h
on every spread, depth and half-life setting tried, so the trader ends 2 h at 77-127k (band 45-75k). Those knobs scale
in-system and inter-system trade together, so none of them could cut only the home loop.

`IN_SYSTEM_MARGIN.share` (`commodities.ts`, read in `galaxy.undisturbedPrice`) is the knob for that loop. Where one
market of a system makes a good and a different market of the same system needs it, local haulers close most of the
gap, so both ends keep only `share` of their spread (`1 + (spread - 1) * share`). A system without such a pair,
including every single-market system, prices exactly as before (`tests/world/economy.test.ts`). **It ships at share
0.6 with `ECON_SPREAD.in` 1.5** (was 1.4), the one set in the sweep below that passes every band for all three strategies.

17 full gate runs (trader / miner / fighter at 2 / 6 / 15 / 30 h; fighter was 58k / 292k / 1.18M / 3.33M in every run):

| share | other | trader | miner | gate |
|---|---|---|---|---|
| 1 | - | 81k / 358k / 1.05M / 4.12M | 50k / 277k / 1.74M / 4.22M | trader 2 h, 15 h; ratio 6-15 h |
| 0.8 | - | 88k / 308k / 1.05M / 3.54M | 46k / 260k / 1.54M / 3.78M | trader 2 h, 15 h |
| 0.7 | - | 57k / 330k / 807k / 1.39M | 45k / 252k / 1.41M / 3.53M | miner 2 h; trader 15 h, 30 h; ratios |
| 0.6 | - | 65k / 270k / 663k / 1.20M | 52k / 236k / 1.26M / 3.52M | trader 15 h, 30 h; ratios |
| 0.5 | - | 46k / 283k / 752k / 1.66M | 51k / 228k / 1.17M / 4.40M | trader 15 h, 30 h; ratios |
| 0.7 | in 1.45 | 83k / 361k / 1.13M / 3.20M | 46k / 259k / 1.53M / 3.76M | trader 2 h |
| 0.7 | out 0.76 | 72k / 350k / 1.15M / 3.07M | 45k / 252k / 1.41M / 3.53M | miner 2 h (44.8k) |
| 0.7 | scale 240 | 82k / 298k / 1.05M / 2.93M | 45k / 253k / 1.44M / 3.66M | trader 2 h, 15 h, 30 h |
| 0.6 | scale 260 | 57k / 313k / 1.21M / 3.12M | 43k / 245k / 1.35M / 3.47M | miner 2 h |
| 0.6 | out 0.74, in 1.45 | 69k / 340k / 1.26M / 2.77M | 44k / 250k / 1.35M / 3.44M | miner 2 h; trader 30 h |
| **0.6** | **in 1.5** | **63k / 353k / 1.21M / 4.05M** | **46k / 256k / 1.43M / 3.61M** | **pass** |
| 0.55 | in 1.5 | 65k / 293k / 1.21M / 2.39M | 45k / 251k / 1.40M / 3.51M | miner 2 h (44.6k); trader 30 h |
| 0.65 | in 1.5 | 85k / 390k / 1.00M / 3.44M | 47k / 261k / 1.54M / 3.80M | trader 2 h, 6 h, 15 h; ratio 6-15 h |
| 0.5 | in 1.5 | 65k / 246k / 953k / 2.57M | 43k / 245k / 1.32M / 3.36M | miner 2 h; trader 15 h, 30 h |
| 0.7 | in 1.5 | 84k / 391k / 1.37M / 3.68M | 48k / 266k / 1.57M / 3.91M | trader 2 h, 6 h |
| 0.6 | in 1.48 | 57k / 337k / 1.12M / 2.86M | 45k / 253k / 1.42M / 3.57M | trader 15 h, 30 h |
| 0.6 | in 1.52 | 71k / 404k / 1.37M / 2.79M | 46k / 258k / 1.53M / 3.75M | trader 6 h, 30 h |

Share 0.6 with `ECON_SPREAD.in` 1.5 is the only passing set, and it is a single point: share 0.55 and 0.65 fail, and so
do `in` 1.48 and 1.52. The trader's 30 h figure moves by 1.3-1.7M for a 0.05 step in share or a 0.02 step in `in`,
because each step re-routes it. Main's trader shows the same jumps on ±0.1 day of dock time (2.2-4.4M at 30 h).
The miner's 2 h figure sits on the 45k edge whenever the margin is on (43-48k), because its first ore sales are in
system too.

The gate is narrow at this point: no neighbour within ±0.05 share or ±0.02 `in` passes. The ±0.05 neighbour rule was
waived for this value by Technical Director ruling (ISL-145, via ISL-177); the owner bands and the gate code are
unchanged, so CI flags any later change that pushes the trader or miner out of band.
