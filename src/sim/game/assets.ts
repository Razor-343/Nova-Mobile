// Owned assets (ISL-55, Addendum B1 + B3): station storage, parked ships, crews, captains and fleet roles.
// Every rule is deterministic: candidates come from a seeded RNG keyed by site and epoch, state changes only on explicit
// actions and on day ticks (worldTick.ts calls storageDay, crewDay and jobsDay). Nothing here is ever physically
// simulated while the player is elsewhere: off-screen jobs are resolved in summary, once per cycle.
import { COMMODITY, FACTION, MODULE, SHIP, autoFit } from '../../content/tables';
import { CREW_ROLE_DEFS, CREW_TRAITS, CREW_WAGE_PER_SKILL, FLEET_LIMITS, FLEET_ROLE_DEFS } from '../../content/data/crew';
import { ECON_FACTOR, PROPERTY, PropertyKind, SITE_KIND_FACTOR, STORAGE_RULES } from '../../content/data/volumes';
import { cargoKey, cargoM3, commodityM3, moduleKey, moduleM3, modulesM3, shipKey, shipM3 } from './volume';
import { GALAXY_SEED } from '../../content/expand';
import { RNG, clamp, hashStr } from '../../core/util';
import { bus } from '../../core/events';
import { coverageOf } from './patrol';
import { galaxySize, isFarRoute, isScaled, sampleRoute } from './galaxyScale';
import { Site, allSites, findSite, galaxy, route, routeJumps, systemDetail } from './galaxy';
import { P, addCargo, addCredits, cargoUsed, computeStats, installBlock, logLine, paxUsed, removeCargo, localPriceMul, unfitBlock } from './state';
import { tradeQuote } from './economy';
import { constructionBlock, holdingOfSite, materialsNeeded, storageBonus } from './bases';
import { recordTrade } from './market';
import { pushNews } from './news';
import { Wingman } from './living';
import { NAMES, SURNAMES, PORTRAITS, maxFleetNow } from './fleet';
import { applyWarEffort, claimants, systemOwner } from './war';
import { hullAccess, moduleAccess, rankOf } from '../progression';
import { awayCharges, clockState, dayAt, gameDay, isAwayDay } from '../clock';
import {
  CrewMember, CrewRole, FLAGSHIP, FleetRole, JobRole, JOB_ROLES, OwnedShip, Placement, PropertyLot, StationStore, crewFx, emptyStore,
} from './holdings';

export type Result = { ok: boolean; msg: string };
const fail = (msg: string): Result => ({ ok: false, msg });
const ok = (msg: string): Result => ({ ok: true, msg });

const newId = (prefix: string): string => `${prefix}${P.assets.nextId++}`;

// ------------------------------------------------------------------ lookups

export const ownedShip = (id: string): OwnedShip | undefined => P.assets.ships.find(s => s.id === id);
export const crewById = (id: string): CrewMember | undefined => P.assets.crew.find(c => c.id === id);
export const crewOn = (who: string): CrewMember[] => P.assets.crew.filter(c => c.ship === who);
/** Where a site is, as text: "Station, System". */
export function siteLabel(siteId: string): string {
  const f = findSite(siteId); if (!f) return siteId;
  return `${f.site.name}, ${galaxy()[f.site.sysId].name}`;
}
export const sysOfSite = (siteId: string): number => Number(siteId.split(':')[0]);

/** Resale value of an owned ship and its fittings, the same 70% / 60% the flown ship's trade-in uses. */
export const ownedShipValue = (s: Pick<OwnedShip, 'ship' | 'mods'>): number =>
  Math.round(SHIP[s.ship].cost * 0.7 + s.mods.reduce((n, m) => n + MODULE[m].cost * STORAGE_RULES.moduleSellFraction, 0));

// ------------------------------------------------------------------ storage (B1)

/** The player's store at a site, created empty on first use. */
export function storeAt(siteId: string): StationStore { return (P.assets.storage[siteId] ??= emptyStore()); }
const peekStore = (siteId: string): StationStore | undefined => P.assets.storage[siteId];

/** Ships parked at a site and not out on a job: they take hangar space. */
export const parkedAt = (siteId: string): OwnedShip[] => P.assets.ships.filter(s => s.site === siteId && !s.job && !s.impounded);

/** Cubic metres in use at a site: stored modules and cargo at their real volumes, plus the hangar floor of each parked hull. */
export function storageUsed(siteId: string): number {
  const st = peekStore(siteId); let n = 0;
  if (st) n += modulesM3(st.mods) + cargoM3(st.cargo);
  for (const s of parkedAt(siteId)) n += shipM3(s.ship);
  return Math.round(n * 100) / 100;
}
/** Cubic metres of capacity at a site: the free personal storage at every station, the lots the player bought, and any holding modules. */
export function storageCapOf(siteId: string): number {
  if (constructionBlock(siteId)) return 0; // ISL-193: nothing is stored at a station until its core hub is built
  return STORAGE_RULES.freeM3 + (peekStore(siteId)?.lots.reduce((n, l) => n + l.m3, 0) ?? 0) + storageBonus(siteId);
}
export const storageFree = (siteId: string): number => Math.max(0, storageCapOf(siteId) - storageUsed(siteId));
const noRoom = (siteId: string, need: number): Result => fail(`Storage here is full (${storageUsed(siteId).toLocaleString()}/${storageCapOf(siteId).toLocaleString()} m³; this needs ${Math.ceil(need).toLocaleString()} m³). ${holdingOfSite(siteId)?.kind === 'station' ? 'Build storage modules.' : 'Buy a hangar lot or warehouse in the Storage tab.'}`);

// ------------------------------------------------------------------ property (E7): lots bought once, sold back for a fraction

