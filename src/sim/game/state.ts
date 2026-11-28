// Player state, derived ship statistics, persistence.
import { FACTIONS, FACTION, MODULE, SHIP, ShipDef, ModuleDef, Slot, autoFit, COMMODITY } from '../../content/compat';
import { clamp, RNG, hashStr } from '../../core/util';
import { galaxy } from './galaxy';

export interface Mission {
  id: string; type: 'delivery' | 'passenger' | 'bounty' | 'mining' | 'survey' | 'smuggle';
  title: string; desc: string; faction: string; reward: number; deadline: number;
  destSite?: string; destSys: number; destName: string;
  cargo?: { id: string; qty: number }; pax?: number;
  targetName?: string; targetShip?: string; bodyId?: string; done?: boolean;
}

export interface Player {
  v: number; name: string; credits: number; ship: string; mods: string[];
  cargo: Record<string, number>; hull: number; fuel: number; sys: number;
  rep: Record<string, number>; missions: Mission[]; visited: number[];
  scanned: Record<string, number>; data: number; day: number; clock: number; kills: number;
  pos: { x: number; z: number } | null; routeTo: number | null;
  depleted: Record<string, number>; looted: Record<string, number>; taken: Record<string, number>;
  log: string[]; rescues: number;
}

export interface Stats {
  hullMax: number; shieldMax: number; regen: number; resist: number; ecap: number; eregen: number;
  accel: number; turn: number; speed: number; cargo: number; fuelMax: number; mass: number; powerFree: number;
  scan: number; scoop: number; tractor: number; refine: number; cabins: number; heat: number; repair: number;
  stealth: number; probes: number; salvage: number; drill: number; grav: number; pd: number; jump: number; cruise: number;
}

export function computeStats(def: ShipDef, mods: string[], cargoMass = 0): Stats {
  const sum: Record<string, number> = {};
  let mass = 0, power = def.power;
  for (const id of mods) {
    const m = MODULE[id]; if (!m) continue;
    mass += m.mass; power += m.power;
    for (const k in m.s) sum[k] = (sum[k] || 0) + m.s[k];
  }
  const g = (k: string) => sum[k] || 0;
  const massF = def.mass / (def.mass + mass * 0.45 + cargoMass * 0.12);
  return {
    hullMax: def.hull + g('hull'), shieldMax: g('shield'), regen: g('regen'), resist: Math.min(0.6, g('resist')),
    ecap: 60 + def.size * 60 + g('ecap'), eregen: 8 + def.size * 6 + g('eregen'),
    accel: def.accel * (1 + g('thrust')) * massF, turn: def.turn * (1 + g('turn')) * (0.6 + 0.4 * massF), speed: def.speed * (1 + g('speed')),
    cargo: def.cargo + g('cargo'), fuelMax: def.fuel + g('fuel'), mass: def.mass + mass, powerFree: power,
    scan: g('scan'), scoop: g('scoop'), tractor: 70 + g('tractor'), refine: sum.refine === undefined ? -1 : g('refine'), cabins: g('cabins'), heat: g('heat'),
    repair: g('repair'), stealth: Math.min(0.9, g('stealth')), probes: g('probes'), salvage: g('salvage'), drill: g('drill'), grav: g('grav'),
    pd: g('pd'), jump: Math.min(0.7, g('jump')), cruise: g('cruise'),
  };
}

export function slotsUsed(mods: string[]): Record<Slot, number> {
  const u: Record<Slot, number> = { W: 0, T: 0, D: 0, C: 0, U: 0 };
  for (const id of mods) { const m = MODULE[id]; if (m) u[m.slot]++; }
  return u;
}

/** Returns '' if the module can be installed, otherwise the reason it cannot. */
export function installBlock(def: ShipDef, mods: string[], m: ModuleDef): string {
  if (m.size > def.size) return `Needs a size ${m.size} hull`;
  if (slotsUsed(mods)[m.slot] >= def.slots[m.slot]) return 'No free slot';
  if (computeStats(def, mods).powerFree + m.power < 0) return 'Not enough power';
  return '';
}

export let P: Player;

export function newPlayer(name: string, startSys: number): Player {
  const def = SHIP.skiff;
  const mods = ['reactor1', 'pulse1', 'shield1', 'thruster1', 'cargo1', 'scanner1'];
  P = {
    v: SAVE_VERSION, name: cleanName(name), credits: 6000, ship: def.id, mods, cargo: {}, hull: def.hull, fuel: def.fuel, sys: startSys,
    rep: Object.fromEntries(FACTIONS.map(f => [f.id, f.startRep])), missions: [], visited: [startSys], scanned: {}, data: 0,
    day: 1, clock: 0, kills: 0, pos: null, routeTo: null, depleted: {}, looted: {}, taken: {}, log: [], rescues: 0,
  };
  void autoFit;
  return P;
}

