// Player outposts and stations (ISL-27, design 8.6 and Addendum B5). A claim on unclaimed ground or an orbit becomes a
// Holding: an outpost of up to four structures (rig, refinery, depot, hab) that can be upgraded into a station of up to 12
// modules (core, reactor, dock, habitat, storage, factory, small shipyard, turrets, sensor array, market).
//
// Everything is deterministic and runs on day ticks (worldTick.ts calls basesDay): construction draws real materials from the
// holding's store (the ISL-55 station store at the holding's site), crew ashore at the site staff the modules, power is a
// budget, production and market sales are plain arithmetic, and raids roll from a seed keyed by holding and day. Nothing
// is ever simulated physically while the player is elsewhere, and nothing is deleted without a record: a lost raid carries off
// part of the store and knocks a module offline for a few days; it never removes the holding.
//
// The holding is a Site (galaxy.ts overlay): on the claimed body for a ground claim, on a station body in orbit around it for an
// orbit claim (ISL-120, playerStations.ts), so docking, the storage tab, haulers, the market and the assets overview all work
// with the code that already exists for stations.
import { COMMODITY, FACTION, SHIP } from '../../content/tables';
import { JOB_ITEM } from '../../content/jobs';
import { BASE_LIMITS, BASE_MODULE, BASE_RULES, BaseModuleDef, BaseModuleId, BaseRole, RAID } from '../../content/data/bases';
import { GALAXY_SEED } from '../../content/expand';
import { RNG, clamp, esc, hashStr } from '../../core/util';
import { Body, Site, SysDetail, bodyIn, findBody, findSite, galaxy, undisturbedPrice } from './galaxy';
import { isReal } from './layout';
import { PLAYER_STATION_DESC, syncStationBodies } from './playerStations';
import { gameDay } from '../clock';
import { P, addCredits, computeStats, logLine } from './state';
import { pushNews } from './news';
import { HOLDING_NAME_MAX, Holding, BaseModuleState, HoldingOrbit } from './baseTypes';
import type { RealDetail } from './realDetail';
import { PLAYER_STATION_KM, PlaceCheck, checkPlacement } from './placement';
import { applyWarEffort, claimants, systemOwner } from './war';
import { storageCapOf, storageUsed, storeAt } from './assets';
import { isGateModule, GATE } from '../../content/data/gateways';
import { gateModule, siteCheck, unlicensed } from './gateSite';
import { uniqueBaseName } from './galaxyNames';

export type Result = { ok: boolean; msg: string };
/** Why a credit price cannot be paid: how much is missing and what the price is, or '' when `credits` covers it (ISL-119). */
export const shortfallText = (cost: number, credits: number): string => credits >= cost ? '' : `Need ${Math.ceil(cost - credits).toLocaleString()} more cr (costs ${cost.toLocaleString()})`;
const fail = (msg: string): Result => ({ ok: false, msg });
const ok = (msg: string): Result => ({ ok: true, msg });

// ------------------------------------------------------------------ lookups

export const holdingSiteId = (h: Pick<Holding, 'body' | 'id'>): string => `${h.body}/${h.id}`;
export const holdingById = (id: string): Holding | undefined => P.bases.list.find(h => h.id === id);
export const holdingOfSite = (siteId: string): Holding | undefined => P.bases.list.find(h => holdingSiteId(h) === siteId);
/** True for the player's orbital station: it sits above its host body, so surface hazards do not apply to landing there. */
export const isOrbitalSite = (s: { id: string }): boolean => holdingOfSite(s.id)?.mode === 'orbit';
/** The first holding on or around a body (several may share one since ISL-147: see holdingsAtBody). */
export const holdingAtBody = (bodyId: string): Holding | undefined => P.bases.list.find(h => h.body === bodyId);
export const stationCount = (): number => P.bases.list.filter(h => h.kind === 'station').length;
export const outpostCount = (): number => P.bases.list.filter(h => h.kind === 'outpost').length;
const def = (m: BaseModuleState): BaseModuleDef => BASE_MODULE[m.id];

// ------------------------------------------------------------------ the site overlay

