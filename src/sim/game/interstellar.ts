// Interstellar travel (ISL-64, Addendum C3 and D2): sub-light long hauls and interstellar supercruise, between systems (lane or
// dark) and deep-space sites. Both run on the galaxy clock (sim/clock.ts, ISL-65): a trip is a start and an end in wall time,
// settled whenever anyone looks, so it carries on while the app is closed. Space is mostly empty: a trip meets only the contacts
// the ship's sensors see along its track (sub-light) or a small chance per leg (supercruise). A contact stops the trip in a safe
// hold: the clock of the trip pauses until the pilot decides, however long the app was closed.
// ISL-145 (Addendum E2): the interstellar drive is flown. A supercruise departs only from the arena's spool (arenaDrive.ts), outside
// the habitable zone and every mass lock; in transit the pilot flies the drive bubble and sees the sensor contacts the track passes
// (optional: dropping out to one is the pilot's choice, while it is in reach), and space weather or an interdiction can force a
// drop-out. The trip is still the clock and the record, so a save made mid-transit resumes where it was.
//
// Rules live here as pure-ish functions (they read the player state like the rest of sim/game), the UI only displays them (D5.3).
// Multiplayer-readiness (D5): one clock, deterministic from (seed, trip seed), stable ids, pilot state in `Player.trip/deep/survey`.
import { COMMODITY, SHIP } from '../../content/tables';
import { BEACON, CONTACT, CONTACTS, CONTACT_CHOICES, DARK, HAUL, LY, PROBE, SIGNAL_CHAINS, SUPERCRUISE, type ContactKind } from '../../content/data/interstellar';
import { XP } from '../../content/data/progression';
import type { ChainChoice } from '../../content/schema';
import { RNG, hashStr } from '../../core/util';
import { bus } from '../../core/events';
import { DAY_MS, gameDay, wallNow } from '../clock';
import { planHaul, galaxyTimeAt, type HaulPlan } from '../relativity';
import { addXp } from '../progression';
import { P, addCredits, computeStats, logLine, paxUsed, removeCargo, stats, type Stats } from './state';
import { galaxy, systemDetail, type Sys } from './galaxy';
import { darkSightLy, darkSystem, darkSystemsNear, isDarkId } from './darkSystems';
import { isScaled, galaxySize, neighbourSectors, sectorAtPoint, sectorSystems } from './galaxyScale';
import { siteById, sitesAlong, detects, type DeepSite } from './deepSpace';
import { FLAGSHIP } from './holdings';
import { applyOutcome, chainChoiceBlock, chainView, onChainGate, startChain, type ChainView, type OutcomeReport } from './chains';
import { pushNews } from './news';
import { infiniteFuel } from './devFlags';

// ---------------------------------------------------------------- places

export type PlaceRef = { k: 'sys'; id: number } | { k: 'deep'; id: string };
export interface Place { ref: PlaceRef; name: string; x: number; y: number; sys?: Sys; site?: DeepSite; }
const sysOf = (id: number): Sys | undefined => (isDarkId(id) ? darkSystem(id) : galaxy()[id]);

/** A place by reference, or null when it does not exist in this galaxy. */
export function placeOf(ref: PlaceRef): Place | null {
  if (ref.k === 'sys') { const s = sysOf(ref.id); return s ? { ref, name: s.name, x: s.x, y: s.y, sys: s } : null; }
  const d = siteById(ref.id); return d ? { ref, name: d.name, x: d.x, y: d.y, site: d } : null;
}
/** A place's name as the pilot may know it: an unvisited, uncharted dark system is only an unlit star. */
export function shownName(ref: PlaceRef): string {
  const p = placeOf(ref); if (!p) return '?';
  return p.sys?.dark && !survey().charted.includes(p.sys.id) && !P.visited.includes(p.sys.id) ? 'Unlit star' : p.name;
}
export const samePlace = (a: PlaceRef, b: PlaceRef): boolean => a.k === b.k && a.id === b.id;
export const lyBetween = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y) * LY.perUnit;
/** Where the pilot is when not on a trip: adrift at a deep-space site, or in a system. */
export const here = (): PlaceRef => (P.deep ? { k: 'deep', id: P.deep.id } : { k: 'sys', id: P.sys });

// ---------------------------------------------------------------- state

