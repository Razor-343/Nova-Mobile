// Validation and ordered migrations for saved games.
import { FACTIONS, FACTION, MODULE, SHIP, COMMODITY } from '../content/tables';
import { clamp } from '../core/util';
import { galaxy } from '../sim/game/galaxy';
import { livingDefaults, MAX_FLEET, WING_ORDERS, NEWS_CAP, Wingman, NewsItem, WorldEvent, DepthEntry } from '../sim/game/living';
import { Player, Mission, GalaxyDiff, SAVE_VERSION, emptyDiff, cleanName, computeStats } from '../sim/game/state';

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

/**
 * Ordered migrations. MIGRATIONS[i] upgrades a payload of version i+1 to version i+2; a save passes through every
 * migration newer than its version. Each works on the raw object, before validation, and must not assume any field is well formed.
 */
export const MIGRATIONS: ReadonlyArray<(o: Record<string, any>) => Record<string, any>> = [
  /* 1 -> 2 */ o => ({ ...o, v: 2, rescues: 0 }),
  /* 2 -> 3 */ o => ({ ...o, v: 3, diff: { owner: {}, strength: {}, destroyed: [], outposts: [] } }),
  /* 3 -> 4 */ o => ({ ...o, v: 4, ...livingDefaults(Number.isFinite(o.day) ? o.day : 1) }),
];

/** Runs `raw` through every migration newer than its version. Returns null when the version is unknown or a migration throws. */
export function migrateRaw(raw: unknown): Record<string, any> | null {
  if (!isObj(raw) || !Number.isInteger(raw.v) || raw.v < 1 || raw.v > SAVE_VERSION) return null;
  let o: Record<string, any> = raw;
  try { while (o.v < SAVE_VERSION) o = MIGRATIONS[o.v - 1](o); } catch { return null; }
  return o;
}

function cleanDiff(d: unknown): GalaxyDiff {
  const out = emptyDiff(); if (!isObj(d)) return out;
  if (isObj(d.owner)) for (const k in d.owner) if (typeof d.owner[k] === 'string' && FACTION[d.owner[k]]) out.owner[k] = d.owner[k];
  out.strength = numRecord(d.strength);
  if (Array.isArray(d.destroyed)) out.destroyed = d.destroyed.filter((x: unknown) => typeof x === 'string').slice(0, 500);
  if (Array.isArray(d.outposts)) out.outposts = d.outposts.filter((x: any) => isObj(x) && Number.isInteger(x.sys) && typeof x.body === 'string' && typeof x.kind === 'string')
    .map((x: any) => ({ sys: x.sys, body: x.body, kind: x.kind })).slice(0, 100);
  return out;
}

const WING_IDS = /^[\w|:./-]{1,40}$/;
function cleanFleet(v: unknown): Wingman[] {
  if (!Array.isArray(v)) return [];
  const out: Wingman[] = [];
  for (const w of v) {
    if (!isObj(w) || typeof w.id !== 'string' || !WING_IDS.test(w.id) || !SHIP[w.ship] || !FACTION[w.faction]) continue;
    const mods = Array.isArray(w.mods) ? w.mods.filter((m: unknown) => typeof m === 'string' && MODULE[m]) : [];
    if (!mods.length) continue;
    out.push({
      id: w.id, name: cleanName(w.name), portrait: Math.floor(num(w.portrait, 0, 0, 999)), skill: num(w.skill, 1, 1, 10), wage: Math.floor(num(w.wage, 0, 0, 1e6)),
      line: String(w.line ?? '').slice(0, 160), faction: w.faction, ship: w.ship, mods, hull: num(w.hull, 1, 1), xp: num(w.xp, 0, 0), kills: Math.floor(num(w.kills, 0, 0)),
      level: Math.floor(num(w.level, 1, 1, 20)), order: WING_ORDERS.includes(w.order) ? w.order : 'formation', hiredDay: Math.floor(num(w.hiredDay, 1, 1)),
    });
  }
  return out.slice(0, MAX_FLEET);
}
function cleanNews(v: unknown): NewsItem[] {
  if (!Array.isArray(v)) return [];
  const kinds = ['war', 'event', 'law', 'market', 'player'];
  return v.filter((n: any) => isObj(n) && typeof n.text === 'string' && kinds.includes(n.kind) && Number.isFinite(n.day))
    .map((n: any): NewsItem => ({ day: n.day, kind: n.kind, text: n.text.slice(0, 240), ...(Number.isInteger(n.sys) ? { sys: n.sys } : {}) })).slice(0, NEWS_CAP);
}
function cleanWorldEvents(v: unknown, nSys: number): WorldEvent[] {
  if (!Array.isArray(v)) return [];
  const kinds = ['famine', 'war', 'plague', 'boom'];
  return v.filter((e: any) => isObj(e) && typeof e.id === 'string' && kinds.includes(e.kind) && Number.isInteger(e.sys) && e.sys >= 0 && e.sys < nSys && Number.isFinite(e.start) && Number.isFinite(e.until))
    .map((e: any): WorldEvent => ({ id: e.id, kind: e.kind, sys: e.sys, start: e.start, until: e.until })).slice(0, 40);
}
function cleanDepth(v: unknown): Record<string, DepthEntry> {
  const out: Record<string, DepthEntry> = {}; let n = 0;
  if (isObj(v)) for (const k in v) { const e = v[k]; if (isObj(e) && Number.isFinite(e.v) && Number.isFinite(e.day) && n++ < 400) out[k] = { v: e.v, day: e.day }; }
  return out;
}

/**
 * Validates and, where possible, repairs a parsed save. Returns null when it cannot be trusted.
 * A destroyed ship (hull <= 0) is repaired to 25% hull rather than loaded dead.
 */
export function migrateSave(raw: unknown): Player | null {
  const o = migrateRaw(raw); if (!o) return null;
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
    rescues: Math.floor(num(o.rescues, 0, 0)), diff: cleanDiff(o.diff),
    fleet: cleanFleet(o.fleet), bounty: numRecord(o.bounty, k => !!FACTION[k]), news: cleanNews(o.news), worldEvents: cleanWorldEvents(o.worldEvents, nSys),
    depth: cleanDepth(o.depth), lastTick: Math.floor(num(o.lastTick, o.day, 0, 1e7)), insured: o.insured === true, fakeUntil: Math.floor(num(o.fakeUntil, 0, 0, 1e7)),
  };
  for (const k in p.bounty) if (p.bounty[k] <= 0) delete p.bounty[k];
  if (!p.visited.includes(p.sys)) p.visited.push(p.sys);
  return p;
}

