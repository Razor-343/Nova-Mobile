// Developer cheat menu (ISL-142, Addendum E1.4). Every action is a plain function on the Player, so the menu (src/ui/cheatPanel.ts) holds no
// rules and a test can drive each one. The menu is hidden until the version number in Settings is tapped seven times (versionTap); a game
// the menu has changed is marked `dev` in the save and shows a DEV tag in the HUD. Nothing here scans the galaxy: system search is bounded
// whatever the galaxy size (searchSystems).
import { FACTIONS, FACTION, MODULE, MODULES, SHIP, SHIPS, COMMODITY, COMMODITIES, autoFit, ShipDef } from '../../content/tables';
import { CONTACTS } from '../../content/data/exploration';
import { JOB_ITEM, JOB_ITEMS } from '../../content/jobs';
import { EVENTS } from '../../content/events';
import { clamp, hashStr } from '../../core/util';
import { bus } from '../../core/events';
import { P, addCargo, addCredits, computeStats, logLine, rep as repOf, slotsUsed } from './state';
import { allSites, galaxy, systemDetail, updateOrbits } from './galaxy';
import { isScaled, galaxySize, idLimit, isRealShape, linksOf, systemIdOfName, systemName } from './galaxyScale';
import { isReal } from './layout';
import { noteRepChange, MAX_RANK, SKILL_TRACKS, emptyXp, xpForRank } from '../progression';
import { clockState, DAY_MS } from '../clock';
import { syncWorld } from './worldTick';
import { storeAt } from './assets';
import { allChains, story } from './storyContent';
import { forceStart, forceObjective } from './campaign';
import { forceChain } from './chains';
import { injectContact } from './exploration';
import { finish } from './missions';
import { gameDay } from '../clock';
import { DEV_FUEL, DEV_GOD, DEV_REVEAL } from './devFlags';

export interface CheatResult { ok: boolean; msg: string }
const ok = (msg: string): CheatResult => { markDev(); return { ok: true, msg }; };
const no = (msg: string): CheatResult => ({ ok: false, msg });

// ---------------------------------------------------------------- access

let enabled = false;
/** Whether the menu has been unlocked in this browser. The UI persists it (src/ui/cheatPanel.ts); the sim only holds the switch. */
export const cheatsEnabled = (): boolean => enabled;
export function setCheatsEnabled(on: boolean): void { enabled = on; }

/** Taps on the version number must come within this long of each other to count. */
export const TAP_WINDOW_MS = 2000;
/** Taps needed to toggle the menu. */
export const TAPS_NEEDED = 7;
let taps = 0, lastTap = -Infinity;
/** One tap on the version number. Returns how many taps are counted and whether this one toggled the menu. */
export function versionTap(now: number): { count: number; toggled: boolean } {
  taps = now - lastTap <= TAP_WINDOW_MS ? taps + 1 : 1; lastTap = now;
  if (taps < TAPS_NEEDED) return { count: taps, toggled: false };
  taps = 0; enabled = !enabled;
  return { count: TAPS_NEEDED, toggled: true };
}
export function resetTaps(): void { taps = 0; lastTap = -Infinity; }

/** Marks the save as one the developer menu has changed. */
export function markDev(): void { if (P) P.dev = true; }
const gate = (): CheatResult | null => (enabled ? null : no('The developer menu is off.'));
/** A system that can be entered: in range and (at the real-shaped sizes) in a cell that holds systems. Generates at most the one sector. */
const exists = (id: number): boolean => Number.isInteger(id) && id >= 0 && !!galaxy()[id];
const flag = (k: string): boolean => !!P.looted[k];

// ---------------------------------------------------------------- search and catalogue

export interface SystemHit { id: number; name: string }
const MAX_HITS = 12;
/**
 * Systems within `maxJumps` of the pilot, nearest first, at most `limit`: a bounded walk along the lanes at any galaxy size. At the scaled
 * sizes it walks the cheap link layer (ISL-145: gate links cross sector borders, so reading `galaxy()[id]` would build every sector it
 * passes); those links only join lane systems, never dark ones.
 */
function around(maxJumps: number, limit: number): number[] {
  const g = galaxy(), scaled = isScaled(galaxySize()), seen = new Set([P.sys]), out = [P.sys]; const depth = new Map([[P.sys, 0]]);
  const linksAt = (id: number): number[] => (scaled && id < idLimit() ? linksOf(id) : g[id]?.links ?? []);
  for (let i = 0; i < out.length && out.length < limit; i++) {
    const d = depth.get(out[i])!; if (d >= maxJumps) continue;
    for (const l of linksAt(out[i])) if (!seen.has(l) && (scaled || !g[l]?.dark) && out.length < limit) { seen.add(l); depth.set(l, d + 1); out.push(l); }
  }
  return out;
}
const nameOf = (id: number): string => (isScaled(galaxySize()) ? systemName(id) : galaxy()[id].name);

