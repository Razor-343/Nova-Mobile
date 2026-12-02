// Industry jobs on ships and stations (ISL-66, Addendum D3). The timing lives in sim/jobs.ts; this file knows the hosts:
//   ship:flag      the ship being flown (its fitted modules, crew aboard and hold)
//   ship:<id>      a parked owned ship with crew aboard (ISL-55)
//   base:<id>      a player outpost or station (ISL-27): running modules are the bays, staff ashore are the crew, its store is the hold
// A host runs as many jobs at once as its bays, its crew and its spare power allow (hostLimits). Inputs are paid when a job is queued
// and handed back if it is cancelled; outputs wait in the finished job until the player collects them. Comms and trade jobs
// need a relay beacon in range, both to queue and to collect (relayAt).
//
// Multiplayer-readiness (D5): the clock is wallNow(); every rule here is a function of (state, now); the UI only formats and calls.
import { COMMODITY, MODULE, SHIP } from '../../content/tables';
import { JOB_ITEM, JOB_KIND_NAME, JOB_RECIPE, JOB_RULES, RELAY, STATION_BAYS, type JobKind, type JobRecipe } from '../../content/jobs';
import { BASE_MODULE } from '../../content/data/bases';
import { FACTION } from '../../content/tables';
import { bus } from '../../core/events';
import { wallNow } from '../clock';
import { JobEntry, JobLimits, emptyPaid, jobMs, settle } from '../jobs';
import { P, addCargo, addCredits, cargoFree, cargoUsed, computeStats, logLine, stats } from './state';
import { FLAGSHIP, CrewMember, crewPower } from './holdings';
import { beforeSale, crewOn, crewWage, storeAt } from './assets';
import { Holding } from './baseTypes';
import { constructionBlock, holdingById, holdingSiteId, powerOf, runStates, staffOf } from './bases';
import { galaxy } from './galaxy';
import { systemOwner } from './war';
import { unlockCodex } from './codex';
import { withinJumps } from './exploration';

export type Result = { ok: boolean; msg: string };
const fail = (msg: string): Result => ({ ok: false, msg });
const ok = (msg: string): Result => ({ ok: true, msg });

export const FLAG_HOST = 'ship:flag';
export const baseHost = (h: Holding): string => `base:${h.id}`;

// ------------------------------------------------------------------ relay beacons

/** Whether a relay beacon reaches `sys`: a settled system's own beacon covers it and its neighbours; a player station's running sensor array reaches further. */
export function relayAt(sys: number): { ok: boolean; by: string } {
  const g = galaxy(); if (!g[sys]) return { ok: false, by: '' };
  const settled = (s: number): boolean => { const o = systemOwner(s); return o !== 'none' && !!FACTION[o] && !FACTION[o].pirate; };
  if (settled(sys)) return { ok: true, by: `${g[sys].name} beacon` };
  for (const n of withinJumps(sys, RELAY.settledJumps)) if (settled(n)) return { ok: true, by: `${g[n].name} beacon` };
  if (P.bases) for (const h of P.bases.list) {
    if (!runStates(h).some(r => r.running && r.mod.id === 'sensor')) continue;
    if (h.sys === sys || withinJumps(h.sys, RELAY.stationJumps).includes(sys)) return { ok: true, by: `${h.name} array` };
  }
  return { ok: false, by: '' };
}

// ------------------------------------------------------------------ hosts

export interface HostView {
  key: string; kind: 'ship' | 'base'; name: string; sys: number;
  crew: CrewMember[]; limits: JobLimits;
  /** Total bays, and the bays (or `true`) each kind of job has here. */
  slots: number; bays: Partial<Record<JobKind, number>>;
  /** Why the host cannot run jobs at all right now, or ''. */
  down: string;
}