export interface TripContact {
  id: string; kind: ContactKind; name: string; /** ms into the travel, holds excluded */ at: number; /** ly along the track */ ly: number; off: number; seed: number; done: boolean;
  /** ISL-145: a sensor contact the flown drive passes. It holds the trip only if the pilot drops out to it while it is in reach. */
  opt?: boolean;
}
export interface Trip {
  mode: 'sublight' | 'supercruise';
  from: PlaceRef; to: PlaceRef; /** the system the ship left (the arena places the arrival facing it) */ origin: number;
  /** wall-clock ms */ start: number; travelMs: number;
  /** holds so far: ms added to the end */ shift: number;
  ly: number; shipYears: number; galaxyYears: number; peakBeta: number; legs: number; fuel: number; wages: number; rations: number;
  contacts: TripContact[]; hold: { id: string; since: number } | null;
  seed: number;
  /** crew ids put to sleep, and awake, for the ageing at arrival */ asleep: string[]; awake: string[];
  /** pilot and passengers asleep or awake (counts) */ sleepers: number; waking: number;
}
export interface Probe { id: string; sys: number; launched: number; ready: number; collected: boolean; }
export interface SurveyState { found: string[]; probes: Probe[]; charted: number[]; trips: number; }
export const surveyDefaults = (): SurveyState => ({ found: [], probes: [], charted: [], trips: 0 });
export const survey = (): SurveyState => (P.survey ??= surveyDefaults());

export type Result = { ok: boolean; msg: string };
const fail = (msg: string): Result => ({ ok: false, msg });

// Story chains started by a followed signal are not offered at ordinary expedition sites (content/events/chains/deepspace.ts).
onChainGate(id => !SIGNAL_CHAINS.includes(id) || !!P?.story.chains[id]);

// ---------------------------------------------------------------- plans (pure numbers)

export interface SublightPlan extends HaulPlan { fuel: number; galaxyDays: number; travelMs: number; }
/** Plan for a sub-light haul over `ly` with the given drive figures. Braking fuel is cut by the magsail. */
export function sublightPlan(ly: number, drive: { lhAccel: number; lhBeta: number; lhFlow: number; lhBrake: number }, maxG = HAUL.maxG): SublightPlan | null {
  if (!(drive.lhAccel > 0) || !(ly > 0)) return null;
  const a = Math.min(maxG, drive.lhAccel), cap = Math.max(0.001, drive.lhBeta || 0.999);
  const p = planHaul(ly, a, cap), half = p.burnShipYears / 2;
  const fuel = drive.lhFlow * (half + half * (1 - Math.min(0.8, drive.lhBrake)));
  const galaxyDays = p.galaxyYears * HAUL.yearDays;
  return { ...p, fuel, galaxyDays, travelMs: Math.max(HAUL.minMs, Math.round(galaxyDays * DAY_MS)) };
}

export interface CruisePlan { legs: number; legLy: number; legMs: number[]; travelMs: number; fuel: number; }
/** Real minutes of one supercruise leg of `ly` (Addendum D2): 30 at the nearest neighbour, 60 at the 15 ly range. */
export function legMinutes(ly: number): number {
  const [lo, hi] = SUPERCRUISE.minutes, f = (ly - SUPERCRUISE.nearestLy) / (SUPERCRUISE.maxLegLy - SUPERCRUISE.nearestLy);
  return lo + (hi - lo) * Math.max(0, Math.min(1, f));
}
/** Plan for a supercruise over `ly`: equal legs of at most the drive range. */
export function supercruisePlan(ly: number, fuelMul = 1): CruisePlan | null {
  if (!(ly > 0)) return null;
  const legs = Math.ceil(ly / SUPERCRUISE.maxLegLy - 1e-9), legLy = ly / legs, ms = Math.round(legMinutes(legLy) * 60_000);
  return { legs, legLy, legMs: Array.from({ length: legs }, () => ms), travelMs: ms * legs, fuel: SUPERCRUISE.fuelPerLy * ly * fuelMul };
}

// ---------------------------------------------------------------- people aboard

/** Crew aboard the flagship. */
export const crewAboard = () => P.assets.crew.filter(c => c.ship === FLAGSHIP);
/** A crew member's age (years): a seeded start age, plus time on the payroll, less the years cryosleep and time dilation took from them. */
export function crewAge(c: { id: string; hiredDay: number; dilation?: number }): number {
  const [lo, hi] = HAUL.startAge, base = lo + (hashStr(`age|${c.id}`) % (hi - lo + 1));
  return base + Math.max(0, gameDay() - c.hiredDay) / HAUL.yearDays - (c.dilation ?? 0);
}

// ---------------------------------------------------------------- quotes

