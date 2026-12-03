// Validation and ordered migrations for saved games.
import { FACTIONS, FACTION, MODULE, SHIP, COMMODITY } from '../content/tables';
import { clamp } from '../core/util';
import { galaxy } from '../sim/game/galaxy';
import { livingDefaults, MAX_FLEET, WING_ORDERS, NEWS_CAP, Wingman, NewsItem, WorldEvent, DepthEntry } from '../sim/game/living';
import { ClockState, newClock, dayAt, wallNow } from '../sim/clock';
import { Player, Mission, GenInfo, GalaxyDiff, SAVE_VERSION, emptyDiff, cleanName, computeStats, newTut, TutProgress, P, setPlayer } from '../sim/game/state';
import { AssetsState, assetsDefaults, emptyStore, StationStore, OwnedShip, CrewMember, FleetJob, FLAGSHIP, JOB_ROLES, PropertyLot, Placement } from '../sim/game/holdings';
import { BasesState, Holding, HoldingOrbit, BaseModuleState, basesDefaults, tidyHoldingName } from '../sim/game/baseTypes';
import { PATROL } from '../content/data/patrol';
import { BASE_MODULE, BASE_LIMITS } from '../content/data/bases';
import { GATE, isGateModule } from '../content/data/gateways';
import { GatesState, Gate, GateAccess, gatesDefaults, newGate, openAccess } from '../sim/game/gateTypes';
import { JOB_ITEM, JOB_RECIPE, JOB_RULES } from '../content/jobs';
import { JobsState, JobEntry, jobsDefaults, emptyPaid } from '../sim/jobs';
import { PROPERTY, PROPERTY_KINDS, type PropertyKind } from '../content/data/volumes';
import { CREW_ROLES, CREW_TRAITS, FLEET_LIMITS } from '../content/data/crew';
import { SKILL_TRACKS, REP_TIERS, estimateXp, emptyXp, escortCeiling } from '../sim/progression';
import { storyDefaults, emptyRivalMemory, MISSION_STATUSES, StoryState, ObjectiveProgress, ChainProgress } from '../sim/game/storyState';
import { grantStartCodex } from '../sim/game/codex';
import { systemExists } from '../sim/game/darkSystems';
import { placeOf, type PlaceRef, type Trip, type TripContact, type SurveyState, type Probe } from '../sim/game/interstellar';
import { CONTACT, type ContactKind } from '../content/data/interstellar';
import { repairObjectives } from '../sim/game/campaign';
import { ENDINGS, PATRON_FACTIONS } from '../content/schema';
import type { RivalMemory } from '../content/schema';
import { archetype, twistOf, complication, arcTheme, type GenStep, type ArcState } from '../content/gen/missions';
import { ARC_LIMITS, REWARD } from '../content/data/missionGen';
import { setStep } from '../sim/game/missionGen';

/** Runs `f` with `p` as the active player (codex helpers act on state.P), then restores the previous one. */
function withPlayer(p: Player, f: () => void): void { const prev = P; setPlayer(p); try { f(); } finally { if (prev) setPlayer(prev); } }
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const numRecord = (v: unknown, keep: (k: string) => boolean = () => true): Record<string, number> => {
  const out: Record<string, number> = {};
  if (isObj(v)) for (const k in v) if (keep(k) && typeof v[k] === 'number' && Number.isFinite(v[k])) out[k] = v[k];
  return out;
};
const MISSION_TYPES = ['delivery', 'passenger', 'bounty', 'mining', 'survey', 'smuggle', 'gen'];