function shipHost(key: string, name: string, shipId: string, mods: string[], crew: CrewMember[], sys: number, pilot: boolean): HostView {
  const st = computeStats(SHIP[shipId], mods);
  let workshop = 0;
  for (const id of mods) { const s = MODULE[id]?.s; if (s && (s.refine !== undefined || s.scan || s.probes || s.repair || s.salvage || s.drill)) workshop++; }
  const slots = Math.min(JOB_RULES.shipSlotMax, 1 + workshop);
  const hands = crew.length + (pilot ? 1 : 0);
  const bays: HostView['bays'] = { fabricate: slots, maintain: slots, comms: slots, trade: slots, train: slots };
  if (st.refine >= 0) bays.refine = slots;
  if (st.scan > 0) bays.research = slots;
  return {
    key, kind: 'ship', name, sys, crew, slots, bays, down: hands ? '' : 'No crew aboard',
    limits: { run: Math.min(slots, hands), power: Math.max(0, st.powerFree) + JOB_RULES.shipBasePower, kinds: bays as Record<string, number> },
  };
}
function baseHostView(h: Holding): HostView {
  const bays: HostView['bays'] = {}; let slots = 0;
  for (const r of runStates(h)) {
    if (!r.running) continue;
    const kinds = STATION_BAYS[r.mod.id]; if (!kinds) continue;
    slots += r.mod.level;
    for (const k of kinds) bays[k] = (bays[k] ?? 0) + r.mod.level;
  }
  const crew = staffOf(h).crew, p = powerOf(h);
  return {
    key: baseHost(h), kind: 'base', name: h.name, sys: h.sys, crew, slots, bays,
    down: !slots ? 'No running workshop module' : crew.length ? '' : 'No staff ashore',
    limits: { run: Math.min(slots, crew.length), power: Math.max(0, p.supply - p.draw), kinds: bays as Record<string, number> },
  };
}

/** Every host the player has: the flown ship, parked owned ships with crew, and every holding. */
export function hosts(): HostView[] {
  const out: HostView[] = [shipHost(FLAG_HOST, SHIP[P.ship].name, P.ship, P.mods, crewOn(FLAGSHIP), P.sys, true)];
  for (const s of P.assets.ships) if (!s.job && !s.impounded) out.push(shipHost(`ship:${s.id}`, SHIP[s.ship].name, s.ship, s.mods, crewOn(s.id), s.sys, false));
  for (const h of P.bases?.list ?? []) out.push(baseHostView(h));
  return out;
}
export const hostOf = (key: string): HostView | undefined => hosts().find(h => h.key === key);
/** The flown ship's reach for relay purposes is its system; a parked ship or holding uses its own. */

// ------------------------------------------------------------------ the host's hold

function holdOf(key: string): { cargo: Record<string, number>; room: number } | null {
  if (key === FLAG_HOST) return { cargo: P.cargo, room: cargoFree() };
  if (key.startsWith('ship:')) {
    const s = P.assets.ships.find(x => x.id === key.slice(5)); if (!s) return null;
    let used = 0; for (const k in s.cargo) used += s.cargo[k];
    return { cargo: s.cargo, room: Math.max(0, computeStats(SHIP[s.ship], s.mods).cargo - used) };
  }
  const h = holdingById(key.slice(5)); if (!h) return null;
  return { cargo: storeAt(holdingSiteId(h)).cargo, room: Infinity };
}
const takeCargo = (key: string, id: string, qty: number): void => {
  const hold = holdOf(key)!; hold.cargo[id] = (hold.cargo[id] || 0) - qty; if (hold.cargo[id] <= 0) delete hold.cargo[id];
  if (key === FLAG_HOST) { if (!(P.cargo[id] > 0)) delete P.paid[id]; bus.emit('cargoChanged', {}); }
};
const giveCargo = (key: string, id: string, qty: number): void => {
  const hold = holdOf(key)!;
  if (key === FLAG_HOST) { P.cargo[id] = (P.cargo[id] || 0) + qty; bus.emit('cargoChanged', {}); } else hold.cargo[id] = (hold.cargo[id] || 0) + qty;
};
/** A copy of what a host's hold (or station store) contains, for the commodity chooser. */
export const cargoOf = (key: string): Record<string, number> => ({ ...(holdOf(key)?.cargo ?? {}) });
export const heldOf = (key: string, id: string): number => holdOf(key)?.cargo[id] ?? 0;

// ------------------------------------------------------------------ recipes

export const isKnown = (r: JobRecipe): boolean => !r.locked || P.jobs.known.includes(r.id);
/** Recipes the host can ever run (right kind of host), whether or not they are unlocked yet. */
export const recipesFor = (h: HostView): JobRecipe[] => Object.values(JOB_RECIPE).filter(r => r.where === 'both' || r.where === h.kind.replace('base', 'station'));
/** Why this recipe is not available at all (locked, wrong research), or ''. */
export function recipeBlock(r: JobRecipe): string {
  if (!isKnown(r)) return 'Locked: unlock it with research';
  if (r.needs?.codexAny && !r.needs.codexAny.some(c => P.story.codex.includes(c))) return 'Needs a find in the codex (investigate an anomaly or fly a void storm)';
  return '';
}