export interface Warning { kind: 'contracts' | 'wing' | 'storage' | 'bases' | 'crew' | 'fleet'; text: string; }
export interface Quote {
  ok: boolean; why: string;
  mode: 'sublight' | 'supercruise'; from: PlaceRef; to: PlaceRef; fromName: string; toName: string; ly: number;
  shipYears: number; galaxyYears: number; galaxyDays: number; travelMs: number; peakBeta: number; coasts: boolean; legs: number;
  fuel: number; fuelHave: number; wages: number; rations: number; foodHave: number; persons: number; asleep: number; awake: number; lifeCover: number;
  /** Every contact the trip will meet, in order (sub-light: what the sensors show along the track; supercruise: the legs' drop-outs). */
  contacts: TripContact[];
  warnings: Warning[];
  /** The zone the quote was made in, so a departure can be re-checked. */
  zone: Zone | null;
}
const blank = (mode: Quote['mode'], from: PlaceRef, to: PlaceRef, why: string): Quote => ({
  ok: false, why, mode, from, to, fromName: '', toName: '', ly: 0, shipYears: 0, galaxyYears: 0, galaxyDays: 0, travelMs: 0, peakBeta: 0, coasts: false, legs: 0,
  fuel: 0, fuelHave: P.fuel, wages: 0, rations: 0, foodHave: P.cargo.food ?? 0, persons: 1, asleep: 0, awake: 1, lifeCover: 0, contacts: [], warnings: [], zone: null,
});

/** Zones a ship may leave from: sub-light needs a ship past the heliopause, supercruise only past the planetary zone (Addendum C3, D2). */
export type Zone = 'planetary' | 'heliosphere' | 'oort' | 'interstellar';
export function departureBlock(mode: Quote['mode'], zone: Zone | null): string {
  if (P.deep) return '';
  if (zone === null) return 'Fly outside the system first';
  if (mode === 'sublight') return zone === 'oort' || zone === 'interstellar' ? '' : 'Fly past the heliopause before committing to a long haul';
  return zone === 'planetary' ? 'Leave the planetary zone before engaging the interstellar drive' : '';
}

/** Whom the trip carries: persons aboard (pilot, crew, passengers), who sleeps and who wakes, rations and wages. */
function people(shipYears: number, st: Stats): { persons: number; asleep: number; awake: number; wages: number; rations: number; lifeCover: number; sleepCrew: string[]; wakeCrew: string[] } {
  const crew = crewAboard(), pax = paxUsed(), persons = 1 + crew.length + pax;
  const asleep = Math.min(persons, Math.floor(st.lhCryo));
  const crewAsleep = Math.min(crew.length, asleep), sleepCrew = crew.slice(0, crewAsleep).map(c => c.id), wakeCrew = crew.slice(crewAsleep).map(c => c.id);
  const awake = persons - asleep;
  const wages = Math.ceil(crew.slice(crewAsleep).reduce((n, c) => n + c.wage, 0) * shipYears * HAUL.yearDays);
  const personYears = awake * shipYears, lifeCover = Math.max(0, st.lhLife);
  const rations = Math.ceil(Math.max(0, personYears - lifeCover) * HAUL.rationT);
  return { persons, asleep, awake, wages, rations, lifeCover, sleepCrew, wakeCrew };
}

/** Why a supercruise cannot be bought from a menu (ISL-145): the drive is spooled in flight. */
export const FLY_THE_DRIVE = 'Set it as the drive target, fly out past the habitable zone and spool the drive in flight';

/**
 * What a trip from the pilot's position to `to` would cost and take, with every contact the sensors show along the track. `zone` is the zone
 * of space the ship is in. A supercruise departs only from the flown drive (`flown`, arenaDrive.ts), which has checked the habitable zone and
 * the mass locks itself; without it the quote is a plan, with FLY_THE_DRIVE as the reason it cannot depart from here.
 */
