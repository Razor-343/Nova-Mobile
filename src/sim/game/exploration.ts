// ISL-60 (design 8.7): exploration depth. Seeded contacts (anomalies, drifting derelicts, scan sites), scan-strength
// gating, probes that reveal them from a distance, cartographer "firsts" on surveys, and void storms in the gate region.
// No DOM, no three.js. State lives in P.looted under the `xp:` prefix (a numeric record the save already round-trips, so
// there is no save-version change; a save without these keys simply has nothing discovered). The ISL-27 integration may
// move it to a proper field with the v9 step.
//   xp:seen:<contact>  1 once revealed (scan or probe)      xp:done:<contact>  day investigated
//   xp:sys:<sys>       1 once the system's first-survey bonus was paid   xp:full:<sys>  1 once its system-complete bonus was paid
//   xp:probe:<sys>     1 once a probe has read the system
import { RNG } from '../../core/util';
import { bus } from '../../core/events';
import { CONTACTS, FIRSTS, PROBE, CONTACT_COUNT_WEIGHTS, ANOMALY_SHARE, VOID_STORM, type ContactDef } from '../../content/data/exploration';
import { XP } from '../../content/data/progression';
import { addXp } from '../progression';
import { galaxy, systemDetail, GALAXY_SEED, type Body } from './galaxy';
import { P, stats, addCredits, addCargo, logLine } from './state';
import { gateRegion } from './storyPlaces';
import { noteFind } from './codex';
import { gameDay } from '../clock';

// ---------------------------------------------------------------- scan strength

let crewBonus: () => number = () => 0;
/**
 * Hook for crew effects (ISL-52 scientists, wired in the ISL-27 integration): returns extra scan strength. With no crew
 * the bonus is 0, so strength is just the ship's scanner rating. Pass null to restore the default.
 */
export function setScanStrengthBonus(fn: (() => number) | null): void { crewBonus = fn ?? (() => 0); }
/** The player's scan strength: scanner rating from the fitted modules plus any crew bonus. Never negative. */
export function scanStrength(): number { return Math.max(0, stats().scan + crewBonus()); }

// ---------------------------------------------------------------- contacts

export interface Contact { id: string; sys: number; def: ContactDef; }
export type ContactStatus = 'hidden' | 'detectable' | 'revealed' | 'done';

const cache = new Map<number, Contact[]>();
/** Drops the generated contacts (tests that swap the galaxy). */
export const resetExploration = () => cache.clear();

function pickWeighted<T extends { weight: number }>(r: RNG, items: T[]): T {
  let x = r.next() * items.reduce((a, c) => a + c.weight, 0);
  for (const c of items) { x -= c.weight; if (x < 0) return c; }
  return items[items.length - 1];
}

/**
 * Every contact in a system, seeded by the galaxy seed and the system id (so it never changes between sessions and costs
 * no save space). Unclaimed systems hold more; the gate region always holds an anomaly.
 */
export function contactsIn(sysId: number): Contact[] {
  const inj = injected(sysId); const base = baseContacts(sysId);
  return inj ? [...base, inj] : base;
}
/** Developer menu (ISL-142): one anomaly placed in a system by hand, kept as `xp:inj:<sys>` = CONTACTS index + 1. */
function injected(sysId: number): Contact | null {
  const k = P?.looted?.['xp:inj:' + sysId]; if (!k || !CONTACTS[k - 1]) return null;
  return { id: `${sysId}:xd`, sys: sysId, def: CONTACTS[k - 1] };
}
/** Places an anomaly of kind `defId` in `sysId` as a fresh, undiscovered contact, whatever the system held. Returns its id. */
export function injectContact(sysId: number, defId: string): string | null {
  const i = CONTACTS.findIndex(c => c.id === defId); if (i < 0 || !galaxy()[sysId]) return null;
  P.looted['xp:inj:' + sysId] = i + 1;
  const id = `${sysId}:xd`; delete P.looted['xp:done:' + id]; delete P.looted['xp:seen:' + id];
  return id;
}
function baseContacts(sysId: number): Contact[] {
  const hit = cache.get(sysId); if (hit) return hit;
  const sys = galaxy()[sysId]; if (!sys) return [];
  const r = new RNG(`contacts|${GALAXY_SEED}|${sysId}`);
  const w = CONTACT_COUNT_WEIGHTS.map((x, i) => ({ weight: x * (i > 0 && sys.faction === 'none' ? 1.6 : 1), n: i }));
  let n = pickWeighted(r, w).n;
  const gate = gateRegion().includes(sysId);
  if (gate) n = Math.max(n, 2);
  const out: Contact[] = [];
  for (let i = 0; i < n; i++) {
    const wantAnomaly = (gate && i === 0) || r.next() < ANOMALY_SHARE;
    const pool = CONTACTS.filter(c => wantAnomaly ? c.kind === 'anomaly' : c.kind !== 'anomaly');
    out.push({ id: `${sysId}:x${i}`, sys: sysId, def: pickWeighted(r, pool) });
  }
  cache.set(sysId, out); return out;
}
export const contactById = (id: string): Contact | null => { const s = Number(id.split(':')[0]); return contactsIn(s).find(c => c.id === id) ?? null; };