let version = 0;
/** Marks the holdings' sites stale: the overlay rebuilds them on the next systemDetail(). */
export const touchBases = (): void => { version++; };
/** Bumped on every change to any holding: the renderer rebuilds player station models when it moves (ISL-120). */
export const basesVersion = (): number => version;
const applied = new WeakMap<SysDetail, { p: unknown; v: number }>();

/**
 * Adds the player's holdings of this system: a ground holding is a site on its body; an orbit holding is a station body in
 * orbit around the claimed body, with the holding's site on it (ISL-120). Removes what no longer exists. Cheap when nothing
 * changed, so the arena calls it every step to pick up a claim made while in the system.
 */
export function overlayHoldings(det: SysDetail): void {
  const rec = applied.get(det);
  if (rec && rec.p === P && rec.v === version) return;
  for (const b of det.bodies) if (b.sites.some(s => s.holding)) b.sites = b.sites.filter(s => !s.holding);
  const mine = P?.bases ? P.bases.list.filter(h => h.sys === det.sys.id) : [];
  const orbits: { h: Holding; host: Body }[] = [];
  for (const h of mine) { const host = h.mode === 'orbit' ? bodyIn(det.bodies, h.body) : null; if (host && host.holding === undefined) orbits.push({ h, host }); }
  const stations = syncStationBodies(det, orbits, P, isReal());
  for (const h of mine) {
    const b = stations.get(h.id) ?? bodyIn(det.bodies, h.body); if (!b) continue;
    b.sites.push(holdingSite(h, b));
  }
  applied.set(det, { p: P, v: version });
}

/** The services a holding's running modules offer. */
export function holdingServices(h: Holding): string[] {
  const out = new Set<string>();
  for (const r of runStates(h)) if (r.running) for (const s of def(r.mod).services ?? []) out.add(s);
  return [...out];
}
function holdingSite(h: Holding, b: Body): Site {
  const sys = galaxy()[h.sys];
  const station = h.kind === 'station';
  return {
    id: holdingSiteId(h), name: h.name, kind: station ? 'station' : 'outpost', econ: station ? 'industrial' : 'mining',
    services: holdingServices(h), tech: Math.max(2, sys.tech), faction: 'none',
    desc: station ? PLAYER_STATION_DESC : 'Your outpost: a claim with a few structures and a pad.',
    bodyIdx: b.idx, sysId: h.sys, fee: 0, minRep: -100, holding: h.id,
  };
}

// ------------------------------------------------------------------ derived state: power, crew, running modules

export interface RunState { mod: BaseModuleState; running: boolean; why: string }
/** Staff living at a holding: crew ashore at its site, as many as it has berths, in roster order. */
export function staffOf(h: Holding): { crew: typeof P.assets.crew; berths: number; idle: number } {
  const site = holdingSiteId(h);
  const ashore = P.assets.crew.filter(c => c.ship === null && c.at === site);
  const berths = berthsOf(h);
  return { crew: ashore.slice(0, berths), berths, idle: Math.max(0, ashore.length - berths) };
}
export function berthsOf(h: Holding): number {
  let n = BASE_RULES.baseBerths;
  for (const m of h.modules) if (m.state === 'built') n += def(m).berths ?? 0;
  return n;
}
/** Power budget: supply from the claim and built, undamaged generators; draw from every built consumer. */
export function powerOf(h: Holding, day: number = gameDay()): { supply: number; draw: number } {
  let supply = BASE_RULES.basePower, draw = 0;
  for (const m of h.modules) { if (m.state !== 'built' || m.downUntil > day) continue; const p = def(m).power; if (p > 0) supply += p; else draw -= p; }
  return { supply, draw };
}
/**
 * Which built modules run today. Modules are served in the order they were built: each needs power left in the budget and
 * its crew roles free among the staff. A damaged module is offline; a module without staff or power says why.
 */