/** Price of a new lot of `kind` at a site: its volume at the base price per m3, scaled by the kind of site and the station's economy. */
export function lotPrice(site: Pick<Site, 'kind' | 'econ'>, kind: PropertyKind): number {
  const d = PROPERTY[kind];
  return Math.max(1, Math.round(d.m3 * d.perM3 * (SITE_KIND_FACTOR[site.kind] ?? 1) * (ECON_FACTOR[site.econ] ?? 1)));
}
/** Property is never sold at a station the player owns: its storage comes from its modules (ISL-193). */
export const OWN_STATION_LOTS = 'Property is not sold at your own station: its storage comes from the core and storage modules.';
export const ownsStationAt = (siteId: string): boolean => holdingOfSite(siteId)?.kind === 'station';
export const lotsOf = (siteId: string): PropertyLot[] => peekStore(siteId)?.lots ?? [];
/** Why a lot of this kind cannot be bought here, or ''. */
export function lotBlock(site: Site, kind: PropertyKind): string {
  const d = PROPERTY[kind]; if (!d) return 'Unknown property.';
  if (ownsStationAt(site.id)) return OWN_STATION_LOTS;
  if (lotsOf(site.id).filter(l => l.kind === kind).length >= d.maxPerSite) return `You already own ${d.maxPerSite} ${d.name.toLowerCase()}s here.`;
  if (P.credits < lotPrice(site, kind)) return 'Not enough credits.';
  return '';
}
/** Buys a hangar lot, warehouse or berth at this station: a one-time price, no rent. */
export function buyLot(site: Site, kind: PropertyKind): Result {
  const why = lotBlock(site, kind); if (why) return fail(why);
  const d = PROPERTY[kind], price = lotPrice(site, kind);
  addCredits(-price); storeAt(site.id).lots.push({ id: newId('l'), kind, m3: d.m3, paid: price });
  logLine(`Bought a ${d.name.toLowerCase()} at ${site.name}`);
  return ok(`${d.name} bought at ${site.name}: +${d.m3.toLocaleString()} m³ for ${price.toLocaleString()} cr.`);
}
/** What a lot sells back for: STORAGE_RULES.sellFraction of the price paid. */
export const lotSellValue = (l: PropertyLot): number => Math.round(l.paid * STORAGE_RULES.sellFraction);
/** Sells a lot back, unless what is stored would no longer fit. */
export function sellLot(site: Site, lotId: string): Result {
  const st = peekStore(site.id); const l = st?.lots.find(x => x.id === lotId); if (!st || !l) return fail('You do not own that.');
  if (storageUsed(site.id) > storageCapOf(site.id) - l.m3) return fail(`Empty ${(storageUsed(site.id) - (storageCapOf(site.id) - l.m3)).toLocaleString()} m³ first: what you store here would no longer fit.`);
  const gain = lotSellValue(l); addCredits(gain); st.lots = st.lots.filter(x => x !== l);
  for (const k in st.place) if (st.place[k].lot === l.id) st.place[k] = { ...st.place[k], lot: null };
  return ok(`${PROPERTY[l.kind].name} sold for ${gain.toLocaleString()} cr.`);
}

// ------------------------------------------------------------------ placement (E-D1 windows, E8 walkable warehouses)

/** Item keys of everything the store holds, for validating placements. */
export function storedKeys(siteId: string): Set<string> {
  const st = peekStore(siteId), keys = new Set<string>();
  if (st) { for (const m of st.mods) keys.add(moduleKey(m)); for (const c in st.cargo) if (st.cargo[c] > 0) keys.add(cargoKey(c)); }
  for (const s of parkedAt(siteId)) keys.add(shipKey(s.id));
  return keys;
}
/** Places a stored stack inside a lot (or the free storage when `lot` is null). Purely cosmetic: it never changes capacity. */
export function setPlacement(siteId: string, key: string, p: Placement): Result {
  if (!storedKeys(siteId).has(key)) return fail('That is not stored here.');
  if (p.lot !== null && !lotsOf(siteId).some(l => l.id === p.lot)) return fail('You do not own that lot.');
  if (![p.x, p.y, p.z, p.rot].every(Number.isFinite)) return fail('Bad position.');
  storeAt(siteId).place[key] = { lot: p.lot, x: p.x, y: p.y, z: p.z, rot: p.rot };
  return ok('Placed.');
}
export const placementOf = (siteId: string, key: string): Placement | undefined => (storedKeys(siteId).has(key) ? peekStore(siteId)?.place[key] : undefined);

