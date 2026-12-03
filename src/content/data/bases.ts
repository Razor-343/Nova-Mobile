// ISL-27 (design 8.6 outposts, Addendum B5 player-built stations): content tables. Data only, no sim, no DOM.
// Validated by validateBases() below (tests/bases.test.ts). Original IP, no external assets.
import { GATE_SIZES, GateSizeId } from './gateways';

export type BaseModuleId =
  | 'rig' | 'refinery' | 'depot' | 'hab'                                           // outpost structures (8.6)
  | 'core' | 'reactor' | 'dock' | 'habitat' | 'storage' | 'factory' | 'shipyard' | 'turret' | 'sensor' | 'market'   // station modules (B5)
  | GateSizeId;                                                                      // player gateways (ISL-67, D4)

export type BaseRole = 'engineer' | 'gunner' | 'quartermaster' | 'scientist' | 'pilot';
/** Which holding a module can be built on: a ground outpost, an orbital or upgraded station, or both. */
export type BaseWhere = 'outpost' | 'station' | 'both';

export interface BaseModuleDef {
  id: BaseModuleId; name: string; desc: string; where: BaseWhere;
  /** Credits paid when the order is placed (labour and fittings). */
  cost: number;
  /** Real materials, hauled in: commodity id -> tonnes. Delivered into the holding's store; construction draws on them each day. */
  materials: Record<string, number>;
  /** Days of work once every material is on site. */
  days: number;
  /** Crew needed in these roles for the module to run. */
  crew: Partial<Record<BaseRole, number>>;
  /** Power: positive supplies, negative draws. */
  power: number;
  /** Berths added for staff living at the holding. */
  berths?: number;
  /** Extra free storage in cubic metres (ISL-148). */
  storage?: number;
  /** Services the site offers once this module runs (existing service ids). */
  services?: string[];
  /** Defence rating added to a raid's resistance when staffed. */
  defence?: number;
  /** Raid chance multiplier while this module runs (sensor array: warning). */
  warning?: number;
  /** Highest upgrade level (1 = no upgrades). Each level multiplies output and upkeep. */
  maxLevel: number;
  /** Production per day at level 1. A rig's `out` is the ore the ground yields; this field is its tonnes per day. */
  makes?: { in: Record<string, number>; out: Record<string, number> } | { ore: number };
  /** Station module: at most this many per holding (default unlimited). */
  limit?: number;
}