export function runStates(h: Holding, day: number = gameDay()): RunState[] {
  const pool: Partial<Record<BaseRole, number>> = {};
  for (const c of staffOf(h).crew) { const r = c.role as BaseRole; pool[r] = (pool[r] ?? 0) + 1; }
  let power = BASE_RULES.basePower;
  for (const m of h.modules) if (m.state === 'built' && m.downUntil <= day && def(m).power > 0) power += def(m).power;
  const out: RunState[] = [];
  for (const m of h.modules) {
    if (m.state !== 'built') { out.push({ mod: m, running: false, why: m.state === 'building' ? 'under construction' : '' }); continue; }
    if (m.downUntil > day) { out.push({ mod: m, running: false, why: `damaged until day ${m.downUntil}` }); continue; }
    const d = def(m);
    if (d.power < 0 && power + d.power < 0) { out.push({ mod: m, running: false, why: 'not enough power' }); continue; }
    const missing = (Object.keys(d.crew) as BaseRole[]).find(r => (pool[r] ?? 0) < (d.crew[r] ?? 0));
    if (missing) { out.push({ mod: m, running: false, why: `needs ${d.crew[missing]} ${missing}` }); continue; }
    if (d.power < 0) power += d.power;
    for (const r of Object.keys(d.crew) as BaseRole[]) pool[r] = (pool[r] ?? 0) - (d.crew[r] ?? 0);
    out.push({ mod: m, running: true, why: '' });
  }
  return out;
}
const runningOf = (h: Holding, id: BaseModuleId, day: number = gameDay()): RunState[] => runStates(h, day).filter(r => r.mod.id === id && r.running);
export const defenceOf = (h: Holding, day: number = gameDay()): number => {
  let n = RAID.watch * staffOf(h).crew.length;
  for (const r of runStates(h, day)) if (r.running) n += def(r.mod).defence ?? 0;
  return n + patrolsAt(h.sys).length * RAID.patrolShip;
};
/** Ships on a patrol job in the holding's system (fleet role Patrol, B3). */
export const patrolsAt = (sys: number) => P.assets.ships.filter(s => s.job?.role === 'patrol' && s.job.sys === sys && !s.impounded);

/** Free storage units a holding's modules add on top of the kind's free capacity (read by assets.storageCapOf). */
export function storageBonus(siteId: string): number {
  const h = holdingOfSite(siteId); if (!h) return 0;
  return h.modules.reduce((n, m) => n + (m.state === 'built' ? def(m).storage ?? 0 : 0) * (1 + (m.level - 1) * BASE_RULES.levelOutput), 0) | 0;
}

// ------------------------------------------------------------------ claims

/** What a tonne of the body's best ore is worth before the market: base price x richness (0 for a barren body). */
export function oreValueOf(b: Body): number { const o = oreOf(b); return o ? COMMODITY[o.id].base * o.rich : 0; }
/** The kit (ISL-66) that waives the credit cost of this claim, if the player holds one: an outpost kit for ground, a station kit for an orbit. */
const kitOf = (mode: 'ground' | 'orbit'): string | null => { const id = mode === 'ground' ? 'outpost-kit' : 'station-kit'; return (P.jobs?.stock[id] ?? 0) > 0 ? id : null; };
const takeKit = (id: string): void => { if (--P.jobs.stock[id] <= 0) delete P.jobs.stock[id]; };
export const claimCost = (b: Body): number => Math.round((BASE_RULES.claimCost + BASE_RULES.claimRichness * oreValueOf(b)) / 100) * 100;
const landable = (b: Body): boolean => (b.kind === 'planet' || b.kind === 'moon') && b.sub !== 'gas' && b.sub !== 'icegiant';
/** The player's holdings of each kind on (or around) body `bodyId`. */
export const holdingsAtBody = (bodyId: string): Holding[] => P.bases.list.filter(h => h.body === bodyId);
/**
 * Why `b` cannot be claimed as `mode`, or ''. Ground: a landable body with unclaimed ground. Orbit: any planet, moon or asteroid
 * cluster, or (`placed`, ISL-147) whatever body a map point's orbit is around, the star included. At most BASE_LIMITS.stationsPerBody
 * stations and outpostsPerBody outposts per body, inside the galaxy-wide totals.
 */