export function quote(mode: Quote['mode'], to: PlaceRef, zone: Zone | null, now = wallNow(), flown = false): Quote {
  const from = here(), a = placeOf(from), b = placeOf(to);
  if (!a || !b) return blank(mode, from, to, 'Unknown destination');
  const q = blank(mode, from, to, ''); q.fromName = shownName(from); q.toName = shownName(to); q.zone = zone;
  if (P.trip) { q.why = 'A trip is already under way'; return q; }
  if (samePlace(from, to)) { q.why = 'You are already there'; return q; }
  q.ly = lyBetween(a, b);
  const block = mode === 'sublight' ? departureBlock(mode, zone) : ''; if (block) { q.why = block; return q; }
  const st = stats(), seed = tripSeed(from, to, mode);
  let contacts: TripContact[] = [];
  if (mode === 'sublight') {
    const plan = sublightPlan(q.ly, st); if (!plan) { q.why = 'No long-haul drive fitted (Fusion Torch, Pulse-Unit Drive or Ramscoop)'; return q; }
    Object.assign(q, { shipYears: plan.shipYears, galaxyYears: plan.galaxyYears, galaxyDays: plan.galaxyDays, travelMs: plan.travelMs, peakBeta: plan.peakBeta, coasts: plan.coasts, legs: 1, fuel: plan.fuel });
    const scale = plan.travelMs / Math.max(1, plan.galaxyDays * DAY_MS);
    const a_ = Math.min(HAUL.maxG, st.lhAccel), cap = Math.max(0.001, st.lhBeta || 0.999);
    for (const r of sitesAlong(a, b)) {
      if (!detects(P.mods, st.scan, r.site.kind, r.off)) continue;
      const yrs = galaxyTimeAt(q.ly, a_, cap, r.along);
      contacts.push({ id: r.site.id, kind: r.site.kind, name: r.site.name, at: Math.round(yrs * HAUL.yearDays * DAY_MS * scale), ly: r.along, off: r.off, seed: hashStr(`c|${r.site.id}`), done: false });
    }
  } else {
    if (q.ly < 0.01) { q.why = 'Too close for the interstellar drive'; return q; }
    const plan = supercruisePlan(q.ly)!;
    Object.assign(q, { shipYears: plan.travelMs / (HAUL.yearDays * DAY_MS), galaxyYears: plan.travelMs / (HAUL.yearDays * DAY_MS), galaxyDays: plan.travelMs / DAY_MS, travelMs: plan.travelMs, peakBeta: 0, legs: plan.legs, fuel: plan.fuel });
    for (let i = 0; i < plan.legs; i++) {
      const r = new RNG(`${seed}|leg|${i}`); if (!r.chance(SUPERCRUISE.dropChance)) continue;
      const kind = pickKind(r), def = CONTACT[kind], f = r.range(0.2, 0.9);
      contacts.push({ id: `sc:${seed}:${i}`, kind, name: `${r.pick(def.names)} (drop-out)`, at: Math.round(plan.legMs.slice(0, i).reduce((n, x) => n + x, 0) + plan.legMs[i] * f), ly: (i + f) * plan.legLy, off: 0, seed: r.int(1, 2 ** 30), done: false });
    }
    contacts.push(...flownContacts(a, b, q.ly, plan, seed, st));
  }
  contacts = contacts.sort((x, y) => x.at - y.at);
  q.contacts = contacts;
  if (mode === 'sublight') {
    const pp = people(q.shipYears, st);
    Object.assign(q, { persons: pp.persons, asleep: pp.asleep, awake: pp.awake, wages: pp.wages, rations: pp.rations, lifeCover: pp.lifeCover });
  }
  q.warnings = warnings(q.galaxyDays, now);
  if (mode === 'supercruise' && !flown && !P.deep) q.why = FLY_THE_DRIVE;
  else if (P.fuel < q.fuel && !infiniteFuel()) q.why = `Needs ${q.fuel.toFixed(1)} fuel, you have ${P.fuel.toFixed(1)}`;
  else if (P.credits < q.wages) q.why = `Crew wages for the trip come to ${q.wages.toLocaleString()} cr`;
  else if ((P.cargo.food ?? 0) < q.rations) q.why = `Needs ${q.rations} t of Provisions for the crew, you have ${P.cargo.food ?? 0} t`;
  q.ok = !q.why;
  return q;
}
/**
 * The flown drive's own contacts (ISL-145): space weather on each leg and interdiction near a dangerous end force a drop-out; the deep-space
 * sites within SUPERCRUISE.sensorLy of the track that the sensors detect pass by as optional contacts the pilot may drop out to.
 */
function flownContacts(a: Place, b: Place, ly: number, plan: CruisePlan, seed: number, st: Stats): TripContact[] {
  const out: TripContact[] = [], atLy = (x: number) => Math.round(plan.travelMs * Math.max(0, Math.min(1, x / ly)));
  for (let i = 0; i < plan.legs; i++) {
    const r = new RNG(`${seed}|storm|${i}`); if (!r.chance(SUPERCRUISE.stormChance)) continue;
    const at = (i + r.range(0.15, 0.85)) * plan.legLy;
    out.push({ id: `st:${seed}:${i}`, kind: 'storm', name: r.pick(CONTACT.storm.names), at: atLy(at), ly: at, off: 0, seed: r.int(1, 2 ** 30), done: false });
  }
  const ends: [Place, boolean][] = [[a, false], [b, true]];
  for (const [end, arriving] of ends) {
    const danger = end.sys && !end.sys.dark ? end.sys.danger : 0, r = new RNG(`${seed}|interdict|${arriving ? 1 : 0}`);
    if (!danger || !r.chance(SUPERCRUISE.interdictChance * danger)) continue;
    const d = Math.min(ly / 2, SUPERCRUISE.interdictLy * r.range(0.3, 1)), at = arriving ? ly - d : d;
    out.push({ id: `in:${seed}:${arriving ? 1 : 0}`, kind: 'interdict', name: r.pick(CONTACT.interdict.names), at: atLy(at), ly: at, off: 0, seed: r.int(1, 2 ** 30), done: false });
  }
  for (const r of sitesAlong(a, b, SUPERCRUISE.sensorLy)) {
    if (r.along <= 0 || r.along >= ly || !detects(P.mods, st.scan, r.site.kind, r.off)) continue;
    out.push({ id: r.site.id, kind: r.site.kind, name: r.site.name, at: atLy(r.along), ly: r.along, off: r.off, seed: hashStr(`c|${r.site.id}`), done: false, opt: true });
  }
  return out;
}
const tripSeed = (from: PlaceRef, to: PlaceRef, mode: string): number => hashStr(`trip|${mode}|${from.k}${from.id}|${to.k}${to.id}|${survey().trips}|${P.name}`);
const pickKind = (r: RNG): ContactKind => {
  const w = CONTACTS.map(c => (c.kind === 'beacon' ? 0.02 : c.density)), tot = w.reduce((n, x) => n + x, 0); let x = r.next() * tot;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return CONTACTS[i].kind; }
  return 'comet';
};