/**
 * Systems matching `query`: a number is a system id; text is a name. At 180 systems every name is checked; up to 10,000 the name table is
 * checked (no systems are generated); above that a whole name is found by undoing the id scramble, and a partial one matches among the
 * systems within a few jumps of the pilot. Empty text lists the pilot's neighbourhood. Bounded work at every galaxy size.
 */
export function searchSystems(query: string, limit = MAX_HITS): SystemHit[] {
  const q = query.trim().toLowerCase(); const out: SystemHit[] = [];
  const add = (id: number): void => { if (out.length < limit && !out.some(h => h.id === id) && exists(id)) out.push({ id, name: nameOf(id) }); };
  if (/^#?\d+$/.test(q)) { add(Number(q.replace('#', ''))); return out; }
  const near = (): void => { for (const id of around(5, 400)) if (!q || nameOf(id).toLowerCase().includes(q)) add(id); };
  if (!q) { near(); return out; }
  const exact = systemIdOfName(q); if (exact !== null) add(exact);
  if (!isScaled(galaxySize())) { for (const s of galaxy()) if (!s.dark && s.name.toLowerCase().includes(q)) add(s.id); }
  else if (!isRealShape(galaxySize())) { for (let id = 0; id < idLimit() && out.length < limit; id++) if (systemName(id).toLowerCase().includes(q)) add(id); }
  else near();
  return out;
}

export interface Entry { id: string; name: string; note?: string }
/** What the menu can offer, as plain lists. */
export function catalogue() {
  return {
    ships: SHIPS.map(s => ({ id: s.id, name: s.name, note: `size ${s.size}` })) as Entry[],
    modules: MODULES.map(m => ({ id: m.id, name: m.name, note: `${m.slot} · size ${m.size}` })) as Entry[],
    commodities: COMMODITIES.map(c => ({ id: c.id, name: c.name })) as Entry[],
    items: JOB_ITEMS.map(i => ({ id: i.id, name: i.name })) as Entry[],
    factions: FACTIONS.map(f => ({ id: f.id, name: f.name })) as Entry[],
    missions: story().campaign.map(m => ({ id: m.id, name: m.title, note: `act ${m.act}` })) as Entry[],
    chains: allChains().map(c => ({ id: c.id, name: c.title, note: c.where })) as Entry[],
    events: EVENTS.map(e => ({ id: e.id, name: e.title, note: e.where })) as Entry[],
    anomalies: CONTACTS.filter(c => c.kind === 'anomaly').map(c => ({ id: c.id, name: c.name })) as Entry[],
  };
}
/** Bodies of the system the pilot is in, for the teleport list. */
export const bodiesHere = (sys = P.sys): Entry[] => systemDetail(sys).bodies.map(b => ({ id: b.id, name: b.name || b.sub || b.kind, note: b.kind + (b.sites.length ? ` · ${b.sites.map(s => s.name).join(', ')}` : '') }));

// ---------------------------------------------------------------- travel

export interface Destination { sys: number; /** a body id in that system */ body?: string; /** a coordinate: from the star in the real layout, absolute in the legacy one */ x?: number; z?: number }
const PARK_GU = 60;
/**
 * Moves the pilot to a system and, optionally, beside a body or to a coordinate in it. Sets the state only: the caller reloads the
 * world (`World.load`) so the scene catches up. A trip or deep-space drift in progress is dropped.
 */
export function teleport(d: Destination): CheatResult {
  const g = gate(); if (g) return g;
  if (!Number.isInteger(d.sys) || !exists(d.sys)) return no('No such system.');
  const det = systemDetail(d.sys);
  let pos: { x: number; z: number } | null = null, frame: string | undefined;
  if (d.body !== undefined) {
    const b = det.bodies.find(x => x.id === d.body); if (!b) return no('No such body in that system.');
    if (isReal()) { frame = b.id; pos = { x: b.radius + PARK_GU, z: 0 }; }
    else { updateOrbits(det, P.clock); pos = { x: b.x + b.radius + PARK_GU, z: b.z }; }
  } else if (d.x !== undefined && d.z !== undefined) {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.z)) return no('Bad coordinate.');
    if (isReal()) { frame = det.bodies[0].id; pos = { x: d.x, z: d.z }; } else pos = { x: d.x, z: d.z };
  }
  delete P.trip; delete P.deep;
  P.sys = d.sys; P.routeTo = null; P.pos = pos; if (frame) P.frame = frame; else delete P.frame;
  if (!P.visited.includes(d.sys)) P.visited.push(d.sys);
  syncWorld(); bus.emit('jumpArrived', { systemId: d.sys });
  return ok(`Teleported to ${nameOf(d.sys)}${d.body ? `, ${det.bodies.find(x => x.id === d.body)!.name}` : pos ? ` (${Math.round(pos.x)}, ${Math.round(pos.z)})` : ''}.`);
}