/** Crew bonus (a fraction of extra speed) a host's crew give a recipe. Training takes its bonus from instructors of the trainee's own role. */
export function crewBonus(h: HostView, r: JobRecipe, target?: string): number {
  if (r.kind === 'train') {
    const t = P.assets.crew.find(c => c.id === target); if (!t) return 0;
    let b = 0; for (const c of h.crew) if (c.role === t.role && c.id !== t.id && c.skill > t.skill) b += (c.skill - t.skill) * JOB_RULES.instructorSpeed;
    return Math.min(JOB_RULES.instructorCap, b);
  }
  if (!r.role) return 0;
  let b = 0; for (const c of h.crew) if (c.role === r.role) b += crewPower(c) * JOB_RULES.roleSpeed;
  return Math.min(JOB_RULES.speedCap, b);
}

const pending = (key: string): JobEntry[] => P.jobs.list.filter(e => e.host === key && e.state !== 'done');
const entryRecipe = (e: JobEntry): JobRecipe => JOB_RECIPE[e.recipe];
/** What a recipe takes once its pick is applied (the `*` placeholder becomes the chosen commodity). */
export function inputsOf(r: JobRecipe, pick?: string): JobEntry['paid'] {
  const p = emptyPaid();
  for (const k in r.in.cargo ?? {}) p.cargo[k === '*' ? pick ?? '' : k] = r.in.cargo![k];
  for (const k in r.in.items ?? {}) p.items[k] = r.in.items![k];
  p.data = r.in.data ?? 0; p.credits = r.in.credits ?? 0;
  return p;
}

/** Why `recipe` cannot be queued at `host` (optionally with a pick), or ''. */
export function queueBlock(host: HostView, r: JobRecipe, pick?: string): string {
  if (host.down) return host.down;
  const lock = recipeBlock(r); if (lock) return lock;
  if (r.where === 'ship' && host.kind !== 'ship') return 'Ships only';
  if (r.where === 'station' && host.kind !== 'base') return 'Stations only';
  if (!host.bays[r.kind]) return host.kind === 'ship' ? (r.kind === 'refine' ? 'Needs an ore refinery module' : r.kind === 'research' ? 'Needs a science module' : `No ${JOB_KIND_NAME[r.kind].toLowerCase()} bay`)
    : `Needs a ${Object.entries(STATION_BAYS).filter(([, k]) => k!.includes(r.kind)).map(([m]) => BASE_MODULE[m].name.toLowerCase()).join(' or ')}`;
  if (pending(host.key).length >= JOB_RULES.queueMax) return `The queue holds ${JOB_RULES.queueMax} jobs`;
  if (r.relay && !relayAt(host.sys).ok) return 'Out of relay range';
  if (r.pick === 'commodity' && (!pick || !COMMODITY[pick] || COMMODITY[pick].illegal)) return 'Pick a legal commodity';
  if (r.pick === 'crew') {
    const t = P.assets.crew.find(c => c.id === pick);
    if (!t || !host.crew.some(c => c.id === t.id)) return 'Pick a crew member aboard';
    if (t.skill >= 10) return `${t.name} is fully trained`;
    if (r.minSkill && t.skill < r.minSkill) return `Needs skill ${r.minSkill}`;
    if (P.jobs.list.some(e => e.state !== 'done' && e.target === t.id && JOB_RECIPE[e.recipe].kind === 'train')) return `${t.name} is already in training`;
  }
  if (r.kind === 'maintain') {
    if (host.kind === 'ship') { const hs = hullOf(host.key); if (!hs || hs.hull >= hs.max - 0.5) return 'The hull is undamaged'; }
    else if (!downModules(holdingById(host.key.slice(5))!).length) return 'Nothing is damaged';
  }
  const need = inputsOf(r, pick), hold = holdOf(host.key)!;
  for (const k in need.cargo) if ((hold.cargo[k] ?? 0) < need.cargo[k]) return `Needs ${need.cargo[k]} t ${COMMODITY[k]?.name ?? k} in the hold`;
  for (const k in need.items) if ((P.jobs.stock[k] ?? 0) < need.items[k]) return `Needs ${need.items[k]} ${JOB_ITEM[k].name.toLowerCase()}`;
  if (P.data < need.data) return `Needs ${need.data.toLocaleString()} cr of unsold survey data`;
  if (P.credits < need.credits) return `Costs ${need.credits.toLocaleString()} cr`;
  return '';
}
/** Hull and maximum hull of a ship host. */
function hullOf(key: string): { hull: number; max: number } | null {
  if (key === FLAG_HOST) return { hull: P.hull, max: stats().hullMax };
  const s = P.assets.ships.find(x => `ship:${x.id}` === key);
  return s ? { hull: s.hull, max: computeStats(SHIP[s.ship], s.mods).hullMax } : null;
}
const downModules = (h: Holding) => h.modules.filter(m => m.state === 'built' && m.downUntil > 0);