/** What a long absence will do (Addendum C3): contracts that lapse, wages and rent that run on, ships and stations left behind. */
export function warnings(galaxyDays: number, now = wallNow()): Warning[] {
  if (galaxyDays < 1) return [];
  const out: Warning[] = [], arrive = gameDay() + Math.ceil(galaxyDays);
  void now;
  const lapse = P.missions.filter(m => !m.done && m.deadline > 0 && m.deadline < arrive);
  if (lapse.length) out.push({ kind: 'contracts', text: `${lapse.length} contract${lapse.length === 1 ? '' : 's'} will expire before you arrive: ${lapse.slice(0, 3).map(m => m.title).join('; ')}${lapse.length > 3 ? '...' : ''}.` });
  const wing = P.fleet.filter(w => w.wage > 0);
  if (wing.length) {
    const daily = wing.reduce((n, w) => n + w.wage, 0);
    out.push({ kind: 'wing', text: `${wing.length} wingm${wing.length === 1 ? 'an stays' : 'en stay'} behind on the payroll: ${daily.toLocaleString()} cr a day. At zero credits they quit after three unpaid days.` });
  }
  const stored = Object.values(P.assets.storage).filter(s => s.mods.length || Object.keys(s.cargo).length).length;
  if (stored) out.push({ kind: 'storage', text: `Storage at ${stored} station${stored === 1 ? '' : 's'} keeps charging rent while you are away.` });
  const jobs = P.assets.ships.filter(s => s.job).length;
  if (jobs) out.push({ kind: 'fleet', text: `${jobs} fleet ship${jobs === 1 ? '' : 's'} on jobs keep working and earning without you; ships you left parked stay where they are.` });
  if (P.bases.list.length) out.push({ kind: 'bases', text: `Your ${P.bases.list.length} outpost${P.bases.list.length === 1 ? '' : 's'} and station${P.bases.list.length === 1 ? '' : 's'} run on without you; upkeep accrues and wars move on.` });
  return out;
}

// ---------------------------------------------------------------- departure

export function depart(asked: Quote, flown = false): Result {
  if (P.trip) return fail('A trip is already under way');
  const q = quote(asked.mode, asked.to, asked.zone, wallNow(), flown);   // re-quote: the state may have moved since the panel was drawn
  if (!q.ok) return fail(q.why || 'Cannot depart');
  const st = stats(), seed = tripSeed(q.from, q.to, q.mode);
  const pp = q.mode === 'sublight' ? people(q.shipYears, st) : { sleepCrew: [] as string[], wakeCrew: [] as string[] };
  if (!infiniteFuel()) P.fuel -= q.fuel;
  if (q.wages > 0) addCredits(-q.wages); if (q.rations > 0) removeCargo('food', q.rations);
  const trip: Trip = {
    mode: q.mode, from: q.from, to: q.to, origin: P.sys, start: wallNow(), travelMs: q.travelMs, shift: 0,
    ly: q.ly, shipYears: q.shipYears, galaxyYears: q.galaxyYears, peakBeta: q.peakBeta, legs: q.legs, fuel: q.fuel, wages: q.wages, rations: q.rations,
    contacts: q.contacts.map(c => ({ ...c })), hold: null, seed, asleep: pp.sleepCrew, awake: pp.wakeCrew, sleepers: q.asleep, waking: q.awake,
  };
  P.trip = trip; survey().trips++;
  logLine(`${q.mode === 'sublight' ? 'Long haul' : 'Interstellar drive'}: ${q.fromName} to ${q.toName}, ${q.ly.toFixed(1)} ly`);
  bus.emit('tripStarted', { mode: q.mode });
  return { ok: true, msg: `Underway: ${q.fromName} to ${q.toName}.` };
}