/** Unfitting sends the module to storage at this site. Selling it is a separate, explicit action (sellStoredModule). */
export function unfitToStorage(site: Site, idx: number): Result {
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const why = unfitBlock(idx); if (why) return fail(why);
  const mods = P.mods.slice(); const [id] = mods.splice(idx, 1); if (!id) return fail('No such module.');
  if (storageFree(site.id) < moduleM3(id)) return noRoom(site.id, moduleM3(id));
  const st = computeStats(SHIP[P.ship], mods);
  P.mods = mods; P.fuel = Math.min(P.fuel, st.fuelMax); storeAt(site.id).mods.push(id);
  return ok(`${MODULE[id].name} is in storage at ${site.name}.`);
}
/** Installs a stored module. */
export function fitFromStorage(site: Site, idx: number): Result {
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const st = peekStore(site.id); const id = st?.mods[idx]; if (!st || !id) return fail('Nothing stored there.');
  const why = installBlock(SHIP[P.ship], P.mods, MODULE[id]); if (why) return fail(why);
  st.mods.splice(idx, 1); P.mods.push(id);
  return ok(`${MODULE[id].name} is fitted.`);
}
/** Sells a stored module at 60% of its list price. */
export function sellStoredModule(site: Site, idx: number): Result {
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const st = peekStore(site.id); const id = st?.mods[idx]; if (!st || !id) return fail('Nothing stored there.');
  st.mods.splice(idx, 1); const gain = Math.round(MODULE[id].cost * STORAGE_RULES.moduleSellFraction); addCredits(gain);
  return ok(`Sold ${MODULE[id].name} for ${gain.toLocaleString()} cr.`);
}
/** Buys a module straight into storage (outfitter: "buy to storage"). */
export function buyModuleToStorage(site: Site, id: string, cost: number): Result {
  const m = MODULE[id]; if (!m) return fail('Unknown module.');
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const locked = moduleAccess(P, m); if (locked) return fail(locked);
  if (P.credits < cost) return fail('Not enough credits.');
  if (storageFree(site.id) < moduleM3(id)) return noRoom(site.id, moduleM3(id));
  addCredits(-cost); storeAt(site.id).mods.push(id);
  return ok(`${m.name} is in storage at ${site.name}.`);
}
/** Moves cargo from the hold into storage. */
export function stashCargo(site: Site, id: string, qty: number): Result {
  let n = Math.min(Math.floor(qty), P.cargo[id] || 0); if (n <= 0) return fail('Nothing to store.');
  const cb = constructionBlock(site.id);
  if (cb) { // ISL-193: only construction materials can be delivered, and only as many as the build still needs
    const h = holdingOfSite(site.id), need = h ? (materialsNeeded(h)[id] || 0) - (peekStore(site.id)?.cargo[id] || 0) : 0;
    n = Math.min(n, need); if (n <= 0) return fail(cb);
    removeCargo(id, n); const st = storeAt(site.id); st.cargo[id] = (st.cargo[id] || 0) + n;
    return ok(`${n} t ${COMMODITY[id].name} delivered.`);
  }
  n = Math.min(n, Math.floor(storageFree(site.id) / commodityM3(id) + 1e-9)); if (n <= 0) return noRoom(site.id, commodityM3(id));
  removeCargo(id, n); const st = storeAt(site.id); st.cargo[id] = (st.cargo[id] || 0) + n;
  return ok(`${n} t ${COMMODITY[id].name} stored.`);
}
/** Moves cargo from storage into the hold, as much as fits. */
export function fetchCargo(site: Site, id: string, qty: number): Result {
  const st = peekStore(site.id); const have = st?.cargo[id] || 0; if (!st || have <= 0) return fail('Nothing stored there.');
  const n = addCargo(id, Math.min(Math.floor(qty), have)); if (n <= 0) return fail('Your hold is full.');
  st.cargo[id] = have - n; if (st.cargo[id] <= 0) delete st.cargo[id];
  return ok(`${n} t ${COMMODITY[id].name} loaded.`);
}
/** Buys commodities at this market straight into storage, at the market's own prices. */
export function buyCommodityToStorage(site: Site, id: string, qty: number): Result {
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const room = Math.floor(storageFree(site.id) / commodityM3(id) + 1e-9);
  const q = tradeQuote(site, id, Math.max(0, Math.min(Math.floor(qty), room)), 'buy', P.credits);
  if (q.n <= 0) return room <= 0 ? noRoom(site.id, commodityM3(id)) : fail('You cannot afford that.');
  addCredits(-q.total); recordTrade(site, id, q.n, 'buy');
  const st = storeAt(site.id); st.cargo[id] = (st.cargo[id] || 0) + q.n;
  return ok(`${q.n} t ${COMMODITY[id].name} bought into storage.`);
}

/**
 * Storage has no time-based fee (Addendum E7): the day tick no longer charges anything. Kept as the single hook for per-day storage rules,
 * and as the place that frees any ship left flagged impounded by an older build.
 */
export function storageDay(_day: number): void {
  for (const s of P.assets.ships) if (s.impounded) s.impounded = false;
}

// ------------------------------------------------------------------ owned ships (B1)

export const ownedCap = (): number => FLEET_LIMITS.ownedMax;

/** Buys a hull with its standard fit and parks it at this site, keeping the ship you fly. No trade-in. */
export function buyShipParked(site: Site, id: string, quote: { mods: string[]; price: number }): Result {
  const d = SHIP[id]; if (!d) return fail('Unknown ship.');
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const locked = hullAccess(P, d); if (locked) return fail(`${locked}.`);
  if (storageFree(site.id) < shipM3(id)) return noRoom(site.id, shipM3(id));
  if (P.assets.ships.length >= ownedCap()) return fail(`You already own ${ownedCap()} ships.`);
  if (P.credits < quote.price) return fail('Not enough credits.');
  const st = computeStats(d, quote.mods);
  addCredits(-quote.price);
  P.assets.ships.push({ id: newId('s'), ship: id, mods: quote.mods.slice(), hull: st.hullMax, fuel: st.fuelMax, cargo: {}, sys: site.sysId, site: site.id, insured: false, captain: null, role: null, job: null, impounded: false });
  logLine(`Bought a ${d.name} and parked it at ${site.name}`);
  return ok(`The ${d.name} is parked at ${site.name}. Switch to it from the Storage tab.`);
}
/** Price and standard fit of a hull bought to park: the full list price, with no trade-in credit. */
export function parkedShipQuote(d: { id: string; cost: number }, tech: number): { mods: string[]; price: number } {
  const def = SHIP[d.id]; const mods = autoFit(def, tech, hashStr(def.id));
  return { mods, price: Math.round((def.cost + mods.reduce((n, m) => n + MODULE[m].cost, 0)) * localPriceMul()) };
}