export function claimBlock(b: Body, mode: 'ground' | 'orbit', placed = false): string {
  if (!P?.bases) return 'No holdings in this save.';
  const here = holdingsAtBody(b.id);
  if (mode === 'ground') {
    if (!landable(b)) return 'No ground to claim.';
    if (!b.sites.some(s => s.kind === 'wild' && !s.holding)) return 'No unclaimed ground on this body.';
    if (here.filter(h => h.kind === 'outpost').length >= BASE_LIMITS.outpostsPerBody) return `You already hold ${BASE_LIMITS.outpostsPerBody} outposts on ${b.name}.`;
    if (outpostCount() >= BASE_LIMITS.outposts) return `You already hold ${BASE_LIMITS.outposts} outposts.`;
  } else {
    if (!placed && b.kind !== 'planet' && b.kind !== 'moon' && b.kind !== 'field') return 'Nothing here to orbit-claim.';
    if (here.filter(h => h.kind === 'station').length >= BASE_LIMITS.stationsPerBody) return `You already hold ${BASE_LIMITS.stationsPerBody} stations around ${b.name}.`;
    if (stationCount() >= BASE_LIMITS.stations) return `You already hold ${BASE_LIMITS.stations} stations.`;
  }
  const owner = systemOwner(b.sysId);
  if (FACTION[owner]?.pirate) return 'Pirates hold this system.';
  const cost = claimCost(b); if (!kitOf(mode)) { const short = shortfallText(cost, P.credits); if (short) return short; }
  return '';
}
/**
 * A station placed at a point of the 3D system map (ISL-147): where it would go (placement.ts) and why it cannot, or ''. The point
 * is in arena coordinates of the real-layout detail `det` at galaxy time t; `gatesKm` are the Antecedent gates' distances from the star.
 */
export function placeBlock(det: RealDetail, x: number, z: number, t: number, gatesKm: readonly number[]): { check: PlaceCheck; why: string } {
  const check = checkPlacement(det, x, z, t, gatesKm, PLAYER_STATION_KM);
  if (!check.ok) return { check, why: check.why };
  return { check, why: claimBlock(check.host, 'orbit', true) };
}
export { HOLDING_NAME_MAX };
const nameKey = (n: string): string => n.trim().toLowerCase();
/** Plain-text holding name: control characters dropped, whitespace collapsed, trimmed. Returns the name or an error. Angle brackets are refused; the rest is plain text, escaped on render. */
export function checkHoldingName(raw: unknown, except?: Holding): { ok: true; name: string } | { ok: false; msg: string } {
  if (typeof raw === 'string' && /[<>]/.test(raw)) return { ok: false, msg: 'Names cannot contain < or >.' };
  const name = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!name) return { ok: false, msg: 'Give it a name.' };
  if (name.length > HOLDING_NAME_MAX) return { ok: false, msg: `Names run to ${HOLDING_NAME_MAX} characters at most.` };
  if (P.bases.list.some(h => h !== except && nameKey(h.name) === nameKey(name))) return { ok: false, msg: `You already hold a place called ${esc(name)}.` };
  return { ok: true, name };
}
/** A generated name for a new holding on `b` (the system-name generator, so a wide pool), never one the player already uses. */
export function suggestHoldingName(b: Body, kind: Holding['kind']): string {
  const suffix = kind === 'station' ? 'Station' : 'Outpost', stem = (n: string): string => nameKey(n).replace(/ (station|outpost)$/, ''), used = new Set(P.bases.list.map(h => stem(h.name)));
  const start = hashStr(b.id) + P.bases.nextId * 7919;
  for (let i = 0; ; i++) {
    const name = `${uniqueBaseName('holding', start + i)} ${suffix}`;
    if (!used.has(stem(name))) return name;
  }
}
/** Buys a claim. Ground claims start as an outpost, orbit claims as a station that still needs its core. `name` is the player's choice (a suggestion if omitted).
 *  `at` (ISL-147) is the orbit of a station placed at a map point (placeBlock found it); without it the orbit comes from the seed. */