// ---------------------------------------------------------------- settling a trip

export type TripEvent = { type: 'contact'; contact: TripContact } | { type: 'arrived'; to: PlaceRef; origin: number };
/** Absolute wall time a contact is reached. */
const contactTime = (t: Trip, c: TripContact): number => t.start + t.shift + c.at;
/** Wall time the trip ends if nothing else holds it. */
export const tripEnd = (t: Trip): number => t.start + t.shift + t.travelMs;
/** Fraction of the trip flown at `now` (0..1), counting a hold as standing still. */
export function tripProgress(t: Trip, now = wallNow()): number {
  const at = t.hold ? t.hold.since : now; return Math.max(0, Math.min(1, (at - t.start - t.shift) / t.travelMs));
}

/** Brings the trip up to `now`: it stops at the first unresolved contact (a safe hold) or arrives. Returns what happened. */
export function settleTrip(now = wallNow()): TripEvent[] {
  const t = P?.trip; if (!t) return [];
  if (t.hold) return [];
  const next = t.contacts.filter(c => !c.done && !c.opt).sort((a, b) => a.at - b.at)[0];
  if (next && contactTime(t, next) <= Math.min(now, tripEnd(t))) {
    t.hold = { id: next.id, since: contactTime(t, next) };
    bus.emit('tripContact', { kind: next.kind });
    return [{ type: 'contact', contact: next }];
  }
  if (now >= tripEnd(t)) return [{ type: 'arrived', to: arrive(t), origin: t.origin }];
  return [];
}

/** A sensor contact the flown drive passes (ISL-145): how far ahead it is, or whether it is in reach to drop out to now. */
export interface Passing { contact: TripContact; /** ms until it is abeam (negative once passed) */ inMs: number; inReach: boolean }
/** Optional contacts of the running trip not yet passed out of reach, nearest first. */
export function passing(now = wallNow()): Passing[] {
  const t = P?.trip; if (!t || t.hold) return [];
  const win = SUPERCRUISE.dropWindowS * 1000, out: Passing[] = [];
  for (const c of t.contacts) {
    if (!c.opt || c.done) continue;
    const inMs = contactTime(t, c) - now; if (inMs < -win) continue;
    out.push({ contact: c, inMs, inReach: inMs <= 0 });
  }
  return out.sort((a, b) => a.inMs - b.inMs);
}
/** Drops out of the drive at a passing contact while it is in reach: the trip holds there like at a forced contact. */
export function dropOut(id: string, now = wallNow()): Result {
  const t = P?.trip; if (!t) return fail('Not under way');
  if (t.hold) return fail('Already dropped out');
  const p = passing(now).find(x => x.contact.id === id);
  if (!p) return fail('Out of sensor reach');
  if (!p.inReach) return fail(`Not abeam yet: ${Math.ceil(p.inMs / 1000)} s`);
  if (contactTime(t, p.contact) > tripEnd(t)) return fail('Out of sensor reach');
  t.hold = { id, since: now };
  bus.emit('tripContact', { kind: p.contact.kind });
  return { ok: true, msg: `Dropped out: ${p.contact.name}` };
}

/** The hold's contact, its choices and what each would need. */
export interface HoldView { contact: TripContact; def: typeof CONTACTS[number]; choices: { index: number; label: string; available: boolean; reason: string }[]; heldMs: number; }
export function holdView(now = wallNow()): HoldView | null {
  const t = P.trip; if (!t?.hold) return null;
  const c = t.contacts.find(x => x.id === t.hold!.id); if (!c) return null;
  return { contact: c, def: CONTACT[c.kind], heldMs: Math.max(0, now - t.hold.since),
    choices: CONTACT_CHOICES[c.kind].map((ch, index) => { const reason = chainChoiceBlock(ch); return { index, label: ch.label, available: !reason, reason }; }) };
}

