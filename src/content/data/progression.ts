// Pilot progression and faction reputation tiers (design 9.1, 9.2). Data only: src/sim/progression.ts reads it.
// Numbers are first-pass tuning and need playtest data (design 10.1).

export type SkillTrack = 'combat' | 'trade' | 'mining' | 'exploration' | 'command';
export const SKILL_TRACKS: readonly SkillTrack[] = ['combat', 'trade', 'mining', 'exploration', 'command'];
export const TRACK_NAME: Record<SkillTrack, string> = { combat: 'Combat', trade: 'Trade', mining: 'Mining', exploration: 'Exploration', command: 'Command' };

export const MAX_RANK = 20;
/** RANK_XP[r - 1] = total XP (all tracks) needed to reach rank r. Rank 1 is free; rank 20 is ~22k XP. */
export const RANK_XP: readonly number[] = Array.from({ length: MAX_RANK }, (_, i) => 60 * i * i + 40 * i);

/** Track XP needed for perk tiers I..V of every track. */
export const PERK_XP: readonly number[] = [60, 250, 800, 2000, 4500];

/**
 * What perks change. Multipliers start at 1 and multiply together; flags OR; counts add.
 * Each key is read at exactly one sim hook (named in the comment).
 */
export interface PerkFx {
  /** combat.ts resolveDamage: damage the player's weapons deal */ dmgOut: number;
  /** combat.ts resolveDamage: damage the player takes from ships */ dmgIn: number;
  /** arena kill + missions.finish: bounty payouts */ bounty: number;
  /** economy.sellPrice */ sell: number;
  /** economy.buyPrice */ buy: number;
  /** economy.knownAveragePrice: the galaxy average price is visible */ avgPrice: boolean;
  /** missions.finish: delivery and smuggling rewards */ deliveryPay: number;
  /** economy.payLandingFee */ landingFee: number;
  /** economy.refine: refining fee */ refineFee: number;
  /** arena asteroid drops: tonnes per ore pickup */ oreYield: number;
  /** missions.finish: mining contract rewards */ miningPay: number;
  /** state.skimPass: Helium-3 per pass */ skim: number;
  /** economy.sellData: survey data payout */ dataPay: number;
  /** state.jumpFuel: fuel per jump */ jumpFuel: number;
  /** missions.finish: survey rewards */ surveyPay: number;
  /** galaxy map: anomalies are shown (read through perkFx by the map) */ anomaliesOnMap: boolean;
  /** state.callRescue: distress-call fee */ rescueFee: number;
  /** missions.finish: passenger rewards */ paxPay: number;
  /** progression.wingmanCap: extra wingmen */ wingmen: number;
  /** missions.finish: reputation gained from completed contracts */ repGain: number;
  /** economy.repairHull: repair cost */ repairCost: number;
}
export const BASE_FX: Readonly<PerkFx> = {
  dmgOut: 1, dmgIn: 1, bounty: 1, sell: 1, buy: 1, avgPrice: false, deliveryPay: 1, landingFee: 1, refineFee: 1, oreYield: 1,
  miningPay: 1, skim: 1, dataPay: 1, jumpFuel: 1, surveyPay: 1, anomaliesOnMap: false, rescueFee: 1, paxPay: 1, wingmen: 0, repGain: 1, repairCost: 1,
};

export interface PerkDef { id: string; track: SkillTrack; /** 1..5 */ tier: number; name: string; desc: string; fx: Partial<PerkFx>; }