/** Why the player cannot step into `s` here and now, or ''. */
export function switchBlock(site: Site, s: OwnedShip): string {
  if (s.site !== site.id) return 'That ship is parked elsewhere.';
  if (s.impounded) return 'That ship is impounded.';
  if (s.job) return 'That ship is out on a job. Recall it first.';
  const st = computeStats(SHIP[s.ship], s.mods);
  const need = Object.keys(s.cargo).reduce((n, k) => n + s.cargo[k], 0) + P.missions.reduce((n, m) => n + (m.cargo && !m.done && m.type !== 'mining' ? m.cargo.qty : 0), 0);
  if (st.cargo < need) return 'Your contract cargo would not fit in that ship.';
  if (st.cabins < paxUsed()) return 'That ship has too few cabins for your passengers.';
  return '';
}
/** Steps into a parked ship. The ship you were flying is parked in its place, with its fitting, cargo and damage. Its crew stay aboard it. */
export function switchShip(site: Site, shipId: string): Result {
  const s = ownedShip(shipId); if (!s) return fail('No such ship.');
  const why = switchBlock(site, s); if (why) return fail(why);
  const swapNeed = shipM3(P.ship) - shipM3(s.ship); if (swapNeed > storageFree(site.id)) return noRoom(site.id, swapNeed); // the ship you leave takes the berth the other frees
  const old: OwnedShip = { id: newId('s'), ship: P.ship, mods: P.mods, hull: P.hull, fuel: P.fuel, cargo: P.cargo, sys: site.sysId, site: site.id, insured: P.insured, captain: null, role: null, job: null, impounded: false };
  for (const c of P.assets.crew) { if (c.ship === FLAGSHIP) c.ship = old.id; else if (c.ship === s.id) c.ship = FLAGSHIP; }
  P.ship = s.ship; P.mods = s.mods; P.hull = s.hull; P.fuel = s.fuel; P.cargo = { ...s.cargo }; P.insured = s.insured;
  P.paid = Object.fromEntries(Object.keys(P.cargo).map(k => [k, COMMODITY[k].base]));
  const cap = s.captain && crewById(s.captain); if (cap) cap.ship = FLAGSHIP;
  P.assets.ships.splice(P.assets.ships.indexOf(s), 1, old);
  // Jobs belong to the physical hull (ISL-66): the stepped-into ship's queue becomes the flagship's, and the old flagship's follows it to its new parking id.
  for (const e of P.jobs?.list ?? []) { if (e.host === 'ship:flag') e.host = `ship:${old.id}`; else if (e.host === `ship:${s.id}`) e.host = 'ship:flag'; }
  bus.emit('cargoChanged', {});
  logLine(`Switched to the ${SHIP[P.ship].name}`);
  return ok(`You step aboard the ${SHIP[P.ship].name}.`);
}
/** The job engine registers its settle here (it imports this module, so the dependency cannot point the other way). */
export const beforeSale = { settle: (): void => {} };
/** Sells a parked ship at its resale value. Its cargo goes to storage; its crew step ashore. */
export function sellOwnedShip(site: Site, shipId: string): Result {
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const s = ownedShip(shipId); if (!s) return fail('No such ship.');
  if (s.site !== site.id) return fail('That ship is parked elsewhere.');
  if (s.job) return fail('Recall the ship from its job first.');
  if (s.impounded) return fail('That ship is impounded.');
  // Finished industry output lives in the ship's workshop: it must be collected before the hull goes (ISL-66). Unfinished jobs are refunded when the host vanishes.
  beforeSale.settle();
  if (P.jobs?.list.some(e => e.host === `ship:${s.id}` && e.state === 'done')) return fail('Collect its finished jobs before selling it.');
  const store = storeAt(site.id); for (const k in s.cargo) store.cargo[k] = (store.cargo[k] || 0) + s.cargo[k];
  for (const c of crewOn(s.id)) { c.ship = null; c.at = site.id; }
  P.assets.ships.splice(P.assets.ships.indexOf(s), 1);
  const gain = ownedShipValue(s); addCredits(gain);
  return ok(`Sold the ${SHIP[s.ship].name} for ${gain.toLocaleString()} cr.`);
}
/** Cost to repair a parked ship's hull (3 cr per point, like a wingman). */
export const shipRepairCost = (s: OwnedShip): number => Math.ceil(Math.max(0, computeStats(SHIP[s.ship], s.mods).hullMax - s.hull) * 3);
export function repairOwnedShip(site: Site, shipId: string): Result {
  const cb = constructionBlock(site.id); if (cb) return fail(cb);
  const s = ownedShip(shipId); if (!s || s.site !== site.id) return fail('No such ship here.');
  const c = shipRepairCost(s); if (c <= 0) return fail('That ship is undamaged.');
  if (P.credits < c) return fail('Cannot afford the repairs.');
  addCredits(-c); s.hull = computeStats(SHIP[s.ship], s.mods).hullMax;
  return ok(`Repaired for ${c.toLocaleString()} cr.`);
}

// ------------------------------------------------------------------ crew (B3)