export interface HoldResult { outcome: OutcomeReport; chain: ChainView | null; }
/** Takes choice `index` at the held contact. The outcome is rolled from the contact's seed, so a reload cannot re-roll it. Resumes the trip: the hold's wait is added to the trip. */
export function chooseHold(index: number, now = wallNow()): HoldResult | null {
  const t = P.trip; if (!t?.hold) return null;
  const c = t.contacts.find(x => x.id === t.hold!.id), choice: ChainChoice | undefined = c ? CONTACT_CHOICES[c.kind][index] : undefined;
  if (!c || !choice || chainChoiceBlock(choice)) return null;
  const r = new RNG(`${c.seed}|${index}`); let x = r.next(), o = choice.outcomes[0];
  for (const oc of choice.outcomes) { x -= oc.p; if (x <= 0) { o = oc; break; } }
  const outcome = applyOutcome(o, r);
  const wait = Math.max(0, now - t.hold.since); t.shift += wait; t.hold = null; c.done = true;
  for (const m of P.assets.crew) if (t.asleep.includes(m.id)) m.dilation = (m.dilation ?? 0) + wait / DAY_MS / HAUL.yearDays; // sleepers sleep through the wait too
  if (c.kind !== 'beacon' || index === 0) survey().found = [...new Set([...survey().found, c.id])].slice(-300);
  let chain: ChainView | null = null;
  if (c.kind === 'signal' && index === 0) chain = startChain(SIGNAL_CHAINS[c.seed % SIGNAL_CHAINS.length]);
  logLine(`${c.name}: ${choice.label}`);
  bus.emit('tripResumed', { kind: c.kind });
  return { outcome, chain };
}
/** The signal chain in progress, if the pilot followed one (the UI shows it before the trip goes on). */
export const signalChain = (): ChainView | null => { for (const id of SIGNAL_CHAINS) { const v = P.story.chains[id] ? chainView(id) : null; if (v) return v; } return null; };

/** Lands the ship: the destination system becomes the current one, or the ship is left adrift at a deep-space site. Crew age; the old retire. */
function arrive(t: Trip): PlaceRef {
  const dilated = t.galaxyYears - t.shipYears;
  for (const c of P.assets.crew) {
    if (t.asleep.includes(c.id)) c.dilation = (c.dilation ?? 0) + t.galaxyYears;
    else if (t.awake.includes(c.id)) c.dilation = (c.dilation ?? 0) + dilated;
  }
  const retired = P.assets.crew.filter(c => (t.asleep.includes(c.id) || t.awake.includes(c.id)) && crewAge(c) >= HAUL.retireAge);
  for (const c of retired) {
    P.assets.crew.splice(P.assets.crew.indexOf(c), 1);
    for (const s of P.assets.ships) if (s.captain === c.id) s.captain = null;
    logLine(`${c.name} retires at ${Math.floor(crewAge(c))}`);
    pushNews({ day: gameDay(), kind: 'player', text: `${c.name} retires from ${P.name}'s crew after the long haul.` });
  }
  delete P.trip;
  const to = t.to;
  if (to.k === 'sys') {
    P.sys = to.id; delete P.deep;
    if (!P.visited.includes(to.id)) { P.visited.push(to.id); addXp(P, 'exploration', XP.firstVisit * (isDarkId(to.id) ? 3 : 1)); }
    if (P.routeTo === to.id) P.routeTo = null;
    P.pos = null; delete P.frame;
    bus.emit('jumpArrived', { systemId: to.id });
  } else {
    P.deep = { id: to.id }; P.pos = null; delete P.frame;
    survey().found = [...new Set([...survey().found, to.id])].slice(-300);
  }
  logLine(`Arrived: ${placeOf(to)?.name ?? '?'} after ${t.galaxyYears >= 1 ? `${t.galaxyYears.toFixed(1)} galaxy years (${t.shipYears.toFixed(1)} aboard)` : `${(t.galaxyYears * HAUL.yearDays).toFixed(1)} days`}`);
  pushNews({ day: gameDay(), kind: 'player', text: `${P.name} reaches ${placeOf(to)?.name ?? 'deep space'}: ${t.ly.toFixed(1)} ly in ${t.galaxyYears >= 1 ? `${t.galaxyYears.toFixed(1)} galaxy years` : `${(t.galaxyYears * HAUL.yearDays).toFixed(0)} days`}.` });
  return to;
}

// ---------------------------------------------------------------- probes (AC7)

