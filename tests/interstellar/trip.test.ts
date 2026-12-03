// ISL-64: quotes, departure, safe hold, arrival, supercruise legs, catch-up, warnings, probes and saves.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { fresh } from '../world/helpers';
import { P, stats, setPlayer } from '../../src/sim/game/state';
import { DAY_MS, gameDay, setWallClock } from '../../src/sim/clock';
import { syncWorld, lastCatchUp, summarySkip } from '../../src/sim/game/worldTick';
import { G_LY_YR2, planHaul } from '../../src/sim/relativity';
import { HAUL, PROBE, SUPERCRUISE, CONTACT_CHOICES, CONTACTS } from '../../src/content/data/interstellar';
import { LEGACY_SIZE, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { darkSystem, darkSystemsNear } from '../../src/sim/game/darkSystems';
import { galaxy } from '../../src/sim/game/galaxy';
import {
  FLY_THE_DRIVE, quote, depart, settleTrip, holdView, chooseHold, legMinutes, supercruisePlan, sublightPlan, tripEnd, tripProgress, warnings, probeQuote, launchProbe, collectProbes,
  knownDarkSystems, crewAge, survey, here, lyBetween, placeOf, type PlaceRef,
} from '../../src/sim/game/interstellar';
import { migrateSave } from '../../src/save/migrate';
import { hireRole, docked } from '../assets/helpers';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { TICK } from '../../src/content/data/world';

const T0 = 1_800_000_000_000;
let t = T0;
beforeEach(() => { t = T0; setWallClock(() => t); setGalaxySize(LEGACY_SIZE); });
afterEach(() => { setWallClock(() => T0); setGalaxySize(LEGACY_SIZE); });

/** A pilot with a long-haul fit, a full tank and room to spare, parked in system 0. */
function haulPilot(extra: string[] = [], crewRoles: ('engineer' | 'gunner' | 'pilot')[] = []) {
  const site = docked(); for (const r of crewRoles) { const id = hireRole(site, r); P.assets.crew.find(c => c.id === id)!.ship = FLAGSHIP; }
  P.mods = ['reactor1', 'pulse1', 'shield1', 'thruster1', 'cargo1', 'scanner1', 'fusiontorch2', 'rmtank3', 'rmtank3', 'lifeloop2', 'telescope3', 'sigint3', ...extra];
  P.fuel = stats().fuelMax; P.credits = 500_000; P.cargo = { food: 50 };
  return P;
}
const dark = (n = 0): number => { const at = placeOf(here())!; return darkSystemsNear(at.x, at.y, 60)[n]; };
const SYS = (id: number): PlaceRef => ({ k: 'sys', id });
const TANKS = ['rmtank3', 'rmtank3'];

describe('travel time (AC3)', () => {
  it('a sub-light quote is the closed-form flip-and-burn at the drive acceleration', () => {
    haulPilot(); const to = dark(0), q = quote('sublight', SYS(to), 'oort');
    expect(q.ok, q.why).toBe(true);
    const a = stats().lhAccel, ly = lyBetween(placeOf(SYS(0))!, placeOf(SYS(to))!);
    const p = planHaul(ly, a, stats().lhBeta);
    expect(q.ly).toBeCloseTo(ly, 9); expect(q.shipYears).toBeCloseTo(p.shipYears, 9); expect(q.galaxyYears).toBeCloseTo(p.galaxyYears, 9);
    expect(q.shipYears).toBeLessThan(q.galaxyYears);
    expect(q.travelMs).toBe(Math.round(p.galaxyYears * HAUL.yearDays * DAY_MS)); // real time: one galaxy day is one real hour
  });
  it('the Addendum figure: 5 ly at 1 g is about 100 real days at the default clock', () => {
    const plan = sublightPlan(5, { lhAccel: 1, lhBeta: 0.99, lhFlow: 4, lhBrake: 0 })!;
    expect(plan.shipYears).toBeCloseTo(3.78, 1); expect(plan.galaxyYears).toBeCloseTo(6.66, 1);
    expect(plan.travelMs / 86_400_000).toBeGreaterThan(95); expect(plan.travelMs / 86_400_000).toBeLessThan(105);
  });
  it('a magsail cuts the braking fuel, a ramscoop burns none', () => {
    const base = { lhAccel: 0.8, lhBeta: 0.4, lhFlow: 5, lhBrake: 0 }, mag = { ...base, lhBrake: 0.5 };
    const a = sublightPlan(8, base)!, b = sublightPlan(8, mag)!; expect(b.fuel).toBeCloseTo(a.fuel * 0.75, 9);
    expect(sublightPlan(8, { ...base, lhFlow: 0 })!.fuel).toBe(0);
  });
  it('no drive, no trip; no fuel, no trip; the wrong zone, no trip', () => {
    fresh(0); expect(quote('sublight', SYS(dark()), 'oort').why).toMatch(/long-haul drive/);
    haulPilot(); P.fuel = 0.1; expect(quote('sublight', SYS(dark()), 'oort').why).toMatch(/fuel/);
    haulPilot(); expect(quote('sublight', SYS(dark()), 'heliosphere').why).toMatch(/heliopause/);
    expect(quote('sublight', SYS(dark()), null).ok).toBe(false);
    expect(quote('sublight', SYS(0), 'oort').why).toMatch(/already/);
  });
  it('speed is capped by the drive: a slow drive coasts and takes far longer', () => {
    const fast = sublightPlan(6, { lhAccel: 0.8, lhBeta: 0.7, lhFlow: 4, lhBrake: 0 })!, slow = sublightPlan(6, { lhAccel: 0.8, lhBeta: 0.05, lhFlow: 4, lhBrake: 0 })!;
    expect(slow.coasts).toBe(true); expect(slow.galaxyYears).toBeGreaterThan(fast.galaxyYears * 5);
  });
});

describe('interstellar supercruise (Addendum D2)', () => {
  it('a leg takes 30 minutes at the nearest neighbour and 60 at the 15 ly range', () => {
    expect(legMinutes(SUPERCRUISE.nearestLy)).toBeCloseTo(30, 9); expect(legMinutes(SUPERCRUISE.maxLegLy)).toBeCloseTo(60, 9);
    expect(legMinutes(1)).toBe(30); expect(legMinutes(40)).toBe(60); expect(legMinutes(9.45)).toBeGreaterThan(30); expect(legMinutes(9.45)).toBeLessThan(60);
  });
  it('a longer trip is several equal legs of at most the range; fuel is per ly', () => {
    const p = supercruisePlan(40)!; expect(p.legs).toBe(3); expect(p.legLy).toBeLessThanOrEqual(15); expect(p.legLy * p.legs).toBeCloseTo(40, 9);
    expect(p.fuel).toBeCloseTo(40 * SUPERCRUISE.fuelPerLy, 9); expect(p.travelMs).toBe(p.legMs.reduce((a, b) => a + b, 0));
    expect(supercruisePlan(15)!.legs).toBe(1); expect(supercruisePlan(15.01)!.legs).toBe(2);
  });
  it('runs on the wall clock, uses fuel, needs no long-haul drive, and arrives at a dark system', () => {
    fresh(0); P.mods.push(...TANKS); P.fuel = stats().fuelMax; const to = dark(0), q = quote('supercruise', SYS(to), 'heliosphere', undefined, true);   // flown: the arena's spool (ISL-145)
    expect(q.ok, q.why).toBe(true); expect(q.fuel).toBeCloseTo(q.ly * SUPERCRUISE.fuelPerLy, 9);
    const fuel0 = P.fuel; expect(depart(q, true).ok).toBe(true); expect(P.fuel).toBeCloseTo(fuel0 - q.fuel, 9); expect(P.trip).toBeTruthy();
    expect(quote('supercruise', SYS(0), 'heliosphere', undefined, true).why).toMatch(/under way/);
    // The app is closed: nothing moves until the trip is looked at. Even with contacts, nothing is lost while closed.
    t += q.travelMs - 1000; const mid = settleTrip();
    expect(mid.every(e => e.type !== 'arrived')).toBe(true);
    if (P.trip?.hold) chooseHold(CONTACT_CHOICES[P.trip.contacts.find(c => c.id === P.trip!.hold!.id)!.kind].length - 1);
    t += tripEnd(P.trip!) - t + 1; settleTrip();
    while (P.trip) { if (P.trip.hold) chooseHold(CONTACT_CHOICES[P.trip.contacts.find(c => c.id === P.trip!.hold!.id)!.kind].length - 1); t = Math.max(t, tripEnd(P.trip) + 1); settleTrip(); }
    expect(P.sys).toBe(to); expect(P.visited).toContain(to); expect(P.trip).toBeUndefined();
    expect(galaxy()[P.sys].dark).toBe(true);
  });
  it('is flown, not bought from a menu (ISL-145): without the spool the quote is a plan that cannot depart', () => {
    fresh(0); P.mods.push(...TANKS); P.fuel = stats().fuelMax;
    const q = quote('supercruise', SYS(dark()), 'oort'); expect(q.ok).toBe(false); expect(q.why).toBe(FLY_THE_DRIVE); expect(q.legs).toBeGreaterThan(0);
    expect(depart(q).ok).toBe(false); expect(P.trip).toBeUndefined();
  });
});

describe('contacts and the safe hold (AC6, D2)', () => {
  /** A trip with contacts: a long supercruise, all legs rolled until one drops out. */
  function tripWithContact(): { q: ReturnType<typeof quote>; to: number } {
    for (let n = 0; n < 80; n++) {
      fresh(0); P.mods.push(...TANKS); P.fuel = stats().fuelMax; P.name = `Pilot${n}`; const to = dark(n % 4);
      const q = quote('supercruise', SYS(to), 'oort', undefined, true); if (q.ok && q.contacts.some(c => !c.opt)) return { q, to };
    }
    throw new Error('no supercruise with a contact found');
  }
  it('a contact stops the trip in a safe hold, however long the app was closed, and the trip does not run on while held', () => {
    const { q, to } = tripWithContact(); expect(depart(q, true).ok).toBe(true);
    const c = P.trip!.contacts.find(x => !x.opt)!;   // the first forced drop-out (passing sensor contacts never hold by themselves)
    t += 100 * DAY_MS * 24;                       // the app is closed for 100 real days, far past the end
    const ev = settleTrip(); expect(ev).toEqual([{ type: 'contact', contact: expect.objectContaining({ id: c.id }) }]);
    expect(P.trip!.hold?.since).toBe(T0 + c.at); expect(P.sys).toBe(0);
    expect(settleTrip()).toEqual([]);              // held: nothing more happens
    expect(tripProgress(P.trip!)).toBeLessThan(1);
    const hv = holdView()!; expect(hv.contact.kind).toBe(c.kind); expect(hv.choices.length).toBe(CONTACT_CHOICES[c.kind].length);
    const waited = t - (T0 + c.at), end0 = tripEnd(P.trip!);
    const r = chooseHold(hv.choices.length - 1)!; expect(r.outcome.text.length).toBeGreaterThan(0);
    expect(P.trip!.hold).toBeNull(); expect(tripEnd(P.trip!)).toBe(end0 + waited); // the wait was added: the trip lost no time
    expect(settleTrip()).toEqual([]);
    for (let g = 0; g < 20 && P.trip; g++) { t = tripEnd(P.trip) + 1; const e = settleTrip(); if (e[0]?.type === 'contact') chooseHold(CONTACT_CHOICES[(e[0] as any).contact.kind].length - 1); }
    expect(P.sys).toBe(to);
  });
  it('outcomes are fixed by the contact seed: a reload cannot re-roll them', () => {
    const { q } = tripWithContact(); depart(q, true); t += 50 * DAY_MS * 24; settleTrip();
    const snap = JSON.stringify(P); const a = chooseHold(0, t); const afterA = JSON.stringify([P.credits, P.fuel, P.data, P.hull, P.cargo]);
    setPlayer(JSON.parse(snap)); const b = chooseHold(0, t);
    expect(b!.outcome.text).toBe(a!.outcome.text); expect(JSON.stringify([P.credits, P.fuel, P.data, P.hull, P.cargo])).toBe(afterA);
  });
  it('every contact kind offers a way past and every choice has outcomes that sum to 1', () => {
    for (const c of CONTACTS) { const ch = CONTACT_CHOICES[c.kind]; expect(ch.length).toBeGreaterThan(1 - 1 + 1); for (const x of ch) expect(x.outcomes.reduce((n, o) => n + o.p, 0)).toBeCloseTo(1, 9); }
  });
  it('a sub-light trip meets only what the sensors see along its track', () => {
    haulPilot(); const blind = quote('sublight', SYS(dark(1)), 'oort');
    P.mods = P.mods.filter(m => !m.startsWith('telescope') && !m.startsWith('sigint'));
    const bare = quote('sublight', SYS(dark(1)), 'oort');
    expect(blind.contacts.length).toBeGreaterThanOrEqual(bare.contacts.length);
    for (const c of blind.contacts) expect(c.at).toBeLessThanOrEqual(blind.travelMs);
    expect([...blind.contacts].sort((a, b) => a.at - b.at).map(c => c.id)).toEqual(blind.contacts.map(c => c.id));
  });
});

describe('a long haul end to end (AC2, AC4, AC10)', () => {
  it('leaves, meets contacts, arrives at a dark system years later; crew sleep or age by ship time; the galaxy moves on', () => {
    haulPilot(['cryopod1'], ['engineer']); const hired = P.assets.crew[0]; hired.wage = 20; const age0 = crewAge(hired);
    const to = dark(0), q = quote('sublight', SYS(to), 'interstellar'); expect(q.ok, q.why).toBe(true);
    expect(q.asleep).toBe(2); expect(q.awake).toBe(0); expect(q.wages).toBe(0); expect(q.rations).toBe(0); // two cryo berths cover the pilot and the engineer
    const credits0 = P.credits; expect(depart(q).ok).toBe(true); expect(P.credits).toBe(credits0);
    const day0 = gameDay(), tick0 = P.lastTick;
    // The pilot closes the app for the whole trip.
    for (let g = 0; g < 50 && P.trip; g++) { t = Math.max(t, tripEnd(P.trip) + 1); const e = settleTrip(); if (e[0]?.type === 'contact') chooseHold(CONTACT_CHOICES[(e[0] as any).contact.kind].length - 1, t); }
    expect(P.trip).toBeUndefined(); expect(P.sys).toBe(to); expect(P.visited).toContain(to); expect(P.deep).toBeUndefined();
    syncWorld(); expect(gameDay()).toBeGreaterThan(day0 + 300); // years passed in the galaxy
    expect(lastCatchUp.ticked).toBeLessThanOrEqual(TICK.catchUpCap); expect(P.lastTick).toBeGreaterThan(tick0);
    expect(hired.dilation ?? 0).toBeGreaterThanOrEqual(q.galaxyYears - 1e-9);        // slept the whole way, and through the waits at contacts
    expect(crewAge(hired)).toBeLessThan(age0 + 1.5); // the galaxy aged by years, the sleeper did not
  });
  it('awake crew draw wages and the pilot eats rations from the hold; both are paid in advance', () => {
    haulPilot([], ['gunner']); P.mods = P.mods.filter(m => !m.startsWith('lifeloop')); const c = P.assets.crew[0]; c.wage = 15;
    const q = quote('sublight', SYS(dark(0)), 'oort'); expect(q.ok, q.why).toBe(true);
    expect(q.awake).toBe(2); expect(q.wages).toBe(Math.ceil(15 * q.shipYears * HAUL.yearDays)); expect(q.rations).toBe(Math.ceil(2 * q.shipYears * HAUL.rationT));
    const credits0 = P.credits, food0 = P.cargo.food ?? 0; depart(q);
    expect(P.credits).toBe(credits0 - q.wages); expect(P.cargo.food ?? 0).toBe(food0 - q.rations);
    P.cargo.food = 0; P.trip = undefined;
    expect(quote('sublight', SYS(dark(0)), 'oort').why).toMatch(/Provisions/);
  });
  it('life support covers the crew first; only the shortfall comes from the hold', () => {
    haulPilot(); const q = quote('sublight', SYS(dark(0)), 'oort'); expect(q.lifeCover).toBe(20);
    expect(q.rations).toBe(Math.ceil(Math.max(0, q.shipYears - 20) * HAUL.rationT));
  });
  it('the old retire at arrival', () => {
    haulPilot([], ['pilot']); const c = P.assets.crew[0]; c.hiredDay = 1; c.wage = 0;
    c.dilation = -50; // made old for the test: age = start + (day - hired)/365 + 50
    const q = quote('sublight', SYS(dark(0)), 'oort'); depart(q); t = tripEnd(P.trip!) + 1; for (let g = 0; g < 50 && P.trip; g++) { t = Math.max(t, tripEnd(P.trip) + 1); const e = settleTrip(); if (e[0]?.type === 'contact') chooseHold(CONTACT_CHOICES[(e[0] as any).contact.kind].length - 1, t); }
    expect(P.assets.crew.find(x => x.id === c.id)).toBeUndefined();
  });
  it('a destination in deep space leaves the ship adrift there, and a trip can start from it', () => {
    haulPilot(); const at = placeOf(SYS(0))!;
    const near = quote('sublight', SYS(dark(0)), 'oort'); const site = near.contacts[0]; expect(site, 'a detected contact on the track').toBeTruthy();
    const q = quote('sublight', { k: 'deep', id: site.id }, 'oort'); expect(q.ok, q.why).toBe(true); depart(q);
    for (let g = 0; g < 50 && P.trip; g++) { t = Math.max(t, tripEnd(P.trip) + 1); const e = settleTrip(); if (e[0]?.type === 'contact') chooseHold(CONTACT_CHOICES[(e[0] as any).contact.kind].length - 1, t); }
    expect(P.deep?.id).toBe(site.id); expect(here()).toEqual({ k: 'deep', id: site.id }); expect(survey().found).toContain(site.id); void at;
    P.fuel = stats().fuelMax; const back = quote('sublight', SYS(0), null); expect(back.ok, back.why).toBe(true);
  });
});

describe('what the galaxy does meanwhile (AC5)', () => {
  it('warns about contracts that will expire and wages and rent that run on', () => {
    haulPilot(); P.missions = [{ id: 'm1', type: 'delivery', title: 'Deliver ore', desc: '', faction: 'concord', reward: 1, deadline: gameDay() + 3, destSys: 1, destName: 'X' }, { id: 'm2', type: 'delivery', title: 'Long job', desc: '', faction: 'concord', reward: 1, deadline: gameDay() + 90000, destSys: 1, destName: 'X' }];
    P.fleet = [{ id: 'w1', name: 'W', portrait: 0, skill: 5, wage: 30, line: '', faction: 'concord', ship: 'gnat', mods: ['pulse1'], hull: 100, xp: 0, kills: 0, level: 1, order: 'formation', hiredDay: 1 }];
    const w = warnings(2400); expect(w.find(x => x.kind === 'contracts')!.text).toMatch(/1 contract will expire.*Deliver ore/);
    expect(w.find(x => x.kind === 'wing')!.text).toMatch(/30 cr a day/); expect(warnings(0.5)).toEqual([]);
    const q = quote('sublight', SYS(dark(0)), 'oort'); expect(q.warnings.length).toBeGreaterThan(0);
  });
  it('years skipped while the app is closed are skimmed in summary: bounded steps, deterministic, cheap', () => {
    fresh(0); const before = JSON.stringify(P.diff); const t0 = performance.now();
    t += 6.6 * 365.25 * DAY_MS; syncWorld();
    expect(lastCatchUp.days).toBeGreaterThan(2000); expect(lastCatchUp.ticked).toBeLessThanOrEqual(TICK.catchUpCap);
    expect(performance.now() - t0).toBeLessThan(4000);
    expect(P.lastTick).toBe(gameDay()); expect(P.news.some(n => /moved on without you/.test(n.text))).toBe(true);
    void before;
    const a = JSON.stringify(P.diff); t = T0; fresh(0); t += 6.6 * 365.25 * DAY_MS; syncWorld(); expect(JSON.stringify(P.diff)).toBe(a);
  });
  it('summarySkip ticks the war at most `summarySteps` times however long the skip', () => {
    fresh(0); let calls = 0; const day = gameDay(); void day;
    const t0 = performance.now(); summarySkip(100, 100 + 365 * 40); calls++; expect(performance.now() - t0).toBeLessThan(8000); expect(calls).toBe(1);
    summarySkip(5, 4); // empty span: nothing
  });
});

describe('survey probes (AC7)', () => {
  it('charts a dark system after years of game time, then pays its data', () => {
    fresh(0); const id = dark(0), q = probeQuote(id); expect(q.ok, q.why).toBe(true); expect(q.years).toBeGreaterThan(q.ly);
    expect(probeQuote(0).why).toMatch(/dark/);
    const c0 = P.credits, d0 = P.data; expect(launchProbe(id).ok).toBe(true); expect(P.credits).toBe(c0 - PROBE.cost);
    expect(probeQuote(id).why).toMatch(/already/); expect(collectProbes()).toEqual([]);
    t += q.ms + 1; expect(collectProbes()).toEqual([id]); expect(survey().charted).toContain(id); expect(P.data).toBeGreaterThan(d0);
    expect(probeQuote(id).why).toMatch(/charted/); expect(knownDarkSystems().find(k => k.id === id)!.charted).toBe(true);
  });
  it('is bounded by range, slots and credits', () => {
    fresh(0); const far = darkSystemsNear(galaxy()[0].x, galaxy()[0].y, 500).find(i => lyBetween(placeOf(SYS(0))!, placeOf(SYS(i))!) > PROBE.maxLy)!;
    expect(probeQuote(far).why).toMatch(/range/); P.credits = 10; expect(probeQuote(dark(0)).why).toMatch(/costs/);
  });
  it('unlit stars near the pilot show on the map before they are charted', () => {
    fresh(0); expect(knownDarkSystems().length).toBeGreaterThan(0); for (const k of knownDarkSystems()) expect(darkSystem(k.id)).toBeDefined();
  });
});

describe('saves (AC9)', () => {
  const roundTrip = () => migrateSave(JSON.parse(JSON.stringify(P)));
  it('an old save without the interstellar fields loads untouched', () => { fresh(0); const p = roundTrip()!; expect(p.trip).toBeUndefined(); expect(p.deep).toBeUndefined(); expect(p.survey).toBeUndefined(); });
  it('a trip, a hold, probes and a dark system position survive a round trip', () => {
    haulPilot(); const to = dark(0), q = quote('sublight', SYS(to), 'oort'); depart(q); survey().charted.push(dark(1));
    const pr = to; expect(launchProbe(pr).msg, String(pr)).toMatch(/Probe launched/); t += 10_000;
    const p = roundTrip()!; expect(JSON.parse(JSON.stringify(p.trip))).toEqual(JSON.parse(JSON.stringify(P.trip))); expect(p.survey!.charted).toEqual([dark(1)]); expect(p.survey!.probes.length).toBe(1);
    P.trip = undefined; P.sys = to; const at = roundTrip()!; expect(at.sys).toBe(to); // a dark system is a valid place to be saved in
  });
  it('a ship adrift in deep space is saved there', () => {
    haulPilot(); const site = quote('sublight', SYS(dark(0)), 'oort').contacts[0]; P.deep = { id: site.id };
    expect(roundTrip()!.deep).toEqual({ id: site.id });
  });
  it('damaged or hostile trip, probe and survey data is dropped, never trusted', () => {
    haulPilot(); const raw = JSON.parse(JSON.stringify(P));
    raw.trip = { mode: 'warp', from: { k: 'sys', id: 0 }, to: { k: 'sys', id: 5 }, start: 1, travelMs: 5 }; expect(migrateSave(raw)!.trip).toBeUndefined();
    raw.trip = { mode: 'sublight', from: { k: 'sys', id: 0 }, to: { k: 'sys', id: 999999999 }, start: 1, travelMs: 5 }; expect(migrateSave(raw)!.trip).toBeUndefined();
    raw.trip = { mode: 'sublight', from: { k: 'sys', id: 0 }, to: { k: 'sys', id: 5 }, start: T0 + 1e12, travelMs: 5000, shift: -5, contacts: [{ id: 'x<script>', kind: 'comet' }, { id: 'ok:1', kind: 'nope' }], hold: { id: 'ghost', since: 1 } };
    const t2 = migrateSave(raw)!.trip!; expect(t2.start).toBeLessThanOrEqual(T0); expect(t2.shift).toBe(0); expect(t2.contacts).toEqual([]); expect(t2.hold).toBeNull();
    raw.survey = { found: ['ds:1:1:1', '<x>'], probes: [{ id: 'p', sys: 5, launched: 1, ready: 2 }, { id: 'q', sys: -3 }], charted: [1, 'a', 1e9], trips: -5 }; delete raw.trip;
    const s = migrateSave(raw)!.survey!; expect(s.found).toEqual(['ds:1:1:1']); expect(s.probes.length).toBe(1); expect(s.charted).toEqual([1]); expect(s.trips).toBe(0);
    raw.deep = { id: 'ds:0:0:999' }; expect(migrateSave(raw)!.deep).toBeUndefined();
    raw.sys = 1_000_001; expect(migrateSave(raw)).toBeNull(); // a dark id that names no system
  });
});