const P = (track: SkillTrack, tier: number, name: string, desc: string, fx: Partial<PerkFx>): PerkDef => ({ id: `${track}${tier}`, track, tier, name, desc, fx });
export const PERKS: readonly PerkDef[] = [
  P('combat', 1, 'Steady Hand', 'Your weapons deal 5% more damage.', { dmgOut: 1.05 }),
  P('combat', 2, 'Bounty Hunter', 'Bounties pay 15% more.', { bounty: 1.15 }),
  P('combat', 3, 'Thick Skin', 'You take 8% less damage from other ships.', { dmgIn: 0.92 }),
  P('combat', 4, 'Gunnery Drills', 'Your weapons deal a further 7% more damage.', { dmgOut: 1.07 }),
  P('combat', 5, 'Ace', 'You take a further 8% less damage and bounties pay a further 15% more.', { dmgIn: 0.92, bounty: 1.15 }),
  P('trade', 1, 'Haggler', 'Markets pay you 2% more for cargo.', { sell: 1.02 }),
  P('trade', 2, 'Broker', 'Cargo costs you 3% less.', { buy: 0.97 }),
  P('trade', 3, 'Market Sense', 'The market shows the galaxy average price of every commodity.', { avgPrice: true }),
  P('trade', 4, 'Bulk Contracts', 'Delivery and smuggling contracts pay 15% more.', { deliveryPay: 1.15 }),
  P('trade', 5, 'Trade Baron', 'Landing fees are waived.', { landingFee: 0 }),
  P('mining', 1, 'Refinery Rates', 'Refining fees are 25% lower.', { refineFee: 0.75 }),
  P('mining', 2, 'Rock Reader', 'Each ore pickup from an asteroid yields 50% more.', { oreYield: 1.5 }),
  P('mining', 3, 'Union Card', 'Mining contracts pay 20% more.', { miningPay: 1.2 }),
  P('mining', 4, 'Skimmer', 'Gas giant skimming yields 50% more Helium-3.', { skim: 1.5 }),
  P('mining', 5, 'Deep Core', 'Each ore pickup yields a further 33% more.', { oreYield: 1.33 }),
  P('exploration', 1, 'Cartographer', 'Survey data sells for 10% more.', { dataPay: 1.1 }),
  P('exploration', 2, 'Efficient Jumps', 'Jumps use 10% less fuel.', { jumpFuel: 0.9 }),
  P('exploration', 3, 'Field Surveyor', 'Survey contracts pay 20% more.', { surveyPay: 1.2 }),
  P('exploration', 4, 'Anomaly Sense', 'Anomalies show on the galaxy map.', { anomaliesOnMap: true }),
  P('exploration', 5, 'Pathfinder', 'Distress calls cost half as much.', { rescueFee: 0.5 }),
  P('command', 1, 'Steward', 'Passenger contracts pay 15% more.', { paxPay: 1.15 }),
  P('command', 2, 'Wing Leader', 'Command one more wingman.', { wingmen: 1 }),
  P('command', 3, 'Diplomat', 'Completed contracts earn 25% more reputation.', { repGain: 1.25 }),
  P('command', 4, 'Quartermaster', 'Hull repairs cost 20% less.', { repairCost: 0.8 }),
  P('command', 5, 'Flag Officer', 'Command one more wingman.', { wingmen: 1 }),
];

/** Wingmen the player may command before any Command perk. */
export const BASE_WINGMEN = 1;
/** Escorts any player may have flying with them at most; Command tiers II-V raise the ceiling by one each, to 8 (progression.escortCeiling). */
export const BASE_ESCORTS = 4;

/**
 * XP per activity. Tracks get the XP; rank uses the sum over every track.
 * `per*` values scale with the quantity named.
 */
export const XP = {
  /** combat: per kill, plus per hull size (1..3), plus a warship-of-the-largest-class bonus */
  kill: 10, killPerSize: 10, killCapital: 40,
  /** trade: per credit of profit on a sale (profit = sale price minus what the player paid, or the base price) */
  tradePerProfit: 1 / 40,
  /** mining: per tonne of ore picked up, per asteroid broken, per tonne of Helium-3 skimmed */
  miningPerTonne: 3, roidBroken: 4, skimPerTonne: 2,
  /** exploration: first visit to a system, per survey scan, per credit of survey value */
  firstVisit: 15, scan: 10, scanPerCredit: 1 / 100,
  /** command: per wingman hired, per wingman kill (the fleet calls progression.wingmanHired / wingmanKill) */
  wingmanHired: 25, wingmanKill: 8,
  /** missions: base plus per credit of reward, into the mission type's track */
  mission: 15, missionPerCredit: 1 / 250,
} as const;

