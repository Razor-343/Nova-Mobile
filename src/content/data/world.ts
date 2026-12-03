// Living-galaxy tuning (ISL-25 M4, design 8.4, 8.5, 10.1-10.3). Every number the world tick, law, market depth,
// insurance, ammunition and the balance sim use lives here, so balance passes change data, not code.
// Mirrors living.ts WorldEventKind (content may not import sim; tests/world checks the two agree).
type WorldEventKind = 'famine' | 'war' | 'plague' | 'boom';

/** Faction war (8.4). Control is 0..100 per faction per contested system. */
export const WAR = {
  maxContested: 36,          // the tick only moves control in this many border systems
  maxClaimants: 3,           // owner plus at most two challengers per system
  ownerBase: 70,             // control of the seeded owner before anything has happened
  challengerBase: 18,        // control of a bordering enemy before anything has happened
  ownerRegen: 0.035,         // per day, the owner's control relaxes this fraction of the way back to ownerBase
  challengerDecay: 0.03,     // per day, a challenger outside an offensive relaxes toward challengerBase
  drift: 0.9,                // daily random walk of a challenger, per bordering system it owns
  offensiveWindow: 14,       // days per offensive window
  offensiveChance: 0.14,     // chance a given system sees an offensive in a window
  offensivePush: 3.4,        // extra daily control the attacker gains during its offensive
  flipMargin: 6,             // a challenger must lead the owner by this much to take the system
  pirateCap: 42,             // pirates never hold more control than this, and never own a capital
  killShift: 0.9,            // control a player kill removes from the victim's faction, per mount-size point
  missionShift: [6, 14],     // control moved by a war contract (min, max), by contract size
  flipEventDays: 6,          // a flip leaves a 'war' market event behind for this many days
  yardMinControl: 35,        // shipyards close while the owner's control is below this (sieges)
  tariff: 0.08,              // price shift (+-) a new owner's tariffs bring to each commodity
};

/** Dynamic market events (10.2): a few days each, galaxy-wide cap. `price` multiplies the commodity price in the system. */
export const EVENTS: { chance: number; maxActive: number; kinds: Record<WorldEventKind, { w: number; days: [number, number]; price: Record<string, number> }> } = {
  chance: 0.22, maxActive: 8,
  kinds: {
    famine: { w: 3, days: [4, 8], price: { food: 2.1, water: 1.6, biologics: 1.4, medicine: 1.2 } },
    plague: { w: 2, days: [4, 8], price: { medicine: 2.4, biologics: 1.7, food: 1.15 } },
    boom: { w: 3, days: [3, 6], price: { ferrous: 1.5, rareearth: 1.5, crystal: 1.4, ice: 1.4, machinery: 1.35 } },
    war: { w: 1, days: [4, 7], price: { arms: 1.9, alloys: 1.4, medicine: 1.4, helium: 1.3, food: 1.2 } },
  },
};

/**
 * Market depth (10.2): a market absorbs `scale` t of a commodity worth `refBase` before its price moves by a factor of e;
 * dearer goods have thinner markets (scale x (refBase / base)^valueExp). Selling ~1900 t of ferrous ore at a station
 * takes its price to 37%; luxuries move as far after ~130 t. Big ports are deep enough to fill a bulk hauler with cheap
 * goods, while dear goods in a small hold saturate quickly (ISL-43: the trader ladder pays off with the hull size, and
 * the starter hold no longer doubles its money per run).
 */
export const DEPTH = {
  scale: 180, refBase: 160, valueExp: 1.2,
  siteScale: { city: 8.4, station: 3, colony: 0.6, outpost: 0.45, dig: 0.5 } as Record<string, number>,
  halfLife: 3,               // days for a pushed market to recover half way
  min: 0.35, max: 2.5,       // price never leaves 35%..250% of the undisturbed price
  pruneBelow: 0.5,           // t; the tick drops entries that have recovered to within this
  maxEntries: 400,
};

/** Law (8.5). Bounty in credits per faction; status from bounty and standing. */
export const LAW = {
  suspectBounty: 1, wantedBounty: 2500, kosBounty: 25000,
  suspectRep: -5, wantedRep: -30, kosRep: -60,
  crimes: {
    smuggling: { bounty: 600, perValue: 0, rep: -6 },
    assault: { bounty: 400, perValue: 0.01, rep: -4 },
    murder: { bounty: 1500, perValue: 0.05, rep: 0 },   // the arena already cuts standing on a lawful kill
    boarding: { bounty: 2500, perValue: 0.03, rep: -10 },
    trespass: { bounty: 1200, perValue: 0, rep: -5 },
    evasion: { bounty: 2000, perValue: 0, rep: -8 },
    fraud: { bounty: 3000, perValue: 0, rep: -6 },
  } as Record<string, { bounty: number; perValue: number; rep: number }>,
  valuePerSize: [0, 45000, 260000, 1500000],            // victim hull value by mount size when the caller has no better figure
  decayRate: 0.012, decayFlat: 15,                      // daily bounty decay in lawful space
  fineMult: 1.1,                                        // paying off a bounty costs this much of it
  bribeBase: 0.2, bribePerCorruption: 0.65,             // chance = base + corruption * per
  bribeCost: 0.95, bribeCostPerCorruption: -0.55,       // cost = bounty * (cost + corruption * per), at least bribeMin
  bribeMin: 250, bribeFailPenalty: 0.3, bribeFailFlat: 500,
  fakeCost: 9000, fakeDays: 30, fakeDetect: 0.12,
  scanChance: 0.6,                                      // chance a lawful port scans an arriving ship (before stealth)
  finePerTon: 400, scanRep: -8,
  hiddenDetect: 0.15,                                   // chance a scan finds what a hidden compartment holds
  dumpSpotted: 0.35, dumpFine: 300,
  /** Hidden-compartment module ids -> tonnes of cargo they keep out of a scan. */
  compartments: { compartment1: 6, compartment2: 18 } as Record<string, number>,
  police: { base: 1, perCoverage: 2, kosExtra: 2 },
  hunters: { minBounty: 2500, perLog: 1.3, max: 5 },
};