export const crewRoleName = (r: CrewRole): string => CREW_ROLE_DEFS.find(d => d.id === r)!.name;
/** Berths on a ship for crew: its hull size plus the cabin modules fitted. */
export const crewCap = (shipId: string, mods: string[]): number => SHIP[shipId].size + Math.floor(computeStats(SHIP[shipId], mods).cabins);
/** Daily wage for a role, skill and trait set. */
export function crewWage(role: CrewRole, skill: number, traits: string[]): number {
  let mul = 1; for (const t of traits) mul *= CREW_TRAITS.find(x => x.id === t)?.wageMul ?? 1;
  return Math.round(((CREW_ROLE_DEFS.find(d => d.id === role)?.wage ?? 10) + CREW_WAGE_PER_SKILL * skill) * mul);
}
export interface CrewCandidate { id: string; name: string; portrait: number; role: CrewRole; skill: number; traits: string[]; wage: number; fee: number }
/** Cantina crew for the 3-day epoch: the same site and epoch always offer the same people. */
export function crewCandidates(site: { id: string; tech: number }, day: number = gameDay(), count = 4): CrewCandidate[] {
  const epoch = Math.floor(day / 3), r = new RNG(`${site.id}|crew|${epoch}`);
  const out: CrewCandidate[] = [];
  for (let i = 0; i < count; i++) {
    const role = r.pick([...CREW_ROLE_DEFS]).id;
    const skill = clamp(Math.round(r.range(1, 5) + site.tech * 0.6), 1, 10);
    const traits = [r.pick([...CREW_TRAITS]).id];
    const wage = crewWage(role, skill, traits);
    out.push({ id: `c${epoch}-${hashStr(site.id).toString(36)}-${i}`, name: `${r.pick(NAMES)} ${r.pick(SURNAMES)}`, portrait: r.int(0, PORTRAITS - 1), role, skill, traits, wage, fee: wage * 8 });
  }
  return out.filter(c => !crewById(c.id));
}
export function hireCrewBlock(c: CrewCandidate): string {
  if (crewById(c.id)) return 'Already on your crew';
  if (P.assets.crew.length >= FLEET_LIMITS.crewMax) return 'Too many people on the payroll';
  return P.credits < c.fee ? 'Cannot afford the signing fee' : '';
}
/** Hires a candidate. They wait ashore at the site until sent aboard a ship. */
export function hireCrew(site: Site, c: CrewCandidate): Result {
  const why = constructionBlock(site.id) || hireCrewBlock(c); if (why) return fail(why);
  addCredits(-c.fee);
  P.assets.crew.push({ id: c.id, name: c.name, portrait: c.portrait, role: c.role, skill: c.skill, xp: 0, wage: c.wage, morale: 70, traits: c.traits.slice(), ship: null, at: site.id, hiredDay: gameDay(), unpaid: 0 });
  logLine(`Hired ${c.name} (${crewRoleName(c.role)})`);
  return ok(`${c.name} signs on as ${crewRoleName(c.role).toLowerCase()}. Wage ${c.wage} cr/day.`);
}
export function dismissCrew(id: string): Result {
  const c = crewById(id); if (!c) return fail('No such crew member.');
  clearCaptainOf(c.id); P.assets.crew.splice(P.assets.crew.indexOf(c), 1);
  logLine(`Dismissed ${c.name}`);
  return ok(`${c.name} leaves.`);
}
/** Where `who` ('flag' or a ship id) is docked: the flown ship is at the current site, a parked one at its own. */
const shipSite = (who: string, site: Site): string | null => who === FLAGSHIP ? site.id : (ownedShip(who)?.site ?? null);
/** Sends a crew member aboard a ship (the flown ship or a parked one here). Both must be at this site. */
export function boardCrew(site: Site, crewId: string, who: string): Result {
  const c = crewById(crewId); if (!c) return fail('No such crew member.');
  if (shipSite(who, site) !== site.id) return fail('That ship is not docked here.');
  if (c.ship === null ? c.at !== site.id : shipSite(c.ship, site) !== site.id) return fail(`${c.name} is not here.`);
  if (c.ship === who) return fail(`${c.name} is already aboard.`);
  const def = who === FLAGSHIP ? { ship: P.ship, mods: P.mods } : ownedShip(who)!;
  if (crewOn(who).length >= crewCap(def.ship, def.mods)) return fail(`No free berth (${crewOn(who).length}/${crewCap(def.ship, def.mods)}). Cabin modules add berths.`);
  clearCaptainOf(c.id); c.ship = who; c.at = site.id;
  return ok(`${c.name} boards the ${SHIP[def.ship].name}.`);
}
/** Sends a crew member ashore at this site. */
export function leaveShip(site: Site, crewId: string): Result {
  const c = crewById(crewId); if (!c || c.ship === null) return fail('Not aboard anything.');
  if (shipSite(c.ship, site) !== site.id) return fail('Their ship is not docked here.');
  clearCaptainOf(c.id); c.ship = null; c.at = site.id;
  return ok(`${c.name} steps ashore.`);
}
function clearCaptainOf(crewId: string): void {
  for (const s of P.assets.ships) if (s.captain === crewId) { s.captain = null; s.role = null; s.job = null; }
}

/** Crew casualties when the `crew` hit-location zone is damaged: `severity` 0..1. A medic aboard lowers the chance. Returns the dead. */
export function crewCasualties(who: string, severity: number, rng: RNG): CrewMember[] {
  const aboard = crewOn(who); const fx = crewFx(aboard);
  const dead = aboard.filter(() => rng.next() < clamp(severity, 0, 1) * 0.5 * fx.casualty);
  for (const c of dead) {
    clearCaptainOf(c.id); P.assets.crew.splice(P.assets.crew.indexOf(c), 1);
    pushNews({ day: gameDay(), kind: 'player', text: `${c.name}, ${crewRoleName(c.role).toLowerCase()} aboard ${P.name}'s ${SHIP[who === FLAGSHIP ? P.ship : ownedShip(who)?.ship ?? P.ship].name}, was killed.` });
    logLine(`${c.name} was killed`);
  }
  for (const c of aboard) if (!dead.includes(c)) c.morale = clamp(c.morale - 10 * severity, 0, 100);
  return dead;
}

/** A sub-light haul prepays awake crew for the planned trip and sleepers draw nothing; supercruise prepays nobody, and awake crew are paid daily through a safe hold (the hold's wait is extra time). */
function prepaidDay(id: string, day: number): boolean {
  const t = P.trip; if (!t || t.mode !== 'sublight') return false;
  if (t.asleep.includes(id)) return true;
  // Wages stop being prepaid where the hold begins; a contact that came due while the app was closed has no hold yet at catch-up, so derive it from the earliest unresolved contact.
  let since = t.hold?.since;
  if (since === undefined) { const next = t.contacts.filter(c => !c.done).sort((a, b) => a.at - b.at)[0]; if (next) since = t.start + t.shift + next.at; }
  return since === undefined || day < dayAt(clockState().epoch, since);
}