export function claim(b: Body, mode: 'ground' | 'orbit', name?: string, at?: HoldingOrbit): Result {
  const why = claimBlock(b, mode, !!at); if (why) return fail(why);
  const kind: Holding['kind'] = mode === 'ground' ? 'outpost' : 'station';
  let title = suggestHoldingName(b, kind);
  if (name !== undefined) { const v = checkHoldingName(name); if (!v.ok) return fail(v.msg); title = v.name; }
  const kit = kitOf(mode), cost = kit ? 0 : claimCost(b); if (kit) takeKit(kit); else spend(cost);
  const id = `h${P.bases.nextId++}`;
  const h: Holding = { id, name: title, sys: b.sysId, body: b.id, mode, kind, since: gameDay(), modules: [], sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: 'Claim staked.',
    ...(at && mode === 'orbit' ? { at: { ...at } } : {}) };
  P.bases.list.push(h); syncDiff(); touchBases();
  logLine(`Claimed ${b.name}: ${h.name}`);
  pushNews({ day: gameDay(), kind: 'player', text: `${P.name} stakes a claim on ${b.name}: ${h.name}.`, sys: b.sysId });
  const where = mode === 'orbit' ? ' Its beacon is in orbit now: dock there to order the core.' : '';
  return ok((kit ? `${esc(h.name)} claimed with a ${JOB_ITEM[kit].name.toLowerCase()}.` : `${esc(h.name)} claimed for ${cost.toLocaleString()} cr.`) + where);
}
/** Renames a holding. The station body and every list read `h.name`, so they follow on the next overlay rebuild. */
export function renameHolding(h: Holding, raw: unknown): Result {
  const v = checkHoldingName(raw, h); if (!v.ok) return fail(v.msg);
  h.name = v.name; touchBases();
  return ok(`Renamed to ${esc(h.name)}.`);
}
const spend = (n: number): void => { addCredits(-n); P.bases.ledger.spent += n; };

/** Territory is part of the galaxy diff (design 3.5): the holdings' bodies and kinds, mirrored from the list. */
export function syncDiff(): void { P.diff.outposts = P.bases.list.map(h => ({ sys: h.sys, body: h.body, kind: h.kind })).slice(0, 100); }

// ------------------------------------------------------------------ modules: order, upgrade, convert

export const moduleLimit = (h: Holding): number => h.kind === 'station' ? BASE_LIMITS.stationModules : BASE_LIMITS.outpostModules;
export const hasModule = (h: Holding, id: BaseModuleId, builtOnly = false): boolean => h.modules.some(m => m.id === id && (!builtOnly || m.state === 'built'));
/** Why module `id` cannot be ordered at `h`, or ''. */
export function orderBlock(h: Holding, id: BaseModuleId): string {
  const d = BASE_MODULE[id]; if (!d) return 'Unknown module.';
  if (d.where !== 'both' && d.where !== h.kind) return h.kind === 'outpost' ? 'Station modules need a station: upgrade the outpost first.' : 'That is an outpost structure.';
  if (h.modules.length >= moduleLimit(h)) return `A ${h.kind} holds at most ${moduleLimit(h)} modules.`;
  if (isGateModule(id)) { // ISL-67: one gate per station, on a legal site
    if (gateModule(h)) return 'This station already has a gate.';
    const site = siteCheck(h); if (!site.ok) return site.why;
  }
  if (d.limit && h.modules.filter(m => m.id === id).length >= d.limit) return `${d.name}: only ${d.limit} per ${h.kind}.`;
  if (h.kind === 'station' && id !== 'core' && !hasModule(h, 'core')) return 'Build the station core first.';
  return shortfallText(d.cost, P.credits);
}
export function orderModule(h: Holding, id: BaseModuleId): Result {
  const why = orderBlock(h, id); if (why) return fail(why);
  const d = BASE_MODULE[id]; spend(d.cost);
  h.modules.push({ id, level: 1, state: 'building', need: { ...d.materials }, days: d.days, downUntil: 0 });
  touchBases();
  return ok(`${d.name} ordered. Haul ${Object.keys(d.materials).map(k => `${d.materials[k]} t ${COMMODITY[k].name}`).join(', ')} to ${esc(h.name)}.`);
}
export const upgradeCostOf = (m: BaseModuleState): number => Math.round(def(m).cost * BASE_RULES.upgradeCost * (m.level + 1));
export function upgradeBlock(h: Holding, idx: number): string {
  const m = h.modules[idx]; if (!m) return 'No such module.';
  if (m.state !== 'built') return 'Not built yet.';
  if (m.level >= def(m).maxLevel) return 'Fully upgraded.';
  return shortfallText(upgradeCostOf(m), P.credits);
}
export function upgradeModule(h: Holding, idx: number): Result {
  const why = upgradeBlock(h, idx); if (why) return fail(why);
  const m = h.modules[idx]; spend(upgradeCostOf(m)); m.level++; touchBases();
  return ok(`${def(m).name} is now level ${m.level}.`);
}
/** An outpost that has grown can become a station; the structures stay, and the core is the first station module to order. */
export function convertBlock(h: Holding): string {
  if (h.kind !== 'outpost') return 'Already a station.';
  if (stationCount() >= BASE_LIMITS.stations) return `You already hold ${BASE_LIMITS.stations} stations.`;
  if (h.modules.filter(m => m.state === 'built').length < BASE_RULES.upgradeNeeds) return `Build ${BASE_RULES.upgradeNeeds} structures first.`;
  return kitOf('orbit') ? '' : shortfallText(BASE_RULES.upgradeCost2, P.credits);
}
export function convertToStation(h: Holding): Result {
  const why = convertBlock(h); if (why) return fail(why);
  if (kitOf('orbit')) takeKit('station-kit'); else spend(BASE_RULES.upgradeCost2);
  h.kind = 'station'; h.name = h.name.replace(/Outpost$/, 'Station'); syncDiff(); touchBases();
  return ok(`${esc(h.name)} is now a station. Order its core to bring the station modules online.`);
}
/** The commodities a holding still needs delivered for construction, summed over modules. */
export function materialsNeeded(h: Holding): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of h.modules) if (m.state === 'building') for (const k in m.need) out[k] = (out[k] || 0) + m.need[k];
  return out;
}
/** Goods the holding keeps for itself when it sells: what construction still needs and what its recipes will draw tomorrow. */
function reserve(h: Holding, cid: string): number {
  let n = materialsNeeded(h)[cid] ?? 0;
  for (const m of h.modules) { const mk = def(m).makes; if (m.state === 'built' && mk && 'in' in mk && mk.in[cid]) n += mk.in[cid] * m.level; }
  return n;
}