export const SAVE_VERSION = 2;
const KEY = 'driftline.save.v1'; // key is kept across versions; the payload carries its own version

/** Player names are shown in HTML and toasts: strip markup characters and control codes. */
export function cleanName(n: unknown): string {
  const s = typeof n === 'string' ? n.replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 18) : '';
  return s || 'Pilot';
}

/** Saving is refused while the ship is destroyed so a death can never be written to disk. */
export function save() {
  if (!P || !(P.hull > 0)) return;
  try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* storage may be unavailable */ }
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const numRecord = (v: unknown, keep: (k: string) => boolean = () => true): Record<string, number> => {
  const out: Record<string, number> = {};
  if (isObj(v)) for (const k in v) if (keep(k) && typeof v[k] === 'number' && Number.isFinite(v[k])) out[k] = v[k];
  return out;
};
const MISSION_TYPES = ['delivery', 'passenger', 'bounty', 'mining', 'survey', 'smuggle'];

function cleanMission(m: unknown): Mission | null {
  if (!isObj(m) || typeof m.id !== 'string' || !MISSION_TYPES.includes(m.type)) return null;
  if (!Number.isFinite(m.reward) || !Number.isFinite(m.deadline) || !Number.isInteger(m.destSys) || !FACTION[m.faction]) return null;
  let cargo: Mission['cargo'];
  if (m.cargo !== undefined) {
    if (!isObj(m.cargo) || !COMMODITY[m.cargo.id] || !(m.cargo.qty > 0) || !Number.isFinite(m.cargo.qty)) return null;
    cargo = { id: m.cargo.id, qty: m.cargo.qty };
  }
  const out: Mission = { ...(m as any), title: String(m.title ?? ''), desc: String(m.desc ?? ''), destName: String(m.destName ?? ''), cargo };
  if (!cargo) delete out.cargo;
  // Type-specific fields that missions.ts / world.ts / panels.ts dereference without checks.
  const t = m.type;
  if ((t === 'mining' || t === 'delivery' || t === 'smuggle') && !cargo) return null;
  if (t !== 'bounty' && t !== 'survey' && typeof m.destSite !== 'string') return null;
  if (t === 'passenger' && !(Number.isFinite(m.pax) && m.pax > 0)) return null;
  if (t === 'bounty' && (!SHIP[m.targetShip] || typeof m.targetName !== 'string')) return null;
  if (t === 'survey' && typeof m.bodyId !== 'string') return null;
  return out;
}

/** Per-version upgrades, applied in order. Each takes the raw object of version N and returns version N+1. */
const MIGRATIONS: Record<number, (o: Record<string, any>) => Record<string, any>> = {
  1: o => ({ ...o, v: 2, rescues: 0 }),
};

/**
 * Validates and, where possible, repairs a parsed save. Returns null when it cannot be trusted.
 * A destroyed ship (hull <= 0) is repaired to 25% hull rather than loaded dead.
 */