/** Wages through the day tick (also the wingmen's path in worldTick.payWages): pay in roster order, three unpaid days and the person quits. */
export function crewDay(day: number): void {
  const away = isAwayDay(day); if (away && !awayCharges(day)) return; // docked crew are on leave beyond the wage cap
  for (const c of P.assets.crew.slice()) {
    if (P.trip && c.ship === FLAGSHIP && prepaidDay(c.id, day)) continue; // on a long haul (ISL-64): paid in advance, asleep or ageing by ship time (interstellar.ts)
    const aboardAnything = c.ship !== null;
    if (c.wage > 0 && P.credits >= c.wage) { addCredits(-c.wage); c.unpaid = 0; }
    else if (c.wage > 0 && !away) {
      c.unpaid++; c.morale = clamp(c.morale - 5, 0, 100);
      if (c.unpaid >= 3) {
        clearCaptainOf(c.id); P.assets.crew.splice(P.assets.crew.indexOf(c), 1);
        pushNews({ day, kind: 'player', text: `${c.name} quits ${P.name}'s crew after ${c.unpaid} days without pay.` });
        continue;
      }
    }
    // Morale drifts towards 70 (traits and medics push it); crew aboard a ship earn XP, and skill grows with it.
    const aboard = c.ship ? crewFx(crewOn(c.ship)) : null;
    const trait = c.traits.reduce((n, t) => n + (CREW_TRAITS.find(x => x.id === t)?.morale ?? 0), 0);
    if (c.unpaid === 0) c.morale = clamp(c.morale + Math.sign(70 - c.morale) * Math.min(Math.abs(70 - c.morale), 1) + trait + (aboard?.moraleRegen ?? 0), 0, 100);
    if (aboardAnything && c.unpaid === 0) { c.xp++; if (c.skill < 10 && c.xp >= c.skill * 30) { c.xp -= c.skill * 30; c.skill++; c.wage = crewWage(c.role, c.skill, c.traits); } }
  }
}

// ------------------------------------------------------------------ captains and fleet roles (B3)

/** Escorts fly with the player (the wingman rules); jobs run off-screen, with their own larger limit that grows with rank. */
export const jobCap = (): number => clamp(FLEET_LIMITS.jobBase + FLEET_LIMITS.jobPerRank * (rankOf(P) - 1), FLEET_LIMITS.jobBase, FLEET_LIMITS.jobMax);
export const jobCount = (): number => P.assets.ships.filter(s => !!s.job).length;
export const escortCap = (): number => maxFleetNow();

/** Makes a pilot ashore at this site the captain of a parked ship here. */
export function assignCaptain(site: Site, shipId: string, crewId: string): Result {
  const s = ownedShip(shipId), c = crewById(crewId);
  if (!s || !c) return fail('No such ship or crew member.');
  if (s.site !== site.id || s.impounded) return fail('That ship is not available here.');
  if (c.role !== 'pilot') return fail('Only a pilot can captain a ship.');
  if (c.ship === null ? c.at !== site.id : shipSite(c.ship, site) !== site.id) return fail(`${c.name} is not here.`);
  if (s.job) return fail('Stop the ship\'s job first.');
  if (s.captain && s.captain !== c.id) { const prev = crewById(s.captain); if (prev) prev.ship = null, prev.at = site.id; }
  if (c.ship !== s.id && crewOn(s.id).length >= crewCap(s.ship, s.mods)) return fail('No free berth aboard.');
  clearCaptainOf(c.id); c.ship = s.id; c.at = site.id; s.captain = c.id;
  return ok(`${c.name} takes command of the ${SHIP[s.ship].name}.`);
}
export function removeCaptain(site: Site, shipId: string): Result {
  const s = ownedShip(shipId); if (!s || !s.captain) return fail('No captain assigned.');
  if (s.site !== site.id) return fail('That ship is parked elsewhere.');
  const c = crewById(s.captain); if (c) { c.ship = null; c.at = site.id; }
  s.captain = null; s.role = null; s.job = null;
  return ok('Captain stood down.');
}

export interface RoleOpts { sys?: number; from?: string; to?: string; commodity?: string }
const oreIn = (sys: number): { id: string; rich: number } | null => {
  let best: { id: string; rich: number } | null = null;
  for (const b of systemDetail(sys).bodies) for (const [id, rich] of Object.entries(b.res)) if (COMMODITY[id]?.ore && rich >= 0.1 && (!best || rich * COMMODITY[id].base > best.rich * COMMODITY[best.id].base)) best = { id, rich };
  return best;
};
/** Days one cycle of a job takes. */
export function cycleDays(s: OwnedShip, j: { role: JobRole; sys: number; from?: string; to?: string }): number {
  const base = FLEET_ROLE_DEFS.find(d => d.id === j.role)!.cycle;
  if (j.role === 'hauler' && j.from && j.to) return Math.max(1, 2 * routeJumps(sysOfSite(j.from), sysOfSite(j.to)) + 1);
  if (j.role === 'miner') return base + 2 * routeJumps(s.sys, j.sys);
  return base;
}