// ------------------------------------------------------------------ the day tick

const levelMul = (m: BaseModuleState): number => 1 + BASE_RULES.levelOutput * (m.level - 1);
/** The ore a rig yields on a body: the richest by value (helium on a giant), and the richness of that vein. */
export function oreOf(b: Body): { id: string; rich: number } | null {
  let best: { id: string; rich: number } | null = null;
  for (const [id, rich] of Object.entries(b.res)) if (COMMODITY[id] && (COMMODITY[id].ore || id === 'helium') && rich >= 0.05 && (!best || rich * COMMODITY[id].base > best.rich * COMMODITY[best.id].base)) best = { id, rich };
  return best;
}
export const upkeepOf = (h: Holding): number => Math.round(h.modules.reduce((n, m) => n + (m.state === 'built' ? def(m).cost * BASE_RULES.upkeep * m.level : 0), 0));
const stockValue = (h: Holding): number => { const st = P.assets.storage[holdingSiteId(h)]; return st ? Object.keys(st.cargo).reduce((n, k) => n + COMMODITY[k].base * st.cargo[k], 0) : 0; };

/** One day for one holding. `day` is the day being processed. */
function holdingDay(h: Holding, day: number): void {
  const site = holdingSiteId(h), store = storeAt(site);
  const notes: string[] = [];
  // --- construction: draw materials from the store, then work the days
  for (const m of h.modules) {
    if (m.state !== 'building') continue;
    for (const k of Object.keys(m.need)) {
      const take = Math.min(m.need[k], store.cargo[k] || 0); if (take <= 0) continue;
      store.cargo[k] -= take; if (store.cargo[k] <= 0) delete store.cargo[k];
      m.need[k] -= take; if (m.need[k] <= 0) delete m.need[k];
    }
    if (Object.keys(m.need).length) continue;
    m.days--;
    if (m.days <= 0) {
      m.state = 'built'; m.days = 0; notes.push(`${def(m).name} finished`);
      pushNews({ day, kind: 'player', text: `${P.name}'s ${def(m).name} at ${h.name} is complete.`, sys: h.sys });
    }
  }
  // --- repairs: a damaged module is back after its downtime
  for (const m of h.modules) if (m.downUntil && m.downUntil <= day) { m.downUntil = 0; notes.push(`${def(m).name} repaired`); }
  // --- upkeep (a credit sink): unpaid, the holding idles for the day
  const upkeep = upkeepOf(h); let paid = true; delete h.idle;
  if (upkeep > 0) { if (P.credits >= upkeep) spend(upkeep); else { paid = false; h.idle = true; notes.push('upkeep unpaid: idle'); } }
  const body = findBody(h.body);
  if (paid && body) {
    const siege = day < h.besiegedUntil ? BASE_RULES.siegeProduction : 1;
    const cap = storageCapOf(site);
    for (const r of runStates(h, day)) {
      if (!r.running) continue;
      const mk = def(r.mod).makes; if (!mk) continue;
      if (storageUsed(site) >= cap) { notes.push('store full: production stalled'); break; }
      if ('ore' in mk) {
        const ore = oreOf(body); if (!ore) continue;
        const n = Math.max(1, Math.round(mk.ore * levelMul(r.mod) * (0.4 + ore.rich) * siege));
        store.cargo[ore.id] = (store.cargo[ore.id] || 0) + n; notes.push(`+${n} t ${COMMODITY[ore.id].name}`);
      } else {
        let runs = Math.max(1, Math.round(r.mod.level * siege));
        for (const k in mk.in) runs = Math.min(runs, Math.floor((store.cargo[k] || 0) / mk.in[k]));
        if (runs <= 0) continue;
        for (const k in mk.in) { store.cargo[k] -= mk.in[k] * runs; if (store.cargo[k] <= 0) delete store.cargo[k]; }
        for (const k in mk.out) { store.cargo[k] = (store.cargo[k] || 0) + mk.out[k] * runs; notes.push(`+${mk.out[k] * runs} t ${COMMODITY[k].name}`); }
      }
    }
    // --- docking fees from a running dock
    if (runningOf(h, 'dock', day).length) { P.bases.ledger.earned += BASE_RULES.dockFee; addCredits(BASE_RULES.dockFee); }
    // --- the market node: traffic buys the surplus
    const market = runningOf(h, 'market', day);
    if (market.length && h.sell) {
      const found = findSiteOf(h); let room = BASE_RULES.tradePerDay, earned = 0;
      if (found) for (const k of Object.keys(store.cargo).sort()) {
        if (room <= 0) break;
        const n = Math.min(room, Math.floor((store.cargo[k] || 0) - reserve(h, k))); if (n <= 0) continue;
        const gain = Math.round(undisturbedPrice(found, k, day) * BASE_RULES.tradePrice * n); // traffic is the market's own: it does not push the depth
        store.cargo[k] -= n; if (store.cargo[k] <= 0) delete store.cargo[k];
        earned += gain; room -= n;
      }
      if (earned) { addCredits(earned); P.bases.ledger.earned += earned; notes.push(`sold goods for ${earned.toLocaleString()} cr`); }
    }
  }
  raidCheck(h, day, notes);
  if (notes.length) h.last = `Day ${day}: ${notes.join(', ')}.`;
}
const findSiteOf = (h: Holding): Site | null => findSite(holdingSiteId(h))?.site ?? null;