export function migrateSave(raw: unknown): Player | null {
  if (!isObj(raw) || !Number.isInteger(raw.v) || raw.v < 1 || raw.v > SAVE_VERSION) return null;
  let o: Record<string, any> = raw;
  while (o.v < SAVE_VERSION) o = MIGRATIONS[o.v](o);
  const def = SHIP[o.ship]; if (!def) return null;
  const nSys = galaxy().length;
  if (!Number.isInteger(o.sys) || o.sys < 0 || o.sys >= nSys) return null;
  const mods = Array.isArray(o.mods) ? o.mods.filter((m: unknown) => typeof m === 'string' && MODULE[m]) : [];
  if (!mods.length) return null;
  const st = computeStats(def, mods);
  const cargo = numRecord(o.cargo, k => !!COMMODITY[k]);
  for (const k in cargo) { cargo[k] = Math.floor(cargo[k]); if (cargo[k] <= 0) delete cargo[k]; }
  const rep = numRecord(o.rep, k => !!FACTION[k]);
  for (const f of FACTIONS) rep[f.id] = clamp(rep[f.id] ?? f.startRep, -100, 100);
  const hull = num(o.hull, 0);
  const p: Player = {
    v: SAVE_VERSION, name: cleanName(o.name), credits: Math.floor(num(o.credits, 0, 0, 1e12)), ship: def.id, mods, cargo,
    hull: hull > 0 ? Math.min(hull, st.hullMax) : Math.ceil(st.hullMax * 0.25), fuel: num(o.fuel, st.fuelMax, 0, st.fuelMax),
    sys: o.sys, rep, missions: (Array.isArray(o.missions) ? o.missions : []).map(cleanMission).filter((m: Mission | null): m is Mission => !!m).slice(0, 8),
    visited: (Array.isArray(o.visited) ? o.visited : []).filter((n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < nSys),
    scanned: numRecord(o.scanned), data: num(o.data, 0, 0, 1e12), day: Math.floor(num(o.day, 1, 1, 1e7)), clock: num(o.clock, 0, 0),
    kills: Math.floor(num(o.kills, 0, 0)),
    pos: isObj(o.pos) && Number.isFinite(o.pos.x) && Number.isFinite(o.pos.z) ? { x: o.pos.x, z: o.pos.z } : null,
    routeTo: Number.isInteger(o.routeTo) && o.routeTo >= 0 && o.routeTo < nSys ? o.routeTo : null,
    depleted: numRecord(o.depleted), looted: numRecord(o.looted), taken: numRecord(o.taken),
    log: (Array.isArray(o.log) ? o.log : []).filter((l: unknown) => typeof l === 'string').slice(0, 40),
    rescues: Math.floor(num(o.rescues, 0, 0)),
  };
  if (!p.visited.includes(p.sys)) p.visited.push(p.sys);
  return p;
}

export function load(): Player | null {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return null;
    const p = migrateSave(JSON.parse(raw));
    if (p) P = p;
    return p;
  } catch { return null; }
}
export function hasSave() { try { return !!localStorage.getItem(KEY); } catch { return false; } }
export function wipeSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

export function stats(): Stats { return computeStats(SHIP[P.ship], P.mods, cargoUsed()); }
export function cargoUsed(): number {
  let n = 0;
  for (const k in P.cargo) n += P.cargo[k];
  // Mining contracts are filled from the hold itself, so their tonnage is not extra cargo.
  for (const m of P.missions) if (m.cargo && !m.done && m.type !== 'mining') n += m.cargo.qty;
  return n;
}
export function cargoFree(): number { return computeStats(SHIP[P.ship], P.mods).cargo - cargoUsed(); }
export function addCargo(id: string, qty: number): number {
  const n = Math.max(0, Math.min(qty, cargoFree()));
  if (n > 0) P.cargo[id] = (P.cargo[id] || 0) + n;
  return n;
}
export function removeCargo(id: string, qty: number) {
  P.cargo[id] = (P.cargo[id] || 0) - qty;
  if (P.cargo[id] <= 0) delete P.cargo[id];
}
export function paxUsed(): number { return P.missions.reduce((n, m) => n + (m.pax && !m.done ? m.pax : 0), 0); }
export function hasIllegal(): number {
  let n = 0; for (const k in P.cargo) if (COMMODITY[k]?.illegal) n += P.cargo[k];
  for (const m of P.missions) if (m.type === 'smuggle' && m.cargo) n += m.cargo.qty;
  return n;
}

export function rep(f: string): number { return P.rep[f] ?? 0; }
export function adjustRep(f: string, d: number) {
  if (!FACTION[f]) return;
  P.rep[f] = clamp((P.rep[f] ?? 0) + d, -100, 100);
  // Hurting a faction pleases its enemies a little, and the reverse.
  for (const e of FACTION[f].enemies) if (FACTION[e] && !FACTION[e].pirate) P.rep[e] = clamp((P.rep[e] ?? 0) - d * 0.25, -100, 100);
}
export function repLabel(v: number): string {
  return v <= -60 ? 'Kill on sight' : v <= -30 ? 'Hostile' : v < -5 ? 'Distrusted' : v < 15 ? 'Neutral' : v < 40 ? 'Friendly' : v < 75 ? 'Trusted' : 'Honoured';
}
export function logLine(s: string) { P.log.unshift(`Day ${P.day}: ${s}`); if (P.log.length > 40) P.log.length = 40; }

/** Resale value of the current ship and fittings. */
export function shipValue(): number {
  return Math.round(SHIP[P.ship].cost * 0.7 + P.mods.reduce((n, m) => n + MODULE[m].cost * 0.6, 0));
}

// ------------------------------------------------------------------ shipyard

/** Price to move into `d` with its standard fit, net of the trade-in value of the current ship. */
export function shipQuote(d: ShipDef, tech: number): { mods: string[]; net: number } {
  const mods = autoFit(d, tech, hashStr(d.id));
  const fit = mods.reduce((n, m) => n + MODULE[m].cost, 0);
  return { mods, net: d.cost + fit - shipValue() };
}