const GEN_KINDS = ['dock', 'carry', 'bring', 'pax', 'scan', 'kill'];
const GEN_FX = ['deliveryPay', 'paxPay', 'bounty', 'miningPay', 'surveyPay'];
const safeText = (v: unknown, max: number): string => String(v ?? '').replace(/[<>&"`]/g, '').slice(0, max);
/** A generated contract's objective record (ISL-144). Anything the sim dereferences is checked; a bad record drops the whole contract. */
function cleanGen(g: unknown): GenInfo | null {
  if (!isObj(g) || !archetype(g.a) || !twistOf(g.tw) || !Array.isArray(g.steps) || g.steps.length < 1 || g.steps.length > 4) return null;
  if (!Number.isInteger(g.at) || g.at < 0 || g.at >= g.steps.length || !SKILL_TRACKS.includes(g.trk) || !GEN_FX.includes(g.fx)) return null;
  const steps: GenStep[] = [];
  for (const s of g.steps) {
    if (!isObj(s) || !GEN_KINDS.includes(s.k) || !Number.isInteger(s.sys) || s.sys < 0 || !systemExists(s.sys)) return null;
    const st: GenStep = { k: s.k, sys: s.sys, sysName: safeText(s.sysName, 60), place: safeText(s.place, 80), txt: safeText(s.txt, 200) };
    if (['dock', 'carry', 'pax', 'bring'].includes(s.k)) { if (typeof s.site !== 'string' || !s.site) return null; st.site = safeText(s.site, 40); }
    if (s.k === 'scan') { if (typeof s.body !== 'string' || !s.body) return null; st.body = safeText(s.body, 40); }
    if (s.k === 'carry' || s.k === 'bring') { if (!isObj(s.cargo) || !COMMODITY[s.cargo.id] || !(s.cargo.qty > 0) || !Number.isFinite(s.cargo.qty)) return null; st.cargo = { id: s.cargo.id, qty: Math.floor(s.cargo.qty) }; }
    if (s.k === 'pax') { if (!(Number.isFinite(s.pax) && s.pax > 0)) return null; st.pax = Math.floor(s.pax); }
    if (s.k === 'kill') { if (!SHIP[s.ship] || typeof s.target !== 'string') return null; st.ship = s.ship; st.target = safeText(s.target, 60); if (Number.isFinite(s.escorts)) st.escorts = clamp(Math.floor(s.escorts), 0, 5); }
    steps.push(st);
  }
  const out: GenInfo = { a: g.a, c: (Array.isArray(g.c) ? g.c : []).filter((x: unknown) => typeof x === 'string' && !!complication(x as string)).slice(0, 4), tw: g.tw, at: g.at, steps, patron: safeText(g.patron, 60), role: safeText(g.role, 40), trk: g.trk, fx: g.fx };
  if (isObj(g.arc) && typeof g.arc.id === 'string' && arcTheme(g.arc.th) && Number.isInteger(g.arc.n) && Number.isInteger(g.arc.of) && g.arc.n >= 1 && g.arc.of >= g.arc.n && g.arc.of <= 10) out.arc = { id: safeText(g.arc.id, 40), th: g.arc.th, n: g.arc.n, of: g.arc.of };
  return out;
}
/** Arcs in progress (ISL-144, v13): small records, at most ARC_LIMITS.maxActive. */
function cleanArcs(v: unknown): ArcState[] {
  const out: ArcState[] = [];
  for (const a of Array.isArray(v) ? v : []) {
    if (!isObj(a) || typeof a.id !== 'string' || !arcTheme(a.th) || !Number.isInteger(a.n) || !Number.isInteger(a.of) || a.n < 1 || a.n >= a.of || a.of > 10) continue;
    if (!Number.isInteger(a.sys) || !systemExists(a.sys) || typeof a.site !== 'string' || !FACTION[a.f] || !Number.isFinite(a.d)) continue;
    out.push({ id: safeText(a.id, 40), th: a.th, n: a.n, of: a.of, sys: a.sys, site: safeText(a.site, 40), f: a.f, d: Math.floor(a.d) });
    if (out.length >= ARC_LIMITS.maxActive) break;
  }
  return out;
}

function cleanMission(m: unknown): Mission | null {
  if (!isObj(m) || typeof m.id !== 'string' || !MISSION_TYPES.includes(m.type)) return null;
  if (m.type === 'gen') {
    const gen = cleanGen(m.gen);
    if (!gen || !Number.isFinite(m.reward) || !Number.isFinite(m.deadline) || !FACTION[m.faction]) return null;
    const out: Mission = { id: safeText(m.id, 80), type: 'gen', title: safeText(m.title, 120), desc: safeText(m.desc, 600), faction: m.faction, reward: Math.max(0, Math.min(REWARD.cap, Math.floor(m.reward))), deadline: m.deadline, destSys: gen.steps[gen.at].sys, destName: '', gen };
    if (Number.isInteger(m.minRank) && m.minRank >= 1) out.minRank = m.minRank;
    setStep(out, gen.at);
    return out;
  }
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
/**
 * v8 -> v9 (ISL-65): a saved day counter becomes a clock anchor. The save resumes on the same galaxy day it left, at the start of that day,
 * as if the old game had been paused while closed: the old counter has no wall time to catch up from.
 */
export const clockFromDay = (day: unknown): ClockState => newClock(Number.isFinite(day) ? Math.min(1e7, Math.max(1, Math.floor(day as number))) : 1);
/** A v9 clock anchor, repaired: non-finite or future-dated values fall back to the current moment (a device clock set back refunds nothing). */
export function cleanClock(v: unknown, lastTick?: unknown): ClockState {
  const now = wallNow();
  if (!isObj(v) || !Number.isFinite(v.epoch) || !Number.isFinite(v.seen)) return clockFromDay(lastTick);
  return { epoch: Math.min(now, v.epoch), seen: Math.min(now, v.seen) };
}
const dayOfClock = (c: ClockState): number => dayAt(c.epoch, c.seen);

export const MIGRATIONS: ReadonlyArray<(o: Record<string, any>) => Record<string, any>> = [
  /* 1 -> 2 */ o => ({ ...o, v: 2, rescues: 0 }),
  /* 2 -> 3 */ o => ({ ...o, v: 3, diff: { owner: {}, strength: {}, destroyed: [], outposts: [] } }),
  /* 3 -> 4 */ o => ({ ...o, v: 4, tut: newTut(true) }), // saves that predate the tutorial never get it
  /* 4 -> 5 */ o => ({ ...o, v: 5, ...progressionDefaults(o) }),
  /* 5 -> 6 */ o => ({ ...o, v: 6, ...livingDefaults(Number.isFinite(o.day) ? o.day : 1) }),
  /* 6 -> 7 */ o => ({ ...o, v: 7, story: storyDefaults() }), // M5 story state (ISL-50); start codex entries are granted on load
  /* 7 -> 8 */ o => ({ ...o, v: 8, assets: isObj(o.assets) ? o.assets : assetsDefaults(Number.isFinite(o.day) ? o.day : 1) }), // storage, owned ships, crews (ISL-55)
  /* 8 -> 9 */ o => ({ ...o, v: 9, gclock: o.gclock ?? clockFromDay(o.day) }), // the day counter becomes a wall-clock anchor (ISL-65)
  /* 9 -> 10 */ o => ({ ...o, v: 10, bases: isObj(o.bases) ? o.bases : basesDefaults(dayOfClock(isObj(o.gclock) ? o.gclock as ClockState : clockFromDay(o.day))) }), // outposts and stations (ISL-27)
  /* 10 -> 11 */ o => ({ ...o, v: 11, jobs: isObj(o.jobs) ? o.jobs : jobsDefaults() }), // industry jobs (ISL-66)
  /* 11 -> 12 */ o => ({ ...o, v: 12, dev: o.dev === true }), // developer-menu mark (ISL-142)
  /* 12 -> 13 */ o => ({ ...o, v: 13, assets: storageByVolume(o.assets) }), // storage by volume, no time fees (ISL-148)
  /* 13 -> 14 */ o => ({ ...o, v: 14, arcs: Array.isArray(o.arcs) ? o.arcs : [] }), // generated-mission arcs (ISL-144)
  /* 14 -> 15 */ o => ({ ...o, v: 15, formed: false }), // ISL-145: the game keeps its stars (and body ids); its lanes become the Antecedent gate network
  /* 15 -> 16 */ o => ({ ...o, v: 16 }), // ISL-147: an orbit holding may carry `at`, its placed orbit; claims from before have none and keep their seeded orbit (in place)
];

/**
 * v12 -> v13 (ISL-148): storage is measured in cubic metres and nothing accrues by time any more. Goods the old rules had impounded
 * for unpaid rent go back into the store, rent owed and unpaid-day counters are dropped, and ships held in an impound are freed:
 * no item is lost. Capacity itself is derived from content (free 1,000 m3 plus any lots), so there is nothing else to convert; a store
 * that is over the new capacity keeps everything and simply cannot take more until the player buys property.
 */
export function storageByVolume(assets: unknown): unknown {
  if (!isObj(assets)) return assets;
  const storage: Record<string, unknown> = {};
  if (isObj(assets.storage)) for (const k of Object.keys(assets.storage)) {
    const e = assets.storage[k]; if (!isObj(e)) continue;
    const mods: unknown[] = Array.isArray(e.mods) ? e.mods.slice() : [], cargo: Record<string, number> = numRecord(e.cargo);
    if (isObj(e.impound)) {
      if (Array.isArray(e.impound.mods)) mods.push(...e.impound.mods);
      const ic = numRecord(e.impound.cargo); for (const c in ic) cargo[c] = (cargo[c] || 0) + ic[c];
    }
    storage[k] = { mods, cargo, lots: [], place: {} };
  }
  const ships = Array.isArray(assets.ships) ? assets.ships.map((s: unknown) => (isObj(s) ? { ...s, impounded: false } : s)) : assets.ships;
  return { ...assets, storage, ships };
}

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

// ISL-64: the interstellar fields are optional (no version bump); anything unreadable is dropped, never trusted.
const PLACE_ID = /^[\w:.|-]{1,60}$/;
function cleanPlace(v: unknown): PlaceRef | null {
  if (!isObj(v)) return null;
  const ref: PlaceRef | null = v.k === 'sys' && Number.isInteger(v.id) ? { k: 'sys', id: v.id } : v.k === 'deep' && typeof v.id === 'string' && PLACE_ID.test(v.id) ? { k: 'deep', id: v.id } : null;
  return ref && placeOf(ref) ? ref : null;
}
function cleanTripContact(c: unknown): TripContact | null {
  if (!isObj(c) || typeof c.id !== 'string' || !PLACE_ID.test(c.id) || typeof c.kind !== 'string' || !CONTACT[c.kind as ContactKind]) return null;
  return { id: c.id, kind: c.kind as ContactKind, name: String(c.name ?? '').slice(0, 80), at: num(c.at, 0, 0, 1e13), ly: num(c.ly, 0, 0, 1e5), off: num(c.off, 0, 0, 1e3), seed: Math.floor(num(c.seed, 1, 0, 2 ** 32)), done: c.done === true, ...(c.opt === true ? { opt: true } : {}) };
}
function cleanTrip(t: unknown, now: number): Trip | null {
  if (!isObj(t) || (t.mode !== 'sublight' && t.mode !== 'supercruise')) return null;
  const from = cleanPlace(t.from), to = cleanPlace(t.to); if (!from || !to || !Number.isFinite(t.start) || !(t.travelMs > 0)) return null;
  const contacts = (Array.isArray(t.contacts) ? t.contacts : []).map(cleanTripContact).filter((c: TripContact | null): c is TripContact => !!c).slice(0, 80);
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === 'string' && ID.test(x)).slice(0, 40) : []);
  const hold = isObj(t.hold) && typeof t.hold.id === 'string' && contacts.some(c => c.id === t.hold.id && !c.done) && Number.isFinite(t.hold.since) ? { id: t.hold.id as string, since: Math.min(now, t.hold.since as number) } : null;
  return {
    mode: t.mode, from, to, origin: Number.isInteger(t.origin) && systemExists(t.origin) ? t.origin : 0,
    start: Math.min(now, t.start), travelMs: num(t.travelMs, 1, 1, 1e13), shift: num(t.shift, 0, 0, 1e13),
    ly: num(t.ly, 0, 0, 1e5), shipYears: num(t.shipYears, 0, 0, 1e6), galaxyYears: num(t.galaxyYears, 0, 0, 1e6), peakBeta: num(t.peakBeta, 0, 0, 1),
    legs: Math.floor(num(t.legs, 1, 1, 100)), fuel: num(t.fuel, 0, 0, 1e6), wages: Math.floor(num(t.wages, 0, 0, 1e12)), rations: Math.floor(num(t.rations, 0, 0, 1e6)),
    contacts, hold, seed: Math.floor(num(t.seed, 1, 0, 2 ** 32)), asleep: ids(t.asleep), awake: ids(t.awake),
    sleepers: Math.floor(num(t.sleepers, 0, 0, 1e4)), waking: Math.floor(num(t.waking, 0, 0, 1e4)),
  };
}
function cleanSurvey(v: unknown): SurveyState | undefined {
  if (!isObj(v)) return undefined;
  const probes: Probe[] = (Array.isArray(v.probes) ? v.probes : []).filter((p: any) => isObj(p) && typeof p.id === 'string' && PLACE_ID.test(p.id) && systemExists(p.sys) && Number.isFinite(p.launched) && Number.isFinite(p.ready))
    .map((p: any): Probe => ({ id: p.id, sys: p.sys, launched: p.launched, ready: p.ready, collected: p.collected === true })).slice(0, 12);
  return {
    found: (Array.isArray(v.found) ? v.found : []).filter((x: unknown): x is string => typeof x === 'string' && PLACE_ID.test(x)).slice(-300),
    probes, charted: (Array.isArray(v.charted) ? v.charted : []).filter((n: unknown) => systemExists(n as number)).slice(0, 400), trips: Math.floor(num(v.trips, 0, 0, 1e6)),
  };
}
/** The optional interstellar fields of a save: `trip`, `deep` and `survey`. */
function cleanInterstellar(o: Record<string, any>): Pick<Player, 'trip' | 'deep' | 'survey'> {
  const out: Pick<Player, 'trip' | 'deep' | 'survey'> = {};
  const trip = cleanTrip(o.trip, wallNow()); if (trip) out.trip = trip;
  const survey = cleanSurvey(o.survey); if (survey) out.survey = survey;
  if (!trip && isObj(o.deep) && typeof o.deep.id === 'string' && PLACE_ID.test(o.deep.id) && placeOf({ k: 'deep', id: o.deep.id })) out.deep = { id: o.deep.id };
  return out;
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
  if (isObj(d.patrol)) { const m = numRecord(d.patrol), lim = PATROL.drift.driftMax; for (const k in m) if (Math.abs(m[k]) >= 0.05) (out.patrol ??= {})[k] = Math.max(-lim, Math.min(lim, m[k])); }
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

const STORY_ID = /^[\w.:|~-]{1,64}$/;
const idList = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x: unknown): x is string => typeof x === 'string' && STORY_ID.test(x)))].slice(0, max) : []);
const idRecord = <T>(v: unknown, max: number, clean: (x: unknown) => T | null): Record<string, T> => {
  const out: Record<string, T> = {}; let n = 0;
  if (isObj(v)) for (const k in v) { if (!STORY_ID.test(k) || n >= max) continue; const c = clean(v[k]); if (c !== null) { out[k] = c; n++; } }
  return out;
};
function cleanRival(v: unknown): RivalMemory | null {
  if (!isObj(v)) return null;
  const d = emptyRivalMemory(); const cnt = (x: unknown) => Math.floor(num(x, 0, 0, 1e6));
  return { met: cnt(v.met), spared: cnt(v.spared), fled: cnt(v.fled), robbed: cnt(v.robbed), helped: cnt(v.helped), insulted: cnt(v.insulted),
    killed: v.killed === true, lastSys: Math.floor(num(v.lastSys, d.lastSys, -1, 1e6)), lastDay: Math.floor(num(v.lastDay, 0, 0, 1e7)), grudge: num(v.grudge, 0, -100, 100) };
}
/**
 * The M5 story slice. Anything that is not an object falls back to defaults; inside it, each field is checked on its
 * own and a bad one is reset, so one corrupt entry never costs the rest of the campaign.
 */