// ------------------------------------------------------------------ raids

/** The daily chance a raid is mounted against `h` (before the roll). */
export function raidChance(h: Holding, day: number = gameDay()): number {
  const sys = galaxy()[h.sys];
  let c = RAID.base + sys.danger * RAID.dangerMul + stockValue(h) * RAID.richMul;
  if (FACTION[systemOwner(h.sys)]?.pirate) c *= RAID.pirateMul;
  for (const r of runStates(h, day)) if (r.running && def(r.mod).warning) c *= def(r.mod).warning!;
  if (unlicensed(h)) c *= GATE.unlicensedRaid; // an unlicensed gate in faction space is hostile (D4)
  return clamp(c, 0, 0.5);
}
function raidCheck(h: Holding, day: number, notes: string[]): void {
  const r = new RNG(`${GALAXY_SEED}|raid|${h.id}|${day}`);
  if (!r.chance(raidChance(h, day))) return;
  const sys = galaxy()[h.sys], site = holdingSiteId(h);
  const strength = (RAID.floor + sys.danger * RAID.dangerStr + stockValue(h) * RAID.valueStr) * r.range(0.7, 1.3);
  const defence = defenceOf(h, day);
  if (defence >= strength) {
    h.raidsHeld++; notes.push('raid repelled');
    for (const s of patrolsAt(h.sys)) { const hp = computeStats(SHIP[s.ship], s.mods).hullMax; s.hull = Math.max(1, s.hull - Math.round(hp * r.range(0, RAID.patrolDamage))); }
    pushNews({ day, kind: 'player', text: `Raiders hit ${h.name} in ${sys.name} and were driven off.`, sys: h.sys });
    return;
  }
  const loot = clamp((strength - defence) / strength, RAID.lootMin, RAID.lootMax), store = storeAt(site); let lost = 0;
  for (const k of Object.keys(store.cargo).sort()) { const n = Math.floor(store.cargo[k] * loot); if (n <= 0) continue; store.cargo[k] -= n; lost += n; if (store.cargo[k] <= 0) delete store.cargo[k]; }
  const built = h.modules.filter(m => m.state === 'built' && !m.downUntil);
  let hit = '';
  if (built.length) {
    const m = built[r.int(0, built.length - 1)]; m.downUntil = day + BASE_RULES.repairDays; hit = def(m).name;
    const fee = Math.min(P.credits, Math.round(def(m).cost * BASE_RULES.repairCost)); if (fee > 0) spend(fee);
  }
  h.raidsLost++; h.besiegedUntil = day + BASE_RULES.siegeDays;
  notes.push(`raid: ${lost} t carried off${hit ? `, ${hit} knocked out` : ''}`);
  pushNews({ day, kind: 'player', text: `Raiders overran the defences of ${h.name} in ${sys.name}: ${lost} t of goods lost${hit ? ` and the ${hit.toLowerCase()} damaged` : ''}.`, sys: h.sys });
  logLine(`${h.name} was raided`);
}