const seen = (id: string) => !!P.looted['xp:seen:' + id];
export const isInvestigated = (id: string) => !!P.looted['xp:done:' + id];

/** Whether the ship's scanner (or a probe's boost) can resolve this contact. */
export const canResolve = (c: Contact, boost = 0) => scanStrength() + boost >= c.def.scan;

/** Where a contact stands for this player. `detectable` = in this system and within the scanner's strength but not found yet:
 *  it is still out there in space and shows nothing until sensors (a ping, passive pickup, flying close) find it. */
export function contactStatus(c: Contact): ContactStatus {
  if (isInvestigated(c.id)) return 'done';
  if (seen(c.id)) return 'revealed';
  return c.sys === P.sys && canResolve(c) ? 'detectable' : 'hidden';
}

/** Notes every contact in `sysId` the scanner can resolve. Returns the newly revealed ones. Called on arrival. */
export function scanSystem(sysId: number): Contact[] {
  const out: Contact[] = [];
  for (const c of contactsIn(sysId)) if (!seen(c.id) && canResolve(c)) { P.looted['xp:seen:' + c.id] = 1; out.push(c); }
  return out;
}

/** Contacts the player can act on in the current system, with their status. Hidden ones are counted, not listed. */
export function contactView(sysId = P.sys): { listed: { contact: Contact; status: ContactStatus }[]; hidden: number } {
  const listed: { contact: Contact; status: ContactStatus }[] = []; let hidden = 0;
  for (const c of contactsIn(sysId)) {
    const status = contactStatus(c);
    if (status === 'hidden' || status === 'detectable') hidden++; else listed.push({ contact: c, status });
  }
  return { listed, hidden };
}

// ---------------------------------------------------------------- probes

/** Systems within `jumps` hops of `from`, nearest first (not including `from`). */
export function withinJumps(from: number, jumps: number): number[] {
  const g = galaxy(); const dist = new Map<number, number>([[from, 0]]); const q = [from]; const out: number[] = [];
  while (q.length) {
    const c = q.shift()!; const d = dist.get(c)!; if (d >= jumps) continue;
    for (const l of g[c].links) if (!dist.has(l)) { dist.set(l, d + 1); q.push(l); out.push(l); }
  }
  return out;
}

/** Reason a probe cannot be launched at `sysId`, or ''. */
export function probeBlock(sysId: number): string {
  if (!galaxy()[sysId]) return 'No such system';
  if (stats().probes <= 0) return 'Needs a probe launcher';
  if (sysId !== P.sys && !withinJumps(P.sys, PROBE.jumps).includes(sysId)) return 'Out of range';
  if (P.looted['xp:probe:' + sysId]) return 'Already surveyed by probe';
  if (P.credits < PROBE.cost) return 'Cannot afford a probe';
  return '';
}