/** Corruption 0..1 per faction (bribes). Minor groups and unlisted factions use `default`, pirates `pirate`. */
export const CORRUPTION: Record<string, number> = {
  default: 0.4, pirate: 0.85,
  concord: 0.2, hegemony: 0.12, combine: 0.75, freehold: 0.35, covenant: 0.1, drift: 0.45, independent: 0.55,
  korvane: 0.08, helix: 0.25, ironvein: 0.4, aurelian: 0.6, thalassa: 0.3, orison: 0.05, vesper: 0.15, kestrel: 0.45,
  brandt: 0.4, quorum: 0.1, stellan: 0.5, tessera: 0.2, longhaul: 0.55, rimward: 0.3,
};

/** Insurance (10.2): premium on purchase, payout on death, both fractions of the ship's resale value. */
export const INSURANCE = { premium: 0.06, payout: 0.65, minPremium: 300 };

/**
 * Ammunition as a credit sink (10.2): each round costs its record `price` times this when a magazine is refilled. The
 * record prices are cargo prices for whole lots (A4); at x1 one fight costs 10-50x its bounty. Tuned by the balance sim.
 */
export const AMMO_COST = { mult: 0.017 };

/** Wingman wages (8.1): unpaid days before a wingman walks. */
export const WAGES = { dismissAfter: 3 };

/** World tick. */
/** `catchUpCap`: days ticked in full after an absence. Days beyond it were dropped; since ISL-64 they are skimmed in summary: at most `summarySteps` war ticks, evenly spaced, so a multi-year skip costs a bounded amount. */
export const TICK = { catchUpCap: 60, summarySteps: 90 };

/**
 * While the app is closed (Addendum D1): the galaxy keeps running on the wall clock, but docked crew are on leave and nothing
 * hostile touches an unattended ship. An absence is any gap of at least `minGapDays` galaxy days between two looks at the game.
 * Wages and storage rent are charged for at most the last `chargeDays` days of an absence; no unpaid-day counters run, so nobody
 * quits and no goods are impounded while the pilot is away.
 */
export const AWAY = { minGapDays: 1, chargeDays: 3 };

/**
 * Balance sim (design 10.3, scripts/balance-sim.ts). Prices, depth, offers, bounties, ship costs, fuel, repairs, fees
 * and insurance come from the live game code; the numbers below are only the parts the headless agents abstract:
 * how long things take, how much ore a laser cuts, and what a fight costs. DAYS_PER_HOUR maps sim days to play time.
 */
export const BALANCE = {
  /** Game days per hour played: a jump costs 1 + distance/90 days (about 2), and a focused hour is ~15 jumps. (The live game now runs 24 days per real hour, sim/clock.ts; this abstraction is the balance sim's own.) */
  daysPerHour: 30,
  hours: 30,
  dockDays: 2.2,              // in-system flight to a station, docking and the trade screens (about 4 minutes)
  upgradeReserve: 0.25,       // agents keep this fraction of a new ship's price as working capital
  /** Ship ladders per strategy: unfactioned hulls a shipyard of the right tech sells. */
  ladders: {
    trader: ['skiff', 'mule', 'drover', 'colossus', 'brimstone'],
    miner: ['skiff', 'pickaxe', 'deepcore', 'leviathan'],
    fighter: ['skiff', 'gnat', 'halberd', 'bulwark', 'warden', 'tribune', 'sovereign'],
  } as Record<string, string[]>,
  mining: {
    tPerPowerDay: 0.062,       // t of ore per day per point of fitted mining power (weapon dmg x mining factor)
    minPower: 6,              // a hull with no mining laser still chips rock with its guns
    perDrill: 90,             // mining power per point of fitted core drill (the `drill` stat)
    maxTripDays: 6,
  },
  fighter: {
    killDays: 0.35,           // time to find, fight and loot one target, per mount size (x (0.5 + 0.5 size))
    huntDays: 3,              // a hunting sweep through a dangerous system when no contract suits
    huntRange: 10, huntStay: 20, // jumps a hunter looks for a frontier, and sweeps it expects to fly there
    huntKillsPerDanger: 7,    // kills per sweep at danger 1
    ammoCrPerPoint: 115,      // ammo credits (record price x1) per hull+shield point destroyed: median of live Arena fights (balance.sim.test)
    damagePerPoint: 0.12,     // hull points the fighter loses per target point destroyed (before the hull-ratio scale)
    maxTargetValue: 2.2,      // fights targets up to this multiple of its own ship value
  },
  /** CI gate (10.1): target = band midpoint, or the lower edge for the open-ended band; pass within +-tolerance. */
  checkpoints: [{ h: 2, lo: 40000, hi: 80000 }, { h: 6, lo: 200000, hi: 400000 }, { h: 15, lo: 1000000, hi: 2000000 }, { h: 30, lo: 4000000, hi: Infinity }],
  tolerance: 0.25,
  span: 0.5,                  // hours either side of a checkpoint the gate averages wealth over
  maxIncomeRatio: 2,
  ammoShareOfBounty: [0.04, 0.35] as [number, number],
};