/** Which track a completed mission feeds. */
export const MISSION_TRACK: Record<string, SkillTrack> = {
  delivery: 'trade', smuggle: 'trade', passenger: 'command', bounty: 'combat', mining: 'mining', survey: 'exploration',
};

/** Rank gates (design 9.1: keep new players from being overwhelmed). */
export const HULL_RANK_BY_CLASS: Record<number, number> = { 1: 1, 2: 3, 3: 6, 4: 10, 5: 13, 6: 16 };
/** Per-hull overrides of the class gate, by hull id. */
export const HULL_RANK_OVERRIDE: Record<string, number> = { stiletto: 2, halberd: 3 };
/** Minimum rank to accept each mission type. Faction contracts carry their own `minRank`. */
export const MISSION_RANK: Record<string, number> = { delivery: 1, passenger: 1, mining: 1, survey: 1, bounty: 1, smuggle: 3 };
/** Minimum rank to take a bounty on a hull of each size class (on top of MISSION_RANK.bounty). */
export const BOUNTY_RANK_BY_CLASS: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 6, 5: 8, 6: 10 };

// ---------------------------------------------------------------- reputation tiers

export type RepTier = 'hostile' | 'wary' | 'neutral' | 'trusted' | 'honoured';
export const REP_TIERS: readonly RepTier[] = ['hostile', 'wary', 'neutral', 'trusted', 'honoured'];
export const REP_TIER_NAME: Record<RepTier, string> = { hostile: 'Hostile', wary: 'Wary', neutral: 'Neutral', trusted: 'Trusted', honoured: 'Honoured' };
/** Reputation (-100..100) at or below which a faction is Hostile: the combat threshold in combat.isHostile. */
export const REP_HOSTILE_MAX = -30;
/** Lowest reputation of each tier above Wary (Wary is anything above REP_HOSTILE_MAX and below Neutral). */
export const REP_TIER_MIN: Record<'neutral' | 'trusted' | 'honoured', number> = { neutral: -5, trusted: 25, honoured: 75 };

export interface RepUnlocks {
  /** price multiplier on goods, modules and hulls bought in the faction's space (1 = list price) */ priceMul: number;
  /** may buy modules built for this faction */ factionModules: boolean;
  /** largest size class (1..6) of this faction's hulls the player may buy; 0 = none */ factionHullClass: number;
  /** the faction posts its own contracts to the player */ factionMissions: boolean;
  /** the faction trusts the player with its highest contracts */ eliteMissions: boolean;
  /** the faction's title is the player's (Honoured only) */ title: boolean;
}
export const REP_UNLOCKS: Record<RepTier, Readonly<RepUnlocks>> = {
  hostile: { priceMul: 1.25, factionModules: false, factionHullClass: 0, factionMissions: false, eliteMissions: false, title: false },
  wary: { priceMul: 1.1, factionModules: false, factionHullClass: 0, factionMissions: false, eliteMissions: false, title: false },
  neutral: { priceMul: 1, factionModules: false, factionHullClass: 0, factionMissions: false, eliteMissions: false, title: false },
  trusted: { priceMul: 0.95, factionModules: true, factionHullClass: 3, factionMissions: true, eliteMissions: false, title: false },
  honoured: { priceMul: 0.9, factionModules: true, factionHullClass: 6, factionMissions: true, eliteMissions: true, title: true },
};

/** Titles granted at Honoured. Factions not listed use `${short} Honoured`. */
export const FACTION_TITLES: Record<string, string> = {
  concord: 'Envoy of the Concord', hegemony: 'Hegemon\'s Blade', combine: 'Combine Shareholder', freehold: 'Freeholder of the League',
  covenant: 'Lumen Archivist', drift: 'Clanfriend', redwake: 'Red Wake Captain', ashen: 'Ash-Sworn', independent: 'Free Captain',
};