/** Launches a probe at `sysId`: it reads further than the ship's scanner and reveals what it can resolve. */
export function launchProbe(sysId: number): { ok: boolean; msg: string; found: Contact[] } {
  const blk = probeBlock(sysId); if (blk) return { ok: false, msg: blk, found: [] };
  addCredits(-PROBE.cost); P.looted['xp:probe:' + sysId] = 1;
  const found: Contact[] = []; let unresolved = 0;
  for (const c of contactsIn(sysId)) {
    if (seen(c.id)) continue;
    if (canResolve(c, PROBE.boost)) { P.looted['xp:seen:' + c.id] = 1; found.push(c); } else unresolved++;
  }
  const name = galaxy()[sysId].name;
  const msg = found.length ? `Probe reads ${name}: ${found.map(c => c.def.name).join(', ')}.` : `Probe reads ${name}: nothing it can resolve${unresolved ? ' (a faint return needs a stronger scanner)' : ''}.`;
  return { ok: true, msg, found };
}

// ---------------------------------------------------------------- investigating

export interface Finding { ok: boolean; msg: string; text: string; data: number; credits: number; relics: number; hull: number; fuel: number; days: number; revealed: Contact[]; log: string | null; }
const none = (msg: string): Finding => ({ ok: false, msg, text: '', data: 0, credits: 0, relics: 0, hull: 0, fuel: 0, days: 0, revealed: [], log: null });

/** How close (gu) the ship must be to investigate a contact site. */
export const CONTACT_REACH = 500;
let contactDistance: (id: string) => number | null = () => null;
/** The arena registers how far the ship is from a contact (null = no flight position, as in headless tests, so no distance rule). */
export function setContactDistance(fn: ((id: string) => number | null) | null): void { contactDistance = fn ?? (() => null); }

/** Reason `c` cannot be investigated now, or ''. */
export function investigateBlock(c: Contact): string {
  if (c.sys !== P.sys) return 'Not in this system';
  const far = contactDistance(c.id); if (far !== null && far > CONTACT_REACH) return `Fly closer (${Math.round(far)} gu away, need ${CONTACT_REACH})`;
  if (isInvestigated(c.id)) return 'Already investigated';
  if (!seen(c.id)) return 'Not yet detected';
  if (c.def.pay.hull && P.hull <= 1) return 'Too damaged';
  return '';
}

/**
 * Investigates a revealed contact. The roll is seeded by the contact, so reloading cannot re-roll it. Data goes to
 * P.data (sold to cartographers), hull loss is clamped to leave 1 hull, relics are cut to the hold.
 * `day` advances are the caller's job (the UI owns the calendar); `Finding.days` says how many.
 */
export function investigate(id: string): Finding {
  const c = contactById(id); if (!c) return none('Unknown contact');
  const blk = investigateBlock(c); if (blk) return none(blk);
  const pay = c.def.pay; const r = new RNG(`find|${GALAXY_SEED}|${id}`);
  const roll = (x?: [number, number]) => (x ? r.int(x[0], x[1]) : 0);
  const f: Finding = { ...none(''), ok: true, text: c.def.text };
  f.data = Math.round(roll(pay.data) * (1 + stats().probes * 0.1));
  f.credits = roll(pay.credits); f.fuel = roll(pay.fuel); f.days = 0; // `pay.days` is flavour: no finding can skip the galaxy clock (ISL-65)
  const st = stats();
  if (pay.hull) { f.hull = Math.min(P.hull - 1, Math.round(st.hullMax * pay.hull)); P.hull -= f.hull; }
  P.data += f.data; if (f.credits) addCredits(f.credits);
  if (f.fuel) P.fuel = Math.min(st.fuelMax, P.fuel + f.fuel);
  if (pay.relics) { const want = roll(pay.relics); f.relics = addCargo('relics', want); }
  noteFind(c.def.id); // codex entry for an anomaly find (ISL-27)
  P.looted['xp:done:' + id] = gameDay();
  if (pay.reveal) for (const s of withinJumps(c.sys, pay.reveal)) for (const k of contactsIn(s)) if (!seen(k.id) && canResolve(k, PROBE.boost)) { P.looted['xp:seen:' + k.id] = 1; f.revealed.push(k); }
  if (c.def.log) f.log = c.def.log.title;
  addXp(P, 'exploration', XP.scan * (c.def.kind === 'anomaly' ? 4 : 2) + f.data * XP.scanPerCredit);
  f.msg = `${c.def.name}: ${f.text}`;
  logLine(`Investigated ${c.def.name}${f.data ? `, +${f.data} cr of data` : ''}.`);
  return f;
}

