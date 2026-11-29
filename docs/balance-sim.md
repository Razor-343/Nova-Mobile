# Balance sim and the living-galaxy economy (ISL-25 M4, design 10.1-10.3)

`npm run balance` runs `tests/world/balance.sim.test.ts`, which plays `scripts/balance-sim.ts` and prints the table.
CI runs the same file as its own step (`.github/workflows/ci.yml`), and `npm test` includes it. It takes about 8 s.

## What the sim is

Three scripted agents play 30 hours each, deterministically (galaxy seed, agent seed, day; no wall clock, no
`Math.random`), on the real game code:

- **trader**: best-margin trades from its current system to markets within two jumps, sized tonne by tonne against
  market depth on both ends, filling the hold with several commodities for one destination; takes freight contracts
  from the live mission board.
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
trader      63.4k    328.3k   1.37M    3.32M    Skiff > Mule > Drover > Colossus
miner       48.6k    269.4k   1.61M    3.90M    Skiff > Pickaxe > Deepcore > Leviathan
fighter     64.0k    298.4k   1.30M    3.62M    Skiff > Gnat > Halberd > Bulwark > Warden
fighter ammo 946.6k over 1,091 kills = 16.3% of 5.82M bounty income
income ratio per segment: 1.43, 1.20, 1.35, 1.19 (max 2)
```

Ship tiers lag the 10.1 example column. No agent owns a capital ship at 30 h: each keeps a working reserve, and
every purchase loses about 30% to resale. Tiers are printed, not gated.

## Tuning done in this pass (data only; the test bounds were not changed)

| Knob | Was | Now | Why |
|---|---|---|---|
| `ECON_SPREAD.out` (commodities.ts, was a literal in `galaxy.price`) | 0.66 | 0.80 | The 0.66 / 1.4 producer-consumer spread is a 2.1x markup; inside one capital system the trader compounded about 100% per hop and reached 495k by 2 h. `in` stays 1.4. |
| `DEPTH` (new) | - | scale 180 t at a station, x2.8 at cities, 35%-250% bounds, half-life 2.5 days | Depth is what lets income stop scaling with hold size late in the game. Selling 200 t of ferrous ore at a station drops it to the 35% floor. |
| `AMMO_COST.mult` (new) | 1 | 0.017 | Ammo record prices are cargo prices for lots (tungsten slug 520 cr, missiles 1,200-6,000 per round). At 1x, one fight cost 10-50x its bounty. |
| `BALANCE.*` (new) | - | see world.ts | The agent abstractions: dock time, mining yield (0.062 t per mining-power day, 90 power per drill point), hunting (7 kills per sweep at danger 1, range 10, 20 sweeps per stay) and fight costs. |

Other modelling fixes found while tuning: lasers carry `maxRounds = Infinity`, so the rearm cost skips them. A
buy-then-sell round trip at one market used to gain one depth step per tonne; a sold tonne is now priced after it
lands, so the round trip can never profit (regression test in `tests/world/economy.test.ts`).