// ---------------------------------------------------------------- purse, hull, modules

export function setCredits(n: number): CheatResult {
  const g = gate(); if (g) return g;
  if (!Number.isFinite(n)) return no('Not a number.');
  const v = Math.floor(clamp(n, 0, 1e12)); addCredits(v - P.credits);
  return ok(`Credits set to ${v.toLocaleString()}.`);
}

/** Fits the modules of the old hull that the new one can carry (size and slot counts, power permitting); a stock fit when none do. */
function refit(def: ShipDef, mods: string[]): string[] {
  const kept: string[] = [], used = { W: 0, T: 0, D: 0, C: 0, U: 0 };
  for (const id of mods) { const m = MODULE[id]; if (m && m.size <= def.size && used[m.slot] < def.slots[m.slot]) { kept.push(id); used[m.slot]++; } }
  return kept.length && computeStats(def, kept).powerFree >= 0 ? kept : autoFit(def, 9, hashStr(def.id));
}
/** Switches to any hull, for free. Fittings that still suit it stay; hull and fuel are filled. */
export function setHull(id: string): CheatResult {
  const g = gate(); if (g) return g;
  const def = SHIP[id]; if (!def) return no('Unknown hull.');
  P.ship = id; P.mods = refit(def, P.mods); P.insured = false;
  const st = computeStats(def, P.mods); P.hull = st.hullMax; P.fuel = st.fuelMax;
  logLine(`Switched to a ${def.name} (developer menu)`);
  return ok(`Now flying a ${def.name}.`);
}

/**
 * Installs any module, ignoring size, power and price. It takes a free slot of its kind; with none free it replaces the module at
 * `replace` (an index into the fitted list), or else the last fitted module of the same kind.
 */
export function installAnyModule(id: string, replace?: number): CheatResult {
  const g = gate(); if (g) return g;
  const m = MODULE[id]; if (!m) return no('Unknown module.');
  const def = SHIP[P.ship];
  if (replace !== undefined) {
    if (!Number.isInteger(replace) || replace < 0 || replace >= P.mods.length) return no('No such slot.');
    P.mods[replace] = id;
  } else if (slotsUsed(P.mods)[m.slot] < def.slots[m.slot]) P.mods.push(id);
  else {
    let at = -1; P.mods.forEach((x, i) => { if (MODULE[x]?.slot === m.slot) at = i; });
    if (at < 0) return no(`${def.name} has no ${m.slot} slot.`);
    P.mods[at] = id;
  }
  const st = computeStats(def, P.mods); P.hull = Math.min(P.hull, st.hullMax); P.fuel = Math.min(P.fuel, st.fuelMax);
  return ok(`Installed ${m.name}.`);
}

// ---------------------------------------------------------------- goods

/** Adds a commodity to the hold (as much as fits) or, with a site id, to the storage there (no limit). */
export function addCommodity(id: string, qty: number, where: 'hold' | string = 'hold'): CheatResult {
  const g = gate(); if (g) return g;
  if (!COMMODITY[id]) return no('Unknown commodity.');
  const n = Math.floor(qty); if (!(n > 0) || n > 1e6) return no('Quantity must be 1 to 1,000,000.');
  if (where === 'hold') { const got = addCargo(id, n); return got > 0 ? ok(`Added ${got} t ${COMMODITY[id].name} to the hold${got < n ? ' (hold full)' : ''}.`) : no('The hold is full.'); }
  if (!allSites(P.sys).some(s => s.id === where)) return no('No such site here.');
  const c = storeAt(where).cargo; c[id] = (c[id] || 0) + n;
  return ok(`Stored ${n} t ${COMMODITY[id].name}.`);
}
/** Adds a fabricated item (content/jobs.ts) to the pilot's stock. */
export function addItem(id: string, qty: number): CheatResult {
  const g = gate(); if (g) return g;
  if (!JOB_ITEM[id]) return no('Unknown item.');
  const n = Math.floor(qty); if (!(n > 0) || n > 1e6) return no('Quantity must be 1 to 1,000,000.');
  P.jobs.stock[id] = (P.jobs.stock[id] || 0) + n;
  return ok(`Added ${n} × ${JOB_ITEM[id].name}.`);
}
/** Puts a module in the storage at a site of the current system. */
export function addModuleToStorage(id: string, siteId: string): CheatResult {
  const g = gate(); if (g) return g;
  if (!MODULE[id]) return no('Unknown module.');
  if (!allSites(P.sys).some(s => s.id === siteId)) return no('No such site here.');
  storeAt(siteId).mods.push(id);
  return ok(`Stored ${MODULE[id].name}.`);
}