/** World tick: every holding, one day. */
export function basesDay(day: number): void {
  if (!P?.bases) return;
  P.bases.day = day;
  for (const h of P.bases.list.slice()) holdingDay(h, day);
  if (P.bases.list.length) touchBases();
  // Stations with a staffed turret hold the line for the owner of a contested system (faction war, 8.4), weekly.
  if (day % 7 === 0) for (const h of P.bases.list) {
    if (h.kind !== 'station') continue;
    const turrets = runningOf(h, 'turret', day).length; const owner = systemOwner(h.sys);
    if (turrets > 0 && FACTION[owner] && !FACTION[owner].pirate && claimants(h.sys)?.includes(owner)) applyWarEffort(h.sys, owner, Math.min(3, turrets) * 0.5);
  }
}

// ------------------------------------------------------------------ economy hooks

/**
 * Prices near a producer fall: a station with a running market and goods in store undercuts the system's own markets
 * for what it holds (market.worldPriceFactor multiplies this in).
 */
export function holdingPriceFactor(site: Site, cid: string): number {
  if (!P?.bases || !P.bases.list.length) return 1;
  let f = 1;
  for (const h of P.bases.list) {
    if (h.sys !== site.sysId || h.kind !== 'station') continue;
    const sid = holdingSiteId(h), have = P.assets.storage[sid]?.cargo[cid] || 0;
    if (have <= 0 || !runningOf(h, 'market').length) continue;
    f *= 1 - BASE_RULES.priceCut * Math.min(1, have / BASE_RULES.priceFull);
  }
  return f;
}

/** Value of everything a holding is: built module cost at resale, for the assets overview. */
export function holdingValue(h: Holding): number {
  return Math.round(h.modules.reduce((n, m) => n + (m.state === 'built' ? def(m).cost * 0.5 * m.level : 0), 0));
}
export const holdingLimitsText = (): string => `${stationCount()}/${BASE_LIMITS.stations} stations, ${outpostCount()}/${BASE_LIMITS.outposts} outposts`;