const M = (d: BaseModuleDef): BaseModuleDef => d;
export const BASE_MODULES: readonly BaseModuleDef[] = [
  // ---- outpost structures: a mining rig, refinery, depot or hab (8.6)
  M({ id: 'rig', name: 'Mining rig', desc: 'Bores the claim and sends its best ore to the store. A gas giant yields helium.', where: 'both', cost: 14000,
    materials: { machinery: 6, alloys: 10 }, days: 3, crew: { engineer: 1 }, power: -4, maxLevel: 3, makes: { ore: 8 } }),
  M({ id: 'refinery', name: 'Refinery', desc: 'Smelts ferrous ore into refined alloys.', where: 'both', cost: 22000,
    materials: { machinery: 8, alloys: 12 }, days: 4, crew: { engineer: 1 }, power: -5, maxLevel: 3, makes: { in: { ferrous: 4 }, out: { alloys: 3 } } }),
  M({ id: 'depot', name: 'Depot', desc: 'Warehouse space for the store.', where: 'outpost', cost: 6000,
    materials: { alloys: 8 }, days: 2, crew: {}, power: -1, maxLevel: 3, storage: 6000 }),
  M({ id: 'hab', name: 'Hab', desc: 'Prefab quarters. Staff need berths to live here.', where: 'outpost', cost: 9000,
    materials: { alloys: 6, polymers: 6 }, days: 2, crew: {}, power: -2, maxLevel: 1, berths: 2 }),
  // ---- station modules (B5). The core is the heart: power, berths and the dock lights.
  M({ id: 'core', name: 'Station core', desc: 'The hub every module bolts to. A small reactor, quarters and the docking lights.', where: 'station', cost: 60000,
    materials: { alloys: 40, machinery: 20, electronics: 10 }, days: 8, crew: { engineer: 1 }, power: 20, berths: 4, storage: 4000, services: ['fuel'], maxLevel: 1, limit: 1 }),
  M({ id: 'reactor', name: 'Reactor', desc: 'More power for more modules.', where: 'station', cost: 20000,
    materials: { alloys: 15, machinery: 8 }, days: 4, crew: {}, power: 16, maxLevel: 1 }),
  M({ id: 'dock', name: 'Dock', desc: 'Docking arms: ships can land, refuel and be repaired here.', where: 'station', cost: 18000,
    materials: { alloys: 15, machinery: 6 }, days: 4, crew: { engineer: 1 }, power: -3, services: ['fuel', 'repair'], maxLevel: 1, limit: 1 }),
  M({ id: 'habitat', name: 'Habitat ring', desc: 'Quarters and a cantina: hire crew here, and house them.', where: 'station', cost: 25000,
    materials: { polymers: 12, alloys: 12 }, days: 5, crew: {}, power: -4, berths: 6, services: ['bar'], maxLevel: 1 }),
  M({ id: 'storage', name: 'Storage hold', desc: 'Bulk storage (Addendum B1).', where: 'station', cost: 12000,
    materials: { alloys: 10 }, days: 3, crew: {}, power: -1, storage: 8000, maxLevel: 1 }),
  M({ id: 'factory', name: 'Factory', desc: 'Presses alloys and polymers into machinery.', where: 'station', cost: 40000,
    materials: { machinery: 12, alloys: 18, electronics: 6 }, days: 6, crew: { engineer: 2 }, power: -6, maxLevel: 3, makes: { in: { alloys: 3, polymers: 1 }, out: { machinery: 3 } } }),
  M({ id: 'shipyard', name: 'Small shipyard', desc: 'Builds and sells small hulls (size 2 and under).', where: 'station', cost: 70000,
    materials: { alloys: 30, machinery: 18, electronics: 10 }, days: 8, crew: { engineer: 2 }, power: -8, services: ['shipyard'], maxLevel: 1, limit: 1 }),
  M({ id: 'turret', name: 'Defence turret', desc: 'A staffed turret. Raiders must beat the turrets to take the goods.', where: 'station', cost: 16000,
    materials: { arms: 4, alloys: 8 }, days: 3, crew: { gunner: 1 }, power: -3, defence: 8, maxLevel: 1 }),
  M({ id: 'sensor', name: 'Sensor array', desc: 'Sees raiders coming: fewer raids reach the station.', where: 'station', cost: 14000,
    materials: { electronics: 6, alloys: 4 }, days: 3, crew: { scientist: 1 }, power: -2, warning: 0.6, maxLevel: 1, limit: 1 }),
  M({ id: 'market', name: 'Market', desc: 'Makes the station a market node: traffic buys the store\'s goods and prices around it shift.', where: 'station', cost: 30000,
    materials: { electronics: 6, machinery: 6 }, days: 4, crew: { quartermaster: 1 }, power: -3, services: ['market'], maxLevel: 1, limit: 1 }),
  // ---- player gateways (D4): the most construction in the game. One gate per station (sim/game/gateways.ts enforces it across sizes).
  ...GATE_SIZES.map(g => M({ id: g.id, name: g.name, desc: `${g.desc} Linked to a gate at another star, it opens an instant crossing.`, where: 'station', cost: g.cost,
    materials: g.materials, days: g.days, crew: { engineer: 2 }, power: g.power, maxLevel: 1, limit: 1 })),
];
export const BASE_MODULE: Record<string, BaseModuleDef> = Object.fromEntries(BASE_MODULES.map(m => [m.id, m]));

/**
 * Limits for 1.0 (B5: at most 8 stations with 12 modules each; raising them later is a content change). ISL-147 (Addendum E3,
 * owner decision E15.5): at most 2 player stations and 2 outposts per body (planet, moon or star); the galaxy-wide totals stay.
 */
export const BASE_LIMITS = { stations: 8, stationModules: 12, outposts: 16, outpostModules: 4, stationsPerBody: 2, outpostsPerBody: 2 };