// ---------------------------------------------------------------- standing, rank, crew

export function setRep(faction: string, value: number): CheatResult {
  const g = gate(); if (g) return g;
  if (!FACTION[faction]) return no('Unknown faction.');
  if (!Number.isFinite(value)) return no('Not a number.');
  const before = repOf(faction); P.rep[faction] = clamp(Math.round(value), -100, 100);
  bus.emit('repChanged', { faction, delta: P.rep[faction] - before }); noteRepChange(faction, before, P.rep[faction]);
  return ok(`${FACTION[faction].name} standing set to ${P.rep[faction]}.`);
}
/** Sets pilot rank (1..MAX_RANK) by spreading exactly that rank's experience across the skill tracks. */
export function setRank(rank: number): CheatResult {
  const g = gate(); if (g) return g;
  if (!Number.isInteger(rank) || rank < 1 || rank > MAX_RANK) return no(`Rank must be 1 to ${MAX_RANK}.`);
  const xp = emptyXp(), each = Math.ceil(xpForRank(rank) / SKILL_TRACKS.length);
  for (const t of SKILL_TRACKS) xp[t] = each;
  P.xp = xp;
  return ok(`Pilot rank set to ${rank}.`);
}
/** Sets the skill (1..10) of one crew member, or of all of them. */
export function setCrewLevel(level: number, crewId?: string): CheatResult {
  const g = gate(); if (g) return g;
  if (!Number.isInteger(level) || level < 1 || level > 10) return no('Crew level must be 1 to 10.');
  const who = P.assets.crew.filter(c => !crewId || c.id === crewId);
  if (!who.length) return no(crewId ? 'No such crew member.' : 'You have no crew.');
  for (const c of who) c.skill = level;
  return ok(`Crew level set to ${level} for ${who.length}.`);
}

// ---------------------------------------------------------------- the clock, the map, toggles

/** Moves the galaxy clock forward by `hours` galaxy hours (up to ten galaxy years), then lets the world catch up. */
export function advanceClock(hours: number): CheatResult {
  const g = gate(); if (g) return g;
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 3650) return no('Hours must be above 0 and at most 87,600.');
  clockState().epoch -= hours / 24 * DAY_MS; syncWorld();
  return ok(`Advanced ${hours} h. It is day ${gameDay()}.`);
}
const toggle = (key: string, on: boolean | undefined, label: string): CheatResult => {
  const want = on ?? !flag(key); if (want) P.looted[key] = 1; else delete P.looted[key];
  return ok(`${label} ${want ? 'on' : 'off'}.`);
};
/** Shows the whole galaxy map as explored (a flag; nothing is generated). */
export function revealMap(on?: boolean): CheatResult { return gate() ?? toggle(DEV_REVEAL, on, 'Map revealed:'); }
export function setInvulnerable(on?: boolean): CheatResult { return gate() ?? toggle(DEV_GOD, on, 'Invulnerability'); }
export function setInfiniteFuel(on?: boolean): CheatResult {
  const r = gate() ?? toggle(DEV_FUEL, on, 'Infinite fuel');
  if (r.ok && flag(DEV_FUEL)) P.fuel = computeStats(SHIP[P.ship], P.mods).fuelMax;
  return r;
}

// ---------------------------------------------------------------- story

/** Puts a campaign mission in progress whatever its act, order or requirements. */
export function startCampaignMission(id: string): CheatResult {
  const g = gate(); if (g) return g;
  const why = forceStart(id); return why ? no(why) : ok('Mission started.');
}
/** Begins an event chain at its first step. The menu then shows it (ui/panels playCheatChain). */
export function startChainNow(id: string): CheatResult {
  const g = gate(); if (g) return g;
  return forceChain(id) ? ok('Chain started.') : no('Unknown chain.');
}
/** Completes the current objective: the first running campaign mission's, else the first contract (paid at once). */
export function completeObjective(): CheatResult {
  const g = gate(); if (g) return g;
  const t = forceObjective(); if (t) return ok(`Objective met: ${t}. Report back.`);
  const m = P.missions[0]; if (!m) return no('No mission is running.');
  if (m.deadline < gameDay()) m.deadline = gameDay() + 1;
  return ok(finish(m));
}
/** Starts an anomaly: places a fresh one of that kind in the pilot's current system (no search, so it works anywhere, including dark
 *  systems and at every galaxy size, and replays one already investigated), marks it detected so it shows on the scanner. */
export function startAnomaly(defId: string): CheatResult {
  const g = gate(); if (g) return g;
  const id = injectContact(P.sys, defId); if (!id) return no('Unknown anomaly.');
  P.looted['xp:seen:' + id] = 1;
  return ok(`Anomaly ${id} placed in ${galaxy()[P.sys]?.name ?? 'this system'} and on the scanner.`);
}