function cleanStory(v: unknown, nSys: number): StoryState {
  const d = storyDefaults(); if (!isObj(v)) return d;
  const obj = idRecord<ObjectiveProgress>(v.obj, 64, x => (isObj(x) && Number.isInteger(x.sys) && x.sys >= 0 && x.sys < nSys
    ? { sys: x.sys, site: typeof x.site === 'string' && x.site.length < 40 ? x.site : null, n: Math.floor(num(x.n, 0, 0, 1e6)), met: x.met === true } : null));
  const missions = idRecord(v.missions, 400, x => (MISSION_STATUSES.includes(x as never) ? x as StoryState['missions'][string] : null));
  // An active mission without its objective record cannot progress: put it back on offer.
  for (const k in missions) if (missions[k] === 'active' && !obj[k]) missions[k] = 'offered';
  for (const k in obj) if (missions[k] !== 'active') delete obj[k];
  const t = v.talk;
  const talk = isObj(t) && typeof t.mission === 'string' && STORY_ID.test(t.mission) && (t.phase === 'brief' || t.phase === 'debrief') && typeof t.node === 'string' && STORY_ID.test(t.node)
    ? { mission: t.mission, phase: t.phase as 'brief' | 'debrief', node: t.node } : null;
  return {
    flags: idList(v.flags, 1000), act: [0, 1, 2, 3].includes(v.act) ? v.act : 0,
    patron: typeof v.patron === 'string' && PATRON_FACTIONS.includes(v.patron) ? v.patron : null,
    ending: ENDINGS.includes(v.ending) ? v.ending : null, missions, codex: idList(v.codex, 1000),
    rivals: idRecord(v.rivals, 200, cleanRival),
    chains: idRecord<ChainProgress>(v.chains, 64, x => (isObj(x) && typeof x.step === 'string' && STORY_ID.test(x.step) ? { step: x.step, seed: Math.floor(num(x.seed, 1, 0, 4294967295)) } : null)),
    seen: idList(v.seen, 4000), obj, talk,
  };
}
// ---- assets section (v8)
const ID = /^[\w|:./-]{1,40}$/;
const strList = (v: unknown, keep: (s: string) => boolean, max: number): string[] => (Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === 'string' && keep(x)).slice(0, max) : []);
const goods = (v: unknown): Record<string, number> => {
  const out = numRecord(v, k => !!COMMODITY[k]);
  for (const k in out) { out[k] = Math.floor(out[k]); if (out[k] <= 0) delete out[k]; }
  return out;
};
const siteKnown = (id: unknown, nSys: number): id is string => {
  if (typeof id !== 'string' || !ID.test(id)) return false;
  const s = Number(id.split(':')[0]); return Number.isInteger(s) && s >= 0 && s < nSys;
};
function cleanCrew(v: unknown, nSys: number, shipIds: Set<string>): CrewMember[] {
  if (!Array.isArray(v)) return [];
  const out: CrewMember[] = [], seen = new Set<string>();
  for (const c of v) {
    if (!isObj(c) || typeof c.id !== 'string' || !ID.test(c.id) || seen.has(c.id) || !CREW_ROLES.includes(c.role)) continue;
    const ship = c.ship === FLAGSHIP ? FLAGSHIP : typeof c.ship === 'string' && shipIds.has(c.ship) ? c.ship : null;
    seen.add(c.id);
    out.push({
      id: c.id, name: cleanName(c.name), portrait: Math.floor(num(c.portrait, 0, 0, 999)), role: c.role, skill: Math.floor(num(c.skill, 1, 1, 10)),
      xp: num(c.xp, 0, 0, 1e6), wage: Math.floor(num(c.wage, 0, 0, 1e5)), morale: num(c.morale, 70, 0, 100),
      traits: strList(c.traits, x => CREW_TRAITS.some(t => t.id === x), 3), ship, at: siteKnown(c.at, nSys) ? c.at : '', hiredDay: Math.floor(num(c.hiredDay, 1, 1, 1e7)), unpaid: Math.floor(num(c.unpaid, 0, 0, 10)),
      ...(Number.isFinite(c.dilation) && c.dilation > 0 ? { dilation: num(c.dilation, 0, 0, 1e5) } : {}),
    });
  }
  return out.slice(0, FLEET_LIMITS.crewMax);
}
function cleanJob(j: unknown, nSys: number): FleetJob | null {
  if (!isObj(j) || !JOB_ROLES.includes(j.role) || !Number.isInteger(j.sys) || j.sys < 0 || j.sys >= nSys) return null;
  return {
    role: j.role, sys: j.sys, ...(siteKnown(j.from, nSys) ? { from: j.from } : {}), ...(siteKnown(j.to, nSys) ? { to: j.to } : {}),
    ...(typeof j.commodity === 'string' && COMMODITY[j.commodity] ? { commodity: j.commodity } : {}),
    next: Math.floor(num(j.next, 1, 0, 1e7)), done: Math.floor(num(j.done, 0, 0, 1e7)), earned: Math.floor(num(j.earned, 0, 0, 1e12)), last: String(j.last ?? '').slice(0, 160),
  };
}
const LOT_ID = /^l\d{1,9}$/;
function cleanLots(v: unknown): PropertyLot[] {
  const out: PropertyLot[] = [], seen = new Set<string>();
  if (Array.isArray(v)) for (const l of v) {
    if (!isObj(l) || typeof l.id !== 'string' || !LOT_ID.test(l.id) || seen.has(l.id) || !PROPERTY_KINDS.includes(l.kind)) continue;
    seen.add(l.id); const kind: PropertyKind = l.kind;
    out.push({ id: l.id, kind, m3: PROPERTY[kind].m3, paid: Math.floor(num(l.paid, 0, 0, PROPERTY[kind].m3 * PROPERTY[kind].perM3 * 2.5)) }); // size comes from content, never from the save
    if (out.length >= PROPERTY[kind].maxPerSite * PROPERTY_KINDS.length) break;
  }
  return out;
}
const ITEM_KEY = /^([cms]):([\w-]{1,40})$/;
function cleanPlace2(v: unknown, lots: PropertyLot[], shipIds: Set<string>): Record<string, Placement> {
  const out: Record<string, Placement> = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(v).slice(0, 2000)) {
    const m = ITEM_KEY.exec(k), p = v[k]; if (!m || !isObj(p)) continue;
    if (m[1] === 'c' ? !COMMODITY[m[2]] : m[1] === 'm' ? !MODULE[m[2]] : !shipIds.has(m[2])) continue;
    const lot = typeof p.lot === 'string' && lots.some(l => l.id === p.lot) ? p.lot : null;
    out[k] = { lot, x: num(p.x, 0, -1e5, 1e5), y: num(p.y, 0, -1e5, 1e5), z: num(p.z, 0, -1e5, 1e5), rot: num(p.rot, 0, -360, 360) };
  }
  return out;
}
function cleanAssets(v: unknown, nSys: number, day: number): AssetsState {
  const out = assetsDefaults(day); if (!isObj(v)) return out;
  out.nextId = Math.floor(num(v.nextId, 1, 1, 1e9)); out.jobsDay = Math.floor(num(v.jobsDay, day, 0, 1e7));
  if (isObj(v.digest)) out.digest = { cycles: Math.floor(num(v.digest.cycles, 0, 0, 1e6)), credits: Math.floor(num(v.digest.credits, 0, 0, 1e12)), goods: Math.floor(num(v.digest.goods, 0, 0, 1e9)) };
  const ids = new Set<string>();
  if (Array.isArray(v.ships)) for (const s of v.ships) {
    if (!isObj(s) || typeof s.id !== 'string' || !ID.test(s.id) || ids.has(s.id) || !SHIP[s.ship] || !siteKnown(s.site, nSys) || !Number.isInteger(s.sys) || s.sys < 0 || s.sys >= nSys) continue;
    const mods = strList(s.mods, m => !!MODULE[m], 40); if (!mods.length) continue;
    const st = computeStats(SHIP[s.ship], mods); ids.add(s.id);
    const job = cleanJob(s.job, nSys);
    out.ships.push({
      id: s.id, ship: s.ship, mods, hull: num(s.hull, st.hullMax, 1, st.hullMax), fuel: num(s.fuel, st.fuelMax, 0, st.fuelMax), cargo: goods(s.cargo),
      sys: s.sys, site: s.site, insured: s.insured === true, captain: typeof s.captain === 'string' ? s.captain : null,
      role: job && JOB_ROLES.includes(s.role) ? job.role : null, job: job && JOB_ROLES.includes(s.role) ? job : null, impounded: false,
    });
    if (out.ships.length >= FLEET_LIMITS.ownedMax) break;
  }
  out.crew = cleanCrew(v.crew, nSys, ids);
  const crewIds = new Set(out.crew.map(c => c.id));
  for (const s of out.ships) {
    // A captain must be a crew member aboard this very ship; otherwise the ship goes back to idle.
    const cap = s.captain && out.crew.find(c => c.id === s.captain && c.ship === s.id);
    if (!cap) { s.captain = null; s.role = null; s.job = null; }
  }
  void crewIds;
  if (isObj(v.storage)) for (const k of Object.keys(v.storage)) { // no cap: stored goods are paid for, rent (not deletion) is the limit
    const e = v.storage[k]; if (!siteKnown(k, nSys) || !isObj(e)) continue;
    const st: StationStore = emptyStore();
    st.mods = strList(e.mods, m => !!MODULE[m], Infinity); st.cargo = goods(e.cargo);
    st.lots = cleanLots(e.lots); st.place = cleanPlace2(e.place, st.lots, ids);
    out.storage[k] = st;
  }
  for (const s of out.ships) s.impounded = false; // the impound is retired (ISL-148)
  for (const st of Object.values(out.storage)) for (const l of st.lots) { const n = Number(l.id.slice(1)); if (Number.isInteger(n) && n >= out.nextId) out.nextId = n + 1; }
  return out;
}