/** Queues a job: pays its inputs, and starts it at once when a bay, a hand and power are free. */
export function queueJob(hostKey: string, recipeId: string, pick?: string): Result {
  const host = hostOf(hostKey), r = JOB_RECIPE[recipeId];
  if (!host || !r) return fail('No such workshop or recipe.');
  settleJobs();
  const why = queueBlock(host, r, pick); if (why) return fail(why);
  const need = inputsOf(r, pick);
  for (const k in need.cargo) takeCargo(host.key, k, need.cargo[k]);
  for (const k in need.items) { P.jobs.stock[k] -= need.items[k]; if (P.jobs.stock[k] <= 0) delete P.jobs.stock[k]; }
  P.data -= need.data; if (need.credits) addCredits(-need.credits);
  const e: JobEntry = {
    id: `j${P.jobs.nextId++}`, recipe: r.id, kind: r.kind, host: host.key, state: 'queued', start: 0, end: 0,
    ms: jobMs(r.ms, crewBonus(host, r, pick)), power: r.power, paid: need, ...(r.pick ? { target: pick } : {}),
  };
  P.jobs.list.push(e);
  settleJobs();
  return ok(`${r.name} ${e.state === 'running' ? 'started' : 'queued'} on ${host.name}.`);
}

/** Cancels a job that has not finished and hands back its inputs. */
export function cancelJob(id: string): Result {
  const e = P.jobs.list.find(x => x.id === id); if (!e) return fail('No such job.');
  settleJobs();
  if (e.state === 'done') return fail('It already finished: collect it.');
  refund(e);
  P.jobs.list = P.jobs.list.filter(x => x !== e);
  settleJobs();
  return ok(`${entryRecipe(e).name} cancelled; its inputs are back.`);
}
/** Hands a job's inputs back. Goods go to the host's hold (the flown ship's hold may end up over-full until something is sold: nothing is ever lost). */
function refund(e: JobEntry): void {
  const hold = holdOf(e.host) ? e.host : FLAG_HOST;
  for (const k in e.paid.cargo) giveCargo(hold, k, e.paid.cargo[k]);
  for (const k in e.paid.items) P.jobs.stock[k] = (P.jobs.stock[k] ?? 0) + e.paid.items[k];
  P.data += e.paid.data; if (e.paid.credits) addCredits(e.paid.credits);
}

// ------------------------------------------------------------------ settling and collecting

/** Brings every queue up to the wall clock. Cheap; the world tick, the panel and every action call it. Returns the jobs that finished. */
export function settleJobs(now: number = wallNow()): number {
  if (!P?.jobs?.list.length) return 0;
  // A host that no longer exists (an owned ship sold or sent away, a holding gone): its jobs end here with their inputs back.
  const live = new Map(hosts().map(h => [h.key, h]));
  for (const e of P.jobs.list.slice()) if (!live.has(e.host) && e.state !== 'done') { refund(e); P.jobs.list = P.jobs.list.filter(x => x !== e); logLine(`A job lost its workshop: ${entryRecipe(e).name} was cancelled and refunded.`); }
  let n = 0;
  for (const [key, h] of live) {
    const mine = P.jobs.list.filter(e => e.host === key); if (!mine.length) continue;
    n += settle(mine, h.limits, now);
  }
  if (n) { logLine(`${n} job${n > 1 ? 's' : ''} finished`); bus.emit('jobsFinished', { n }); }
  return n;
}

beforeSale.settle = (): void => { settleJobs(); };
export const jobsReady = (): number => P?.jobs ? P.jobs.list.filter(e => e.state === 'done').length : 0;

/** Why a finished job cannot be collected now, or ''. */
export function collectBlock(e: JobEntry): string {
  if (e.state !== 'done') return 'Not finished yet.';
  const r = entryRecipe(e);
  const host = hostOf(e.host);
  if (r.relay && !relayAt(host?.sys ?? P.sys).ok) return 'Out of relay range: the transmission cannot complete.';
  if (r.out.cargo && e.host.length) {
    const hold = holdOf(e.host); if (!hold) return 'Its workshop is gone.';
    let t = 0; for (const k in r.out.cargo) t += r.out.cargo[k];
    if (t > hold.room) return `Its hold needs ${Math.ceil(t)} t free.`;
  }
  return '';
}