/** Why `role` cannot be given to ship `s` with `opts`, or ''. */
export function roleBlock(s: OwnedShip, role: FleetRole, opts: RoleOpts = {}): string {
  if (s.impounded) return 'That ship is impounded.';
  if (!s.captain) return 'Assign a captain first.';
  if (role === 'escort') return P.fleet.length >= escortCap() ? `Escort limit reached (${P.fleet.length}/${escortCap()}).` : '';
  if (!s.job && jobCount() >= jobCap()) return `Job limit reached (${jobCount()}/${jobCap()}). It grows with your rank.`;
  const sys = opts.sys ?? s.sys; if (!galaxy()[sys]) return 'Unknown system.';
  const st = computeStats(SHIP[s.ship], s.mods);
  if (role === 'hauler') {
    if (!opts.from || !opts.to || opts.from === opts.to) return 'Pick two different stations.';
    if (!findSite(opts.from) || !findSite(opts.to)) return 'Unknown station.';
    if (st.cargo <= 0) return 'This ship has no hold.';
  } else if (role === 'miner') {
    if (st.cargo <= 0) return 'This ship has no hold.';
    if (!oreIn(sys)) return `${galaxy()[sys].name} has no ore worth mining.`;
  } else if (role === 'patrol') {
    if (!s.mods.some(m => MODULE[m]?.slot === 'W')) return 'A patrol needs at least one weapon.';
  }
  return '';
}
/** Gives a captained ship a fleet role. `escort` hands the ship to your wing; the others start an off-screen job. */
export function setFleetRole(site: Site, shipId: string, role: FleetRole, opts: RoleOpts = {}): Result {
  const s = ownedShip(shipId); if (!s) return fail('No such ship.');
  if (s.site !== site.id) return fail('That ship is parked elsewhere.');
  const why = roleBlock(s, role, opts); if (why) return fail(why);
  if (role === 'escort') return makeEscort(site, s);
  const sys = opts.sys ?? s.sys;
  const job = { role: role as JobRole, sys, ...(role === 'hauler' ? { from: opts.from, to: opts.to, commodity: opts.commodity } : {}), next: 0, done: 0, earned: 0, last: 'Setting out.' };
  if (role === 'miner') job.commodity = oreIn(sys)!.id;
  s.role = role as JobRole; s.job = job; job.next = gameDay() + cycleDays(s, job);
  logLine(`${SHIP[s.ship].name} assigned as ${role}`);
  return ok(`${SHIP[s.ship].name} sets out as ${role}.`);
}
/** Recalls a ship from its job; it comes home to its parking site. */
export function stopJob(shipId: string): Result {
  const s = ownedShip(shipId); if (!s?.job) return fail('That ship has no job.');
  s.job = null; s.role = null; return ok(`${SHIP[s.ship].name} returns to port.`);
}

const wingFaction = (siteId: string): string => { const f = findSite(siteId); return f && FACTION[f.site.faction] ? f.site.faction : (FACTION.independent ? 'independent' : Object.keys(FACTION)[0]); };
/** Escort: the parked ship and its captain become a wingman in your fleet (the existing wingman rules, orders and arena flight). */
function makeEscort(site: Site, s: OwnedShip): Result {
  const cap = crewById(s.captain!)!;
  const w: Wingman = {
    id: `ow:${s.id}`, name: cap.name, portrait: cap.portrait, skill: clamp(cap.skill, 1, 10), wage: 0, line: '"Captain of my own ship now."',
    faction: wingFaction(site.id), ship: s.ship, mods: s.mods.slice(), hull: s.hull, xp: cap.xp, kills: 0, level: 1, order: 'defend', hiredDay: gameDay(),
  };
  w.wage = cap.wage;
  const store = storeAt(site.id); for (const k in s.cargo) store.cargo[k] = (store.cargo[k] || 0) + s.cargo[k];
  for (const c of crewOn(s.id)) if (c !== cap) { c.ship = null; c.at = site.id; }
  P.assets.crew.splice(P.assets.crew.indexOf(cap), 1); // the captain is now the wingman, paid through the wingman payroll
  P.assets.ships.splice(P.assets.ships.indexOf(s), 1);
  P.fleet.push(w);
  logLine(`${w.name} joins your wing in the ${SHIP[w.ship].name}`);
  return ok(`${w.name} flies with you in the ${SHIP[w.ship].name}.`);
}
/** Stands an escort down: the ship is parked here with its pilot as captain, ready for another role. */
export function releaseEscort(site: Site, wingId: string): Result {
  const i = P.fleet.findIndex(w => w.id === wingId); if (i < 0) return fail('No such wingman.');
  if (P.assets.ships.length >= ownedCap()) return fail(`You already own ${ownedCap()} ships.`);
  if (P.assets.crew.length >= FLEET_LIMITS.crewMax) return fail('Too many people on the payroll.');
  const [w] = P.fleet.splice(i, 1);
  const ship: OwnedShip = { id: newId('s'), ship: w.ship, mods: w.mods, hull: w.hull, fuel: computeStats(SHIP[w.ship], w.mods).fuelMax, cargo: {}, sys: site.sysId, site: site.id, insured: false, captain: null, role: null, job: null, impounded: false };
  const crew: CrewMember = { id: newId('c'), name: w.name, portrait: w.portrait, role: 'pilot', skill: w.skill, xp: Math.floor(w.xp), wage: w.wage, morale: 70, traits: [], ship: ship.id, at: site.id, hiredDay: w.hiredDay, unpaid: 0 };
  ship.captain = crew.id; P.assets.ships.push(ship); P.assets.crew.push(crew);
  return ok(`${w.name} parks the ${SHIP[w.ship].name} at ${site.name}.`);
}

// ------------------------------------------------------------------ off-screen jobs on day ticks

/** Average danger along a route (systems 0..1): 0 in the best-patrolled space, 1 in the worst, from the patrol coverage. */
const laneDanger = (sys: number[]): number => sys.length ? sys.reduce((n, s) => n + (1 - coverageOf(s)), 0) / sys.length : 0;

/** Processes every ship job whose cycle finishes on or before `day`. Deterministic: a cycle's outcome depends only on the seed, the ship id, the day and the state it acts on. */
export function jobsDay(day: number): void {
  const a = P.assets;
  for (const s of a.ships.slice()) {
    const j = s.job; if (!j || s.impounded) continue;
    let guard = 0;
    // Cycles that fell inside an absence are always finished now (they are safe, so they are cheap): the away window is not saved, so a
    // cycle left over for a later tick would no longer be recognised as unattended and could be raided (D1).
    while (s.job && s.job.next <= day && (isAwayDay(s.job.next) || guard++ < 20)) {
      runCycle(s, s.job, s.job.next, new RNG(`${GALAXY_SEED}|job|${s.id}|${s.job.next}`));
      if (s.job) s.job.next += cycleDays(s, s.job);
    }
  }
  a.jobsDay = day;
  if (day % 7 === 0 && a.digest.cycles > 0) {
    const d = a.digest; const bits: string[] = [];
    if (d.credits) bits.push(`${d.credits.toLocaleString()} cr earned`); if (d.goods) bits.push(`${d.goods.toLocaleString()} t moved`);
    pushNews({ day, kind: 'player', text: `${P.name}'s fleet finished ${d.cycles} jobs this week${bits.length ? `: ${bits.join(', ')}` : ''}.` });
    a.digest = { cycles: 0, credits: 0, goods: 0 };
  }
}

