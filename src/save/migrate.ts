// Validation and ordered migrations for saved games.
import { FACTIONS, FACTION, MODULE, SHIP, COMMODITY } from '../content/tables';
import { clamp } from '../core/util';
import { galaxy } from '../sim/game/galaxy';
import { Player, Mission, GalaxyDiff, SAVE_VERSION, emptyDiff, cleanName, computeStats, newTut, TutProgress } from '../sim/game/state';
import { SKILL_TRACKS, REP_TIERS, estimateXp, emptyXp } from '../sim/progression';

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
  if (out.minRank !== undefined && !(Number.isInteger(out.minRank) && out.minRank >= 1)) delete out.minRank;
  if (out.exclusive !== undefined && !REP_TIERS.includes(out.exclusive)) delete out.exclusive;
  return out;
}

/**
 * Ordered migrations. MIGRATIONS[i] upgrades a payload of version i+1 to version i+2; a save passes through every
 * migration newer than its version. Each works on the raw object, before validation, and must not assume any field is well formed.
 */
export const MIGRATIONS: ReadonlyArray<(o: Record<string, any>) => Record<string, any>> = [
  /* 1 -> 2 */ o => ({ ...o, v: 2, rescues: 0 }),
  /* 2 -> 3 */ o => ({ ...o, v: 3, diff: { owner: {}, strength: {}, destroyed: [], outposts: [] } }),
  /* 3 -> 4 */ o => ({ ...o, v: 4, tut: newTut(true) }), // saves that predate the tutorial never get it
  /* 4 -> 5 */ o => ({ ...o, v: 5, ...progressionDefaults(o) }),
];

/**
 * Progression fields (ISL-24a) for a save that predates them: XP estimated from its record so a veteran keeps a fitting rank.
 * Self-contained so it can be renumbered when stacked on another branch's migration; fields already present are kept.
 */
export function progressionDefaults(o: Record<string, any>): { xp: unknown; paid: unknown } {
  return { xp: isObj(o.xp) ? o.xp : estimateXp(o), paid: isObj(o.paid) ? o.paid : {} };
}

/** Runs `raw` through every migration newer than its version. Returns null when the version is unknown or a migration throws. */
export function migrateRaw(raw: unknown): Record<string, any> | null {
  if (!isObj(raw) || !Number.isInteger(raw.v) || raw.v < 1 || raw.v > SAVE_VERSION) return null;
  let o: Record<string, any> = raw;
  try { while (o.v < SAVE_VERSION) o = MIGRATIONS[o.v - 1](o); } catch { return null; }
  return o;
}

function cleanTut(t: unknown): TutProgress {
  const d = newTut(true); if (!isObj(t)) return d;
  const strs = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === 'string').slice(0, max) : []);
  const nSys = galaxy().length;
  const m = t.mentor;
  const mentor = isObj(m) && typeof m.name === 'string' && typeof m.site === 'string' && Number.isInteger(m.sys) && m.sys >= 0 && m.sys < nSys
    ? { name: cleanName(m.name), sys: m.sys as number, site: m.site, seed: Math.floor(num(m.seed, 0, 0, 4294967295)) } : null;
  const l = t.loan;
  const loan = isObj(l) && typeof l.ship === 'string' && SHIP[l.ship] && typeof l.missionId === 'string'
    ? { ship: l.ship, mods: strs(l.mods, 40).filter(x => !!MODULE[x]), missionId: l.missionId } : null;
  return {
    step: typeof t.step === 'string' && t.step.length < 24 ? t.step : 'done', skipped: t.skipped === true, tips: t.tips !== false, seen: strs(t.seen, 60),
    mentor, first: typeof t.first === 'string' ? t.first : null,
    intro: (Array.isArray(t.intro) ? t.intro : []).map(cleanMission).filter((x: Mission | null): x is Mission => !!x).slice(0, 3),
    picked: typeof t.picked === 'string' ? t.picked : null, loan: loan && loan.mods.length ? loan : null,
  };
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

function cleanXp(v: unknown): Player['xp'] {
  const out = emptyXp(); if (!isObj(v)) return out;
  for (const t of SKILL_TRACKS) out[t] = num(v[t], 0, 0, 1e9);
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
    rescues: Math.floor(num(o.rescues, 0, 0)), diff: cleanDiff(o.diff), tut: cleanTut(o.tut),
    xp: cleanXp(o.xp), paid: numRecord(o.paid, k => !!cargo[k]),
  };
  for (const k in p.paid) p.paid[k] = Math.max(0, p.paid[k]);
  if (!p.visited.includes(p.sys)) p.visited.push(p.sys);
  return p;
}