/** A probe's journey: Starshot-style sub-light flight (gameplay-scaled speed) and the signal home at light speed, in galaxy years. */
export function probeYears(ly: number): number { return planHaul(ly, 1000, PROBE.beta).galaxyYears + ly; }
export function probeQuote(sysId: number): { ok: boolean; why: string; ly: number; years: number; ms: number; cost: number } {
  const a = placeOf(here()), b = placeOf({ k: 'sys', id: sysId });
  const q = { ok: false, why: '', ly: 0, years: 0, ms: 0, cost: PROBE.cost };
  if (!a || !b) { q.why = 'Unknown system'; return q; }
  q.ly = lyBetween(a, b); q.years = probeYears(q.ly); q.ms = Math.max(HAUL.minMs, Math.round(q.years * HAUL.yearDays * DAY_MS));
  if (!b.sys?.dark) q.why = 'Probes chart dark systems'; else if (survey().charted.includes(sysId)) q.why = 'Already charted';
  else if (survey().probes.some(p => p.sys === sysId && !p.collected)) q.why = 'A probe is already on its way';
  else if (q.ly > PROBE.maxLy) q.why = `Out of range (${PROBE.maxLy} ly)`; else if (q.ly < 0.01) q.why = 'You are there';
  else if (survey().probes.filter(p => !p.collected).length >= PROBE.maxActive) q.why = 'All probe slots are in use';
  else if (P.credits < PROBE.cost) q.why = `A probe costs ${PROBE.cost.toLocaleString()} cr`;
  q.ok = !q.why; return q;
}
export function launchProbe(sysId: number, now = wallNow()): Result {
  const q = probeQuote(sysId); if (!q.ok) return fail(q.why);
  addCredits(-q.cost); const s = survey();
  s.probes.push({ id: `pr${s.trips + s.probes.length + 1}`, sys: sysId, launched: now, ready: now + q.ms, collected: false });
  logLine(`Probe launched to ${sysOf(sysId)!.name}, ${q.ly.toFixed(1)} ly`);
  return { ok: true, msg: `Probe launched. Its report reaches you in ${q.years.toFixed(1)} galaxy years.` };
}
/** Collects every probe whose report has arrived: the system is charted, its data paid. Returns the systems charted. */
export function collectProbes(now = wallNow()): number[] {
  if (!P.survey?.probes.length) return [];
  const s = survey(), done: number[] = [];
  for (const p of s.probes) {
    if (p.collected || p.ready > now) continue;
    p.collected = true; if (!s.charted.includes(p.sys)) s.charted.push(p.sys); done.push(p.sys);
    const n = systemDetail(p.sys).bodies.length; P.data += n * PROBE.dataPerBody;
    logLine(`Probe report: ${sysOf(p.sys)?.name} charted, ${n} bodies`);
  }
  s.probes = s.probes.filter(p => !p.collected || p.ready > now - 30 * DAY_MS).slice(-12);
  return done;
}

/** Dark systems a pilot can see on the map: charted or visited ones anywhere, and every unlit star within interstellar range
 *  (darkSightLy(), the planner's reach). ISL-141: this was a fixed 30 ly against one dark system per 36 ly cell, so a pilot saw 0-2. */
export function knownDarkSystems(): { id: number; charted: boolean }[] {
  const at = placeOf(here()); if (!at) return [];
  const ids = new Set<number>([...survey().charted, ...P.visited.filter(isDarkId), ...darkSystemsNear(at.x, at.y, darkSightLy())]);
  return [...ids].filter(id => !!darkSystem(id)).map(id => ({ id, charted: survey().charted.includes(id) || P.visited.includes(id) })).sort((a, b) => a.id - b.id);
}


// ---------------------------------------------------------------- destinations

export interface Destination { ref: PlaceRef; name: string; ly: number; tag: 'lane' | 'dark' | 'unlit' | 'site'; kind?: ContactKind; }
/** Where a pilot can go from here: the nearest lane systems, every dark system in range (charted ones named, others shown as unlit stars) and the deep-space sites found, nearest first. */
export function destinations(maxLy = DARK.sightLy, perKind = 6): Destination[] {
  const at = placeOf(here()); if (!at) return [];
  const out: Destination[] = [];
  const lane: Sys[] = [];
  if (!isScaled(galaxySize())) { const g = galaxy(); for (let i = 0; i < g.length; i++) lane.push(g[i]); }
  else { const si = sectorAtPoint(at.x, at.y); if (si >= 0) for (const n of [si, ...neighbourSectors(si)]) lane.push(...sectorSystems(n)); }
  const rows = lane.map(s => ({ s, d: lyBetween(at, s) })).filter(r => r.d <= maxLy && !(at.sys && at.sys.id === r.s.id)).sort((a, b) => a.d - b.d).slice(0, perKind);
  for (const r of rows) out.push({ ref: { k: 'sys', id: r.s.id }, name: r.s.name, ly: r.d, tag: 'lane' });
  for (const k of knownDarkSystems()) {
    const d = darkSystem(k.id)!, ly = lyBetween(at, d); if (ly > maxLy || (at.sys && at.sys.id === d.id)) continue;
    out.push({ ref: { k: 'sys', id: d.id }, name: shownName({ k: 'sys', id: d.id }), ly, tag: k.charted ? 'dark' : 'unlit' });
  }
  for (const id of survey().found) {
    const site = siteById(id); if (!site || (P.deep && P.deep.id === id)) continue;
    const ly = lyBetween(at, site); if (ly <= maxLy) out.push({ ref: { k: 'deep', id }, name: site.name, ly, tag: 'site', kind: site.kind });
  }
  return out.sort((a, b) => a.ly - b.ly || a.name.localeCompare(b.name));
}