export const BASE_RULES = {
  /** Credits to claim ground or an orbit, before the richness surcharge. */
  claimCost: 8000,
  /** Surcharge per credit of ore value per tonne at the claim (best ore base price x richness): a crystal vein costs far more than iron. */
  claimRichness: 150,
  /** Free power every holding has from its solar panels. */
  basePower: 6,
  /** Berths a bare claim has (a tent). */
  baseBerths: 2,
  /** Daily upkeep as a fraction of a module's cost, times its level (a credit sink, design 10.1). */
  upkeep: 0.0015,
  /** Cost of raising a module one level: this fraction of its cost times the new level. */
  upgradeCost: 0.9,
  /** Output multiplier per level above 1. */
  levelOutput: 0.6,
  /** An outpost can become a station once it has this many built structures. */
  upgradeNeeds: 2,
  /** Credits to convert an outpost into a station claim. */
  upgradeCost2: 20000,
  /** Market traffic: tonnes the market buys per day at this fraction of the local price. */
  tradePerDay: 6, tradePrice: 0.75,
  /** Docking fees a running dock earns per day, per holding size class (a small trickle). */
  dockFee: 40,
  /** Price pressure around a producer: at a full store the price of what it makes falls by this much in its system. */
  priceCut: 0.1, priceFull: 60,
  /** Days a damaged module takes to repair, and the fraction of its cost. */
  repairDays: 3, repairCost: 0.1,
  /** Production fraction while besieged. */
  siegeProduction: 0.5, siegeDays: 3,
};

export const RAID = {
  /** Daily raid chance = base + danger * dangerMul (system danger 0..1), x2 in pirate space. */
  base: 0.012, dangerMul: 0.04, pirateMul: 2, richMul: 0.00000015,
  /** Raid strength = floor + danger * dangerStr + stock value * valueStr, scaled by a seeded 0.7..1.3. */
  floor: 4, dangerStr: 22, valueStr: 0.0004,
  /** Defence: each patrol ship at the holding's system, each owned station turret (see module defence), and the claim's own watch. */
  patrolShip: 5, watch: 1,
  /** Fraction of each stocked good a lost raid carries off, at worst. */
  lootMax: 0.5, lootMin: 0.1,
  /** A repelled raid damages a patrol ship by this fraction of its hull at most. */
  patrolDamage: 0.12,
};

/** Content checks. `commodities`: known commodity ids; returns a list of problems (empty = valid). */
export function validateBases(commodities: readonly string[], services: readonly string[]): string[] {
  const e: string[] = [];
  const ids = new Set<string>(); const com = new Set(commodities); const svc = new Set(services);
  const roles = new Set(['engineer', 'gunner', 'quartermaster', 'scientist', 'pilot']);
  for (const m of BASE_MODULES) {
    const p = `module[${m.id}]`;
    if (ids.has(m.id)) e.push(`${p}: duplicate id`); ids.add(m.id);
    if (!m.name || !m.desc) e.push(`${p}: needs a name and a description`);
    if (!(m.cost > 0)) e.push(`${p}: cost must be positive`);
    if (!(m.days >= 1)) e.push(`${p}: days must be at least 1`);
    if (!(m.maxLevel >= 1 && m.maxLevel <= 5)) e.push(`${p}: maxLevel 1..5`);
    for (const k in m.materials) { if (!com.has(k)) e.push(`${p}: unknown material '${k}'`); if (!(m.materials[k] > 0)) e.push(`${p}: material '${k}' needs a positive quantity`); }
    for (const k in m.crew) if (!roles.has(k)) e.push(`${p}: unknown crew role '${k}'`);
    for (const s of m.services ?? []) if (!svc.has(s)) e.push(`${p}: unknown service '${s}'`);
    if (m.makes) {
      if ('ore' in m.makes) { if (!(m.makes.ore > 0)) e.push(`${p}: ore rate must be positive`); }
      else for (const k of [...Object.keys(m.makes.in), ...Object.keys(m.makes.out)]) if (!com.has(k)) e.push(`${p}: unknown commodity '${k}'`);
    }
    if (m.where === 'outpost' && m.services?.length) e.push(`${p}: an outpost structure cannot offer services`);
  }
  const core = BASE_MODULE.core; if (!core || core.power <= 0) e.push('the station core must supply power');
  if (!(BASE_LIMITS.stations >= 1 && BASE_LIMITS.stationModules >= BASE_MODULES.filter(m => m.where !== 'outpost' && m.limit === 1).length)) e.push('limits cannot hold the one-of modules');
  return e;
}