/** Buys `id` if allowed. Hull and fuel carry over proportionally: a purchase is not a free repair or refuel. */
export function buyShip(id: string, tech: number): { ok: boolean; msg: string } {
  const d = SHIP[id]; if (!d) return { ok: false, msg: 'Unknown ship.' };
  const { mods, net } = shipQuote(d, tech); const st = computeStats(d, mods);
  if (P.credits < net) return { ok: false, msg: 'Not enough credits.' };
  if (st.cargo < cargoUsed()) return { ok: false, msg: `The ${d.name} cannot hold your current cargo. Sell some first.` };
  if (st.cabins < paxUsed()) return { ok: false, msg: `The ${d.name}'s standard fit has too few cabins for your passengers.` };
  const old = computeStats(SHIP[P.ship], P.mods);
  const hullF = clamp(P.hull / old.hullMax, 0, 1), fuelF = clamp(P.fuel / old.fuelMax, 0, 1);
  P.credits -= net; P.ship = id; P.mods = mods; P.hull = Math.max(1, st.hullMax * hullF); P.fuel = st.fuelMax * fuelF;
  logLine(`Bought a ${d.name}`);
  return { ok: true, msg: `The ${d.name} is yours. Check the outfitter before you launch.` };
}

/** Returns '' if module `idx` can be sold, otherwise the reason it cannot. */
export function unfitBlock(idx: number): string {
  const mods = P.mods.slice(); mods.splice(idx, 1); const st = computeStats(SHIP[P.ship], mods);
  if (st.powerFree < 0) return 'Other modules depend on that power. Remove them first.';
  if (st.cargo < cargoUsed()) return 'Your cargo would no longer fit. Sell some first.';
  if (st.cabins < paxUsed()) return 'You are carrying passengers who need those cabins.';
  return '';
}

// ------------------------------------------------------------------ fuel and rescue

export const jumpCostOf = (st: Stats) => Math.max(0.35, 1 - st.jump);

/** True when the ship cannot make even one jump. */
export function strandedFuel(): boolean { return P.fuel < jumpCostOf(stats()); }

/**
 * Distress call: a tanker tops up enough fuel for a few jumps for a fee (never more than the player has,
 * so it works at zero credits) and costs two days.
 */
export function callRescue(): { ok: boolean; msg: string } {
  const st = stats(); const jc = jumpCostOf(st);
  if (P.fuel >= jc) return { ok: false, msg: 'You have enough fuel to jump. No rescue needed.' };
  const units = Math.min(st.fuelMax, jc * 3) - P.fuel;
  const fee = Math.min(P.credits, Math.round(units * 85 * 2));
  P.credits -= fee; P.fuel += units; P.day += 2; P.rescues++;
  logLine(`Distress call answered: ${fee.toLocaleString()} cr for ${units.toFixed(1)} fuel`);
  return { ok: true, msg: `A fuel tanker answers your distress call. ${fee ? `Fee ${fee.toLocaleString()} cr` : 'No fee: you had no credits to take'}, ${units.toFixed(1)} fuel delivered, two days lost.` };
}

// ------------------------------------------------------------------ gas giant skimming

const SKIM_RESET_DAYS = 12;
/** Helium-3 yield multiplier for a body: each pass drains it by a third until it has had time to recover. */
export function skimEfficiency(bodyId: string): number {
  const last = P.looted['s' + bodyId + 'd'] ?? -Infinity;
  const runs = P.day - last >= SKIM_RESET_DAYS ? 0 : (P.depleted['s' + bodyId] || 0);
  return Math.max(0, 1 - runs / 3);
}

/** One skimming pass. Costs a day; fuel is free, Helium-3 is finite per body. */
export function skimPass(st: Stats, bodyId: string, r: RNG): { fuel: number; helium: number; dmg: number } {
  const eff = skimEfficiency(bodyId);
  const fuel = Math.max(0, Math.min(st.fuelMax - P.fuel, st.scoop * 1.5)); P.fuel += fuel;
  const helium = eff > 0 ? addCargo('helium', Math.floor(r.int(1, 3) * st.scoop * eff)) : 0;
  const dmg = st.heat ? 0 : Math.round(st.hullMax * r.range(0.02, 0.06)); P.hull = Math.max(1, P.hull - dmg);
  const runs = P.day - (P.looted['s' + bodyId + 'd'] ?? -Infinity) >= SKIM_RESET_DAYS ? 0 : (P.depleted['s' + bodyId] || 0);
  P.depleted['s' + bodyId] = runs + 1; P.looted['s' + bodyId + 'd'] = P.day; P.day += 1;
  return { fuel, helium, dmg };
}