// ---- bases section (v9)
function cleanBaseModule(m: unknown): BaseModuleState | null {
  if (!isObj(m) || typeof m.id !== 'string' || !BASE_MODULE[m.id]) return null;
  const d = BASE_MODULE[m.id], built = m.state !== 'building';
  const need: Record<string, number> = built ? {} : numRecord(m.need, k => !!d.materials[k]);
  for (const k in need) { need[k] = Math.min(Math.floor(need[k]), d.materials[k]); if (need[k] <= 0) delete need[k]; }
  return {
    id: m.id as BaseModuleState['id'], level: Math.floor(num(m.level, 1, 1, d.maxLevel)), state: built ? 'built' : 'building', need,
    days: built ? 0 : Math.floor(num(m.days, d.days, 0, d.days)), downUntil: built ? Math.floor(num(m.downUntil, 0, 0, 1e7)) : 0,
  };
}
/** ISL-147: a placed station's orbit. Anything unreadable is dropped, and the station falls back to its seeded orbit. */
function cleanHoldingOrbit(v: unknown): HoldingOrbit | undefined {
  if (!isObj(v) || !Number.isFinite(v.rKm) || !(v.rKm > 0 && v.rKm < 1e13) || !Number.isFinite(v.phase) || !Number.isInteger(v.layer) || Math.abs(v.layer) > 4) return undefined;
  return { rKm: v.rKm, phase: ((v.phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), layer: v.layer };
}
function cleanBases(v: unknown, nSys: number, day: number): BasesState {
  const out = basesDefaults(day); if (!isObj(v)) return out;
  out.nextId = Math.floor(num(v.nextId, 1, 1, 1e9)); out.day = Math.floor(num(v.day, day, 0, 1e7));
  if (isObj(v.ledger)) out.ledger = { spent: Math.floor(num(v.ledger.spent, 0, 0, 1e13)), earned: Math.floor(num(v.ledger.earned, 0, 0, 1e13)) };
  const ids = new Set<string>(), perBody = new Map<string, number>();
  if (Array.isArray(v.list)) for (const h of v.list) {
    if (!isObj(h) || typeof h.id !== 'string' || !ID.test(h.id) || ids.has(h.id) || !Number.isInteger(h.sys) || h.sys < 0 || h.sys >= nSys) continue;
    // The body: `sys:index` on the legacy layout, a structural `sys:p2m1` on the real one (ISL-63).
    const rest = typeof h.body === 'string' && h.body.startsWith(`${h.sys}:`) ? h.body.slice(`${h.sys}:`.length) : '';
    const idx = /^\d+$/.test(rest) ? Number(rest) : NaN;
    if (!(Number.isInteger(idx) ? idx <= 200 : /^[A-Za-z][A-Za-z0-9]{0,15}$/.test(rest))) continue;
    const kind: Holding['kind'] = h.kind === 'station' ? 'station' : 'outpost';
    // ISL-147: at most stationsPerBody stations and outpostsPerBody outposts per body (the oldest are kept).
    const bodyKey = `${h.body}|${kind}`, onBody = perBody.get(bodyKey) ?? 0;
    if (onBody >= (kind === 'station' ? BASE_LIMITS.stationsPerBody : BASE_LIMITS.outpostsPerBody)) continue;
    const cap = kind === 'station' ? BASE_LIMITS.stationModules : BASE_LIMITS.outpostModules;
    const mods: BaseModuleState[] = [];
    if (Array.isArray(h.modules)) for (const m of h.modules) { const c = cleanBaseModule(m); if (c && (kind === 'station' || BASE_MODULE[c.id].where !== 'station') && mods.length < cap) mods.push(c); }
    ids.add(h.id); perBody.set(bodyKey, onBody + 1);
    const mode: Holding['mode'] = h.mode === 'orbit' ? 'orbit' : 'ground', at = mode === 'orbit' ? cleanHoldingOrbit(h.at) : undefined;
    out.list.push({
      id: h.id, name: tidyHoldingName(h.name) || 'Holding', sys: h.sys, body: h.body, mode, ...(at ? { at } : {}), kind, since: Math.floor(num(h.since, 1, 1, 1e7)),
      modules: mods, sell: h.sell !== false, besiegedUntil: Math.floor(num(h.besiegedUntil, 0, 0, 1e7)), raidsHeld: Math.floor(num(h.raidsHeld, 0, 0, 1e6)),
      raidsLost: Math.floor(num(h.raidsLost, 0, 0, 1e6)), last: String(h.last ?? '').replace(/[<>&"'`]/g, '').slice(0, 200),
    });
  }
  // Limits for 1.0: keep the oldest claims if a save holds more than the content allows.
  let st = 0, ou = 0;
  out.list = out.list.filter(h => h.kind === 'station' ? ++st <= BASE_LIMITS.stations : ++ou <= BASE_LIMITS.outposts);
  return out;
}

// ---- gates section (ISL-67, optional: no version bump). Anything unreadable is dropped, never trusted.
function cleanAccess(v: unknown): GateAccess {
  const a = openAccess(); if (!isObj(v)) return a;
  a.toll = Math.floor(num(v.toll, 0, 0, GATE.maxToll)); a.scan = v.scan === true;
  if (isObj(v.standing) && typeof v.standing.faction === 'string' && FACTION[v.standing.faction]) a.standing = { faction: v.standing.faction, min: Math.round(num(v.standing.min, 0, -100, 100)) };
  if (Array.isArray(v.allow)) { const ids = [...new Set(v.allow.filter((f: unknown): f is string => typeof f === 'string' && (f === 'player' || !!FACTION[f])))].slice(0, 20); if (ids.length) a.allow = ids; }
  if (isObj(v.days) && Number.isInteger(v.days.from) && Number.isInteger(v.days.to) && v.days.from >= 0 && v.days.from < GATE.weekDays && v.days.to >= 0 && v.days.to < GATE.weekDays) a.days = { from: v.days.from, to: v.days.to };
  return a;
}
function cleanGates(v: unknown, bases: BasesState, day: number): GatesState | undefined {
  if (!isObj(v)) return undefined;
  const out = gatesDefaults(Math.floor(num(v.day, day, 0, 1e7)));
  if (isObj(v.ledger)) out.ledger = { tolls: Math.floor(num(v.ledger.tolls, 0, 0, 1e13)), fuel: num(v.ledger.fuel, 0, 0, 1e9) };
  const seen = new Set<string>();
  if (Array.isArray(v.list)) for (const g of v.list.slice(0, BASE_LIMITS.stations)) {
    const h = isObj(g) && typeof g.holding === 'string' ? bases.list.find(x => x.id === g.holding) : undefined;
    if (!isObj(g) || !h || seen.has(h.id) || !h.modules.some(m => isGateModule(m.id))) continue;
    seen.add(h.id);
    const n: Gate = newGate(h.id);
    n.access = cleanAccess(g.access); n.licensed = g.licensed === true; n.warned = g.warned === true; n.dark = g.dark === true; if (Number.isFinite(g.paid)) n.paid = Math.max(0, Math.floor(g.paid));
    n.till = Math.floor(num(g.till, 0, 0, 1e12)); n.jumps = Math.floor(num(g.jumps, 0, 0, 1e9));
    if (isObj(g.load)) n.load = { day: Math.floor(num(g.load.day, 0, 0, 1e7)), mass: num(g.load.mass, 0, 0, 1e9) };
    if (isObj(g.cool)) for (const k of Object.keys(g.cool).slice(0, 40)) if (/^[\w:.|-]{1,40}$/.test(k)) n.cool[k] = num(g.cool[k], 0, 0, 1e14);
    n.last = String(g.last ?? '').replace(/[<>&"'`]/g, '').slice(0, 200);
    n.link = typeof g.link === 'string' ? g.link : null;
    out.list.push(n);
  }
  // A link must be to a real gate at another star that links back; anything else is dropped.
  for (const g of out.list) {
    const far = g.link ? out.list.find(x => x.id === g.link) : undefined;
    const a = bases.list.find(x => x.id === g.holding), b = far ? bases.list.find(x => x.id === far.holding) : undefined;
    if (!far || far.link !== g.id || !a || !b || a.sys === b.sys) g.link = null;
  }
  return out;
}

// ---- jobs section (v11)
const HOST = /^(ship:(flag|[\w|:./-]{1,40})|base:[\w|:./-]{1,40})$/;
function cleanJobs(v: unknown): JobsState {
  const out = jobsDefaults(); if (!isObj(v)) return out;
  out.nextId = Math.floor(num(v.nextId, 1, 1, 1e9)); out.collected = Math.floor(num(v.collected, 0, 0, 1e9));
  const stock = numRecord(v.stock, k => !!JOB_ITEM[k]);
  for (const k in stock) { stock[k] = Math.floor(stock[k]); if (stock[k] > 0) out.stock[k] = Math.min(stock[k], 9999); }
  out.known = strList(v.known, k => !!JOB_RECIPE[k]?.locked, 64);
  const ids = new Set<string>();
  if (Array.isArray(v.list)) for (const e of v.list) {
    if (!isObj(e) || typeof e.id !== 'string' || !ID.test(e.id) || ids.has(e.id) || !JOB_RECIPE[e.recipe] || typeof e.host !== 'string' || !HOST.test(e.host)) continue;
    const state: JobEntry['state'] = e.state === 'done' ? 'done' : e.state === 'running' ? 'running' : 'queued';
    const ms = Math.floor(num(e.ms, JOB_RECIPE[e.recipe].ms, 60_000, 1e10));
    const start = state === 'queued' ? 0 : Math.floor(num(e.start, 0, 0, 1e15)), end = state === 'queued' ? 0 : Math.floor(num(e.end, start + ms, start, 1e15));
    const paid = emptyPaid();
    if (isObj(e.paid)) {
      paid.cargo = goods(e.paid.cargo); paid.items = numRecord(e.paid.items, k => !!JOB_ITEM[k]);
      for (const k in paid.items) { paid.items[k] = Math.floor(paid.items[k]); if (paid.items[k] <= 0) delete paid.items[k]; }
      paid.data = Math.floor(num(e.paid.data, 0, 0, 1e12)); paid.credits = Math.floor(num(e.paid.credits, 0, 0, 1e12));
    }
    ids.add(e.id);
    out.list.push({ id: e.id, recipe: e.recipe, kind: JOB_RECIPE[e.recipe].kind, host: e.host, state, start, end, ms, power: Math.floor(num(e.power, JOB_RECIPE[e.recipe].power, 0, 10)), ...(typeof e.target === 'string' && ID.test(e.target) ? { target: e.target } : {}), paid });
    if (out.list.length >= 400) break;
  }
  void JOB_RULES;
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
  if (!systemExists(o.sys)) return null;
  const mods = Array.isArray(o.mods) ? o.mods.filter((m: unknown) => typeof m === 'string' && MODULE[m]) : [];
  if (!mods.length) return null;
  const st = computeStats(def, mods);
  const cargo = numRecord(o.cargo, k => !!COMMODITY[k]);
  for (const k in cargo) { cargo[k] = Math.floor(cargo[k]); if (cargo[k] <= 0) delete cargo[k]; }
  const rep = numRecord(o.rep, k => !!FACTION[k]);
  for (const f of FACTIONS) rep[f.id] = clamp(rep[f.id] ?? f.startRep, -100, 100);
  const hull = num(o.hull, 0);
  const gclock = cleanClock(o.gclock, o.lastTick);
  const p: Player = {
    v: SAVE_VERSION, name: cleanName(o.name), credits: Math.floor(num(o.credits, 0, 0, 1e12)), ship: def.id, mods, cargo,
    hull: hull > 0 ? Math.min(hull, st.hullMax) : Math.ceil(st.hullMax * 0.25), fuel: num(o.fuel, st.fuelMax, 0, st.fuelMax),
    sys: o.sys, rep, missions: (Array.isArray(o.missions) ? o.missions : []).map(cleanMission).filter((m: Mission | null): m is Mission => !!m).slice(0, 8),
    arcs: cleanArcs(o.arcs),
    visited: (Array.isArray(o.visited) ? o.visited : []).filter((n: unknown) => systemExists(n as number)),
    scanned: numRecord(o.scanned), data: num(o.data, 0, 0, 1e12), clock: num(o.clock, 0, 0),
    kills: Math.floor(num(o.kills, 0, 0)),
    pos: isObj(o.pos) && Number.isFinite(o.pos.x) && Number.isFinite(o.pos.z) ? { x: o.pos.x, z: o.pos.z } : null,
    routeTo: Number.isInteger(o.routeTo) && o.routeTo >= 0 && o.routeTo < nSys ? o.routeTo : null,
    depleted: numRecord(o.depleted), looted: numRecord(o.looted), taken: numRecord(o.taken),
    log: (Array.isArray(o.log) ? o.log : []).filter((l: unknown) => typeof l === 'string').slice(0, 40),
    rescues: Math.floor(num(o.rescues, 0, 0)), diff: cleanDiff(o.diff), tut: cleanTut(o.tut),
    xp: cleanXp(o.xp), paid: numRecord(o.paid, k => !!cargo[k]),
    fleet: cleanFleet(o.fleet), bounty: numRecord(o.bounty, k => !!FACTION[k]), news: cleanNews(o.news), worldEvents: cleanWorldEvents(o.worldEvents, nSys),
    depth: cleanDepth(o.depth), lastTick: Math.floor(num(o.lastTick, o.day, 0, 1e7)), insured: o.insured === true, fakeUntil: Math.floor(num(o.fakeUntil, 0, 0, 1e7)),
    story: cleanStory(o.story, nSys), assets: cleanAssets(o.assets, nSys, dayOfClock(gclock)), gclock, bases: cleanBases(o.bases, nSys, dayOfClock(gclock)), jobs: cleanJobs(o.jobs),
    // ISL-63: the layout the game was started on, and the body the real layout measures `pos` from. Absent = legacy.
    ...cleanInterstellar(o),
    formed: o.formed !== false,   // v15 (ISL-145): migrated v14 saves carry false
    ...(o.layout === 'real' ? { layout: 'real' as const, ...(typeof o.frame === 'string' && o.frame.startsWith(`${o.sys}:`) ? { frame: o.frame } : {}) } : {}),
  };
  if (o.dev === true) p.dev = true;
  const gates = cleanGates(o.gates, p.bases, dayOfClock(gclock)); if (gates) p.gates = gates;
  p.fleet = p.fleet.slice(0, escortCeiling(p)); // more escorts than the Command rank allows cannot be legitimate
  for (const k in p.paid) p.paid[k] = Math.max(0, p.paid[k]);
  for (const k in p.bounty) if (p.bounty[k] <= 0) delete p.bounty[k];
  if (!p.visited.includes(p.sys)) p.visited.push(p.sys);
  withPlayer(p, grantStartCodex);
  withPlayer(p, repairObjectives); // ISL-61: expedition objectives from older saves become completable (no version bump)
  return p;
}

