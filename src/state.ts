// Player state, derived ship statistics, persistence.
import { FACTIONS, FACTION, MODULE, SHIP, ShipDef, ModuleDef, Slot, autoFit, COMMODITY } from './data';
import { clamp } from './util';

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
  log: string[];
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
    v: 1, name, credits: 6000, ship: def.id, mods, cargo: {}, hull: def.hull, fuel: def.fuel, sys: startSys,
    rep: Object.fromEntries(FACTIONS.map(f => [f.id, f.startRep])), missions: [], visited: [startSys], scanned: {}, data: 0,
    day: 1, clock: 0, kills: 0, pos: null, routeTo: null, depleted: {}, looted: {}, taken: {}, log: [],
  };
  void autoFit;
  return P;
}

const KEY = 'driftline.save.v1';
export function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* storage may be unavailable */ } }
export function load(): Player | null {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return null;
    const p = JSON.parse(raw) as Player;
    if (!p || p.v !== 1 || !SHIP[p.ship]) return null;
    p.mods = p.mods.filter(m => MODULE[m]);
    P = p; return p;
  } catch { return null; }
}
export function hasSave() { try { return !!localStorage.getItem(KEY); } catch { return false; } }
export function wipeSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

export function stats(): Stats { return computeStats(SHIP[P.ship], P.mods, cargoUsed()); }
export function cargoUsed(): number {
  let n = 0;
  for (const k in P.cargo) n += P.cargo[k];
  for (const m of P.missions) if (m.cargo && !m.done) n += m.cargo.qty;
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