function runCycle(s: OwnedShip, j: NonNullable<OwnedShip['job']>, day: number, r: RNG): void {
  const name = SHIP[s.ship].name, st = computeStats(SHIP[s.ship], s.mods), fx = crewFx(crewOn(s.id));
  const cap = P.assets.crew.find(c => c.id === s.captain), skill = cap?.skill ?? 1;
  if (s.hull < st.hullMax * 0.3) { j.last = 'Damaged: waiting for repairs.'; return; }
  const dmg = (frac: number) => { s.hull = Math.max(1, s.hull - Math.round(st.hullMax * frac * (1 - fx.evasion))); };
  const done = (goods: number, credits: number, text: string) => { j.done++; j.earned += credits; j.last = `Day ${day}: ${text}`; P.assets.digest.cycles++; P.assets.digest.credits += credits; P.assets.digest.goods += goods; };
  if (j.role === 'hauler') {
    const from = peekStore(j.from!), to = storeAt(j.to!);
    const id = j.commodity && from?.cargo[j.commodity] ? j.commodity : from ? Object.keys(from.cargo).sort((x, y) => from.cargo[y] - from.cargo[x] || (x < y ? -1 : 1))[0] : undefined;
    if (!from || !id) { j.done++; j.last = `Day ${day}: nothing to haul at ${siteLabel(j.from!)}.`; return; }
    const taken = Math.min(st.cargo, from.cargo[id]); let n = taken;
    const a = sysOfSite(j.from!), b = sysOfSite(j.to!);
    // A far crossing in a huge galaxy is not routed here (the work follows its length): its danger is taken from systems sampled along the coarse chain.
    const lane = isScaled(galaxySize()) && isFarRoute(a, b) ? sampleRoute(a, b) : route(a, b);
    let note = '';
    if (r.chance(clamp(laneDanger(lane) * 0.35, 0, 0.5) / fx.aim) && !isAwayDay(day)) { // nothing hostile reaches an unattended ship (D1)
      const lost = Math.floor(n * r.range(0.15, 0.5)); n -= lost; dmg(r.range(0.05, 0.2));
      note = ` Raiders took ${lost} t on the way.`;
      pushNews({ day, kind: 'player', text: `A ${name} hauling for ${P.name} was attacked by raiders and lost ${lost} t of ${COMMODITY[id].name}.`, sys: sysOfSite(j.to!) });
    }
    from.cargo[id] -= taken; if (from.cargo[id] <= 0) delete from.cargo[id];
    to.cargo[id] = (to.cargo[id] || 0) + n;
    done(n, 0, `${n} t ${COMMODITY[id].name} to ${siteLabel(j.to!)}.${note}`);
  } else if (j.role === 'miner') {
    const ore = oreIn(j.sys); if (!ore) { j.last = `Day ${day}: no ore left in ${galaxy()[j.sys].name}.`; return; }
    const n = Math.max(1, Math.floor(st.cargo * 0.6 * (0.6 + ore.rich) * (0.7 + 0.06 * skill) * r.range(0.8, 1.1)));
    const to = storeAt(s.site); to.cargo[ore.id] = (to.cargo[ore.id] || 0) + n;
    done(n, 0, `${n} t ${COMMODITY[ore.id].name} to ${siteLabel(s.site)}.`);
  } else if (j.role === 'patrol') {
    const pay = Math.round(r.range(40, 90) * (1 + 0.1 * skill) * SHIP[s.ship].size);
    let note = '';
    if (r.chance(0.25) && !isAwayDay(day)) { dmg(r.range(0.03, 0.12)); note = ' Took fire.'; }
    const owner = systemOwner(j.sys);
    if (FACTION[owner] && !FACTION[owner].pirate && claimants(j.sys)?.includes(owner)) applyWarEffort(j.sys, owner, 0.5);
    addCredits(pay); done(0, pay, `patrolled ${galaxy()[j.sys].name} for ${pay} cr.${note}`);
  } else {
    const next = nextUncharted(j.sys);
    if (next === null) { j.done++; j.last = `Day ${day}: nothing left to chart near ${galaxy()[j.sys].name}.`; return; }
    P.visited.push(next);
    const data = Math.round((80 + r.range(0, 60)) * (0.8 + 0.1 * skill)); P.data += data;
    pushNews({ day, kind: 'player', text: `Your scout charted ${galaxy()[next].name}: survey data worth about ${data} cr.`, sys: next });
    done(0, 0, `charted ${galaxy()[next].name} (+${data} cr of data).`);
  }
}
/** The nearest system (by jumps from the scout's area, then id) that the player has not visited, within 6 jumps. */
export function nextUncharted(area: number): number | null {
  const g = galaxy(), seen = new Set<number>([area]); let frontier = [area];
  for (let d = 0; d < 6; d++) {
    const next: number[] = [];
    for (const c of frontier) for (const l of g[c].links) if (!seen.has(l)) { seen.add(l); next.push(l); }
    next.sort((a, b) => a - b);
    for (const c of next) if (!P.visited.includes(c)) return c;
    frontier = next;
  }
  return null;
}
export const FLEET_ROLE_NAME: Record<FleetRole, string> = Object.fromEntries(FLEET_ROLE_DEFS.map(d => [d.id, d.name])) as Record<FleetRole, string>;
export { JOB_ROLES, cargoUsed };