/** Discovery log (the exploration codex): the anomalies the player has investigated, in content order. */
export function discoveryLog(): { id: string; title: string; text: string; found: boolean }[] {
  const out: { id: string; title: string; text: string; found: boolean }[] = [];
  for (const d of CONTACTS) {
    if (!d.log) continue;
    const found = Object.keys(P.looted).some(k => k.startsWith('xp:done:') && contactById(k.slice(8))?.def.id === d.id);
    out.push({ id: d.id, title: found ? d.log.title : '???', text: found ? d.log.text : '', found });
  }
  return out;
}

// ---------------------------------------------------------------- cartographer firsts

const surveyable = (b: Body) => b.kind === 'planet' || b.kind === 'moon' || b.kind === 'field';
/** Result of the first-scan bonus: extra data value and the lines to show. */
export interface FirstsReport { bonus: number; lines: string[]; }

/**
 * Cartographers pay by firsts (design 8.7). Call BEFORE recording the survey in P.scanned: the first scan of a body pays
 * FIRSTS.body of the scan's `value`; the first body surveyed in a system pays a flat bonus; surveying the last
 * surveyable body pays a larger one. Each is paid once, ever, and a re-scan at a better level pays none.
 * Returns the extra data to add to P.data (this function does not touch P.data or P.scanned).
 */
export function surveyFirsts(b: Body, value: number): FirstsReport {
  const rep: FirstsReport = { bonus: 0, lines: [] };
  if (b.id in P.scanned || !surveyable(b)) return rep;
  const bodies = systemDetail(b.sysId).bodies.filter(surveyable);
  const doneBefore = bodies.filter(x => x.id in P.scanned).length;
  const b0 = Math.round(value * FIRSTS.body);
  if (b0 > 0) { rep.bonus += b0; rep.lines.push(`First survey of ${b.name}: +${b0} cr`); }
  if (doneBefore === 0 && !P.looted['xp:sys:' + b.sysId]) { P.looted['xp:sys:' + b.sysId] = 1; rep.bonus += FIRSTS.systemFirst; rep.lines.push(`First survey in ${galaxy()[b.sysId].name}: +${FIRSTS.systemFirst} cr`); }
  if (doneBefore + 1 >= bodies.length && !P.looted['xp:full:' + b.sysId]) { P.looted['xp:full:' + b.sysId] = 1; rep.bonus += FIRSTS.systemComplete; rep.lines.push(`${galaxy()[b.sysId].name} fully charted: +${FIRSTS.systemComplete} cr`); }
  return rep;
}

// ---------------------------------------------------------------- void storms

/** Storm intensity 0..1 in `sysId` on `day`: only the precursor gate region has them (Act III hazard), seeded per day. */
export function voidStorm(sysId: number, day: number): number {
  if (!gateRegion().includes(sysId)) return 0;
  const r = new RNG(`storm|${GALAXY_SEED}|${sysId}|${day}`);
  return r.next() < VOID_STORM.chance ? 0.4 + 0.6 * r.next() : 0;
}
/** Shield points lost over `dt` seconds in a storm of `intensity` for a ship with `shieldMax`. */
export const stormDrain = (intensity: number, shieldMax: number, dt: number) => intensity * VOID_STORM.drainPerSecond * shieldMax * dt;


/**
 * Bus hook. Before ISL-62 arriving noted every contact the scanner could resolve. Contacts are physical objects now (see
 * sensors.ts): they are found by passive sensors, a ping or flying close, so arrival reveals nothing. The hook stays as the
 * place exploration listens to the bus; it only logs that a system has signals worth pinging for.
 */
export function registerExplorationHandlers(): () => void {
  const off = bus.on('jumpArrived', e => {
    if (!P) return;
    const unfound = contactsIn(e.systemId).filter(c => !seen(c.id) && !isInvestigated(c.id)).length;
    if (unfound) logLine(`Arrived in ${galaxy()[e.systemId].name}. Ping to search for contacts.`);
  });
  return off;
}