/** Applies a finished job's output and removes it. */
export function collectJob(id: string): Result {
  settleJobs();
  const e = P.jobs.list.find(x => x.id === id); if (!e) return fail('No such job.');
  const why = collectBlock(e); if (why) return fail(why);
  const r = entryRecipe(e); const bits: string[] = [];
  for (const k in r.out.cargo ?? {}) { giveCargo(e.host, k, r.out.cargo![k]); bits.push(`${r.out.cargo![k]} t ${COMMODITY[k].name}`); }
  for (const k in r.out.items ?? {}) { P.jobs.stock[k] = (P.jobs.stock[k] ?? 0) + r.out.items![k]; bits.push(`${r.out.items![k]} ${JOB_ITEM[k].name.toLowerCase()}`); }
  if (r.out.data) { P.data += r.out.data; bits.push(`${r.out.data.toLocaleString()} cr of survey data`); }
  if (r.out.credits) { addCredits(r.out.credits); bits.push(`${r.out.credits.toLocaleString()} cr`); }
  if (r.kind === 'trade') {
    const c = e.paid.cargo; const k = Object.keys(c)[0]; const cr = Math.round(c[k] * COMMODITY[k].base * JOB_RULES.brokerMargin);
    addCredits(cr); bits.push(`${cr.toLocaleString()} cr for ${c[k]} t ${COMMODITY[k].name}`);
  }
  for (const c of r.out.codex ?? []) if (unlockCodex(c)) bits.push('a codex entry');
  for (const u of r.out.unlocks ?? []) if (!P.jobs.known.includes(u)) { P.jobs.known.push(u); bits.push(`recipe: ${JOB_RECIPE[u].name}`); }
  if (r.out.xp) bits.push(trainCrew(e.target, r.out.xp));
  if (r.out.repair) bits.push(repairHost(e.host, r.out.repair));
  P.jobs.list = P.jobs.list.filter(x => x !== e); P.jobs.collected++;
  return ok(`${r.name}: ${bits.filter(Boolean).join(', ') || 'done'}.`);
}

function trainCrew(id: string | undefined, xp: number): string {
  const c = P.assets.crew.find(x => x.id === id); if (!c) return 'the trainee has left';
  c.xp += xp; let gained = 0;
  while (c.skill < 10 && c.xp >= c.skill * 30) { c.xp -= c.skill * 30; c.skill++; gained++; }
  if (gained) c.wage = crewWage(c.role, c.skill, c.traits);
  return gained ? `${c.name} is now skill ${c.skill}` : `${c.name} +${xp} xp`;
}
function repairHost(key: string, frac: number): string {
  if (key.startsWith('ship:')) {
    const hs = hullOf(key); if (!hs) return '';
    const next = Math.min(hs.max, hs.hull + hs.max * frac);
    if (key === FLAG_HOST) P.hull = next; else P.assets.ships.find(x => `ship:${x.id}` === key)!.hull = next;
    return `hull +${Math.round(next - hs.hull)}`;
  }
  const h = holdingById(key.slice(5)); const m = h && downModules(h)[0];
  if (!h || !m) return 'nothing to repair';
  m.downUntil = 0; return `${BASE_MODULE[m.id].name} back online`;
}

// ------------------------------------------------------------------ items

/** Patches the flown ship's hull with one set of repair parts. */
export function patchHull(): Result {
  if ((P.jobs.stock['repair-parts'] ?? 0) < 1) return fail('No repair parts.');
  const max = stats().hullMax; if (P.hull >= max - 0.5) return fail('The hull is undamaged.');
  P.jobs.stock['repair-parts']--; if (P.jobs.stock['repair-parts'] <= 0) delete P.jobs.stock['repair-parts'];
  P.hull = Math.min(max, P.hull + max * JOB_RULES.patch);
  return ok('Patched the hull with spare parts.');
}
/** Sells fabricated items at a station market (the caller checks the player is docked at one). */
export function sellItem(id: string, qty: number, siteId = ''): Result {
  const cb = constructionBlock(siteId); if (cb) return fail(cb);
  const it = JOB_ITEM[id], have = P.jobs.stock[id] ?? 0; const n = Math.min(Math.floor(qty), have);
  if (!it || n <= 0) return fail('Nothing to sell.');
  P.jobs.stock[id] -= n; if (P.jobs.stock[id] <= 0) delete P.jobs.stock[id];
  addCredits(it.value * n);
  return ok(`Sold ${n} ${it.name.toLowerCase()} for ${(it.value * n).toLocaleString()} cr.`);
}
/** Uses up one kit item if the player has it (claims and station upgrades call this). */
export function spendKit(id: string): boolean {
  if ((P.jobs?.stock[id] ?? 0) < 1) return false;
  P.jobs.stock[id]--; if (P.jobs.stock[id] <= 0) delete P.jobs.stock[id];
  return true;
}

void addCargo; void cargoUsed;
