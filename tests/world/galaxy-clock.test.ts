// ISL-65 (Addendum D1): offline catch-up, protection while away, caps, and the clock anchor in saves.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import './helpers';
import { docked, hireRole } from '../assets/helpers';
import { fresh } from './helpers';
import { P, newPlayer, setPlayer, SAVE_VERSION } from '../../src/sim/game/state';
import { lastCatchUp, syncWorld, unpaidDays } from '../../src/sim/game/worldTick';
import { DAY_MS, dayAt, gameDay, setGameDay, setWallClock, pulse } from '../../src/sim/clock';
import { AWAY, TICK, WAGES } from '../../src/content/data/world';
import { STORAGE } from '../../src/content/data/crew';
import { SHIP } from '../../src/content/tables';
import { migrateSave, MIGRATIONS } from '../../src/save/migrate';
import { accept, arriveAt, finish } from '../../src/sim/game/missions';
import { buyShipParked, assignCaptain, crewById, ownedShip, parkedShipQuote, rentPerDay, setFleetRole, storeAt, storageCapOf } from '../../src/sim/game/assets';
import { missionStatus, startDialogue, currentDialogue, choose } from '../../src/sim/game/campaign';
import { chainView, chooseChain } from '../../src/sim/game/chains';
import { startExpedition } from '../../src/sim/game/expedition';
import { ownerStuckSave } from '../fixtures/owner-stuck-save';
import type { Wingman } from '../../src/sim/game/living';

const HOUR = DAY_MS; // GALAXY_TIME_RATIO = 24
const T0 = 1_800_000_000_000;
let t = T0;
beforeEach(() => { t = T0; setWallClock(() => t); Object.assign(lastCatchUp, { days: 0, ticked: 0, away: 0, ms: 0 }); });
afterEach(() => { setWallClock(() => 1_800_000_000_000); });
/** The app is closed for `days` galaxy days (= real hours), then the pilot comes back and the world looks at the clock. */
const awayFor = (days: number) => { t += days * HOUR; syncWorld(); };
/** The pilot stays in the game for `days` galaxy days, looking at the clock every quarter day (the game does it every second). */
const stay = (days: number) => { for (let i = 0; i < days * 4; i++) { t += HOUR / 4; syncWorld(); } };
const wing = (id: string, wage: number): Wingman => ({ id, name: `Pilot ${id}`, portrait: 0, skill: 5, wage, line: '', faction: 'concord', ship: 'gnat', mods: ['pulse1'], hull: 100, xp: 0, kills: 0, level: 1, order: 'formation', hiredDay: 1 });
const json = (o: unknown) => JSON.parse(JSON.stringify(o));

describe('the clock keeps running while the app is closed', () => {
  it('a reopened game is on the day the wall clock says, and the world catches up to it', () => {
    fresh(); expect(gameDay()).toBe(1); expect(P.lastTick).toBe(1);
    awayFor(7); expect(gameDay()).toBe(8); expect(P.lastTick).toBe(8);
    expect(lastCatchUp.days).toBe(7); expect(lastCatchUp.away).toBe(7); expect(lastCatchUp.ticked).toBe(7);
  });
  it('survives a real save round trip: the anchor is stored, the day counter is not', () => {
    fresh(); awayFor(3); const o = json(P);
    expect(o.gclock).toEqual({ epoch: P.gclock.epoch, seen: t }); expect(o.day).toBeUndefined();
    const closedAt = t; t += 20 * HOUR; // closed for 20 hours
    const p = migrateSave(o)!; setPlayer(p); expect(gameDay()).toBe(4 + 20); expect(dayAt(p.gclock.epoch, closedAt)).toBe(4);
    syncWorld(); expect(lastCatchUp.away).toBe(20); expect(p.lastTick).toBe(24);
  });
  it('a very long absence is bounded: at most TICK.catchUpCap days are simulated', () => {
    fresh(); awayFor(5000); expect(lastCatchUp.days).toBe(5000); expect(lastCatchUp.ticked).toBe(TICK.catchUpCap); expect(P.lastTick).toBe(5001);
  });
  it('catching up after a long absence stays within the time budget on a loaded save', () => {
    const site = docked(); P.fleet = [wing('a', 40), wing('b', 40), wing('c', 40), wing('d', 40)];
    for (let i = 0; i < 8; i++) { buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const sid = P.assets.ships[P.assets.ships.length - 1].id; assignCaptain(site, sid, hireRole(site, 'pilot')); setFleetRole(site, sid, i % 2 ? 'patrol' : 'scout'); }
    storeAt(site.id).cargo.ferrous = storageCapOf(site.id) + 50;
    syncWorld(); const t0 = performance.now(); awayFor(90 * 24); const ms = performance.now() - t0;
    expect(lastCatchUp.ticked).toBe(TICK.catchUpCap);
    // measured on this runner: tens of ms for the 60 capped days; the budget leaves ~40x for a phone-class CPU (design 11.1)
    console.log(`PERF catch-up: ${lastCatchUp.ticked} ticked days (${lastCatchUp.days} elapsed) with 8 job ships, 4 wingmen: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});

describe('protection while away', () => {
  it('wages are capped: a long absence costs at most AWAY.chargeDays of wages', () => {
    fresh(); P.fleet = [wing('a', 100)]; P.credits = 100000; awayFor(30);
    expect(P.credits).toBe(100000 - AWAY.chargeDays * 100);
  });
  it('nobody quits while away, even broke, and the unpaid-day counters never start', () => {
    fresh(); P.fleet = [wing('a', 100)]; P.credits = 0; awayFor(30);
    expect(P.fleet).toHaveLength(1); expect(unpaidDays('a')).toBe(0);
    // back in the foreground the rules are the old ones
    stay(WAGES.dismissAfter + 1);
    expect(P.fleet).toHaveLength(0);
  });
  it('docked crew go on leave: no wage, no unpaid days, no quitting', () => {
    const site = docked(); const id = hireRole(site, 'gunner'); const c = P.credits; const w = crewById(id)!.wage; P.credits = w * 10;
    awayFor(40); expect(P.credits).toBe(w * 10 - AWAY.chargeDays * w); expect(crewById(id)!.unpaid).toBe(0);
    P.credits = 0; awayFor(40); expect(crewById(id)).toBeDefined(); expect(crewById(id)!.unpaid).toBe(0); void c;
  });
  it('storage rent is capped and nothing is impounded while away', () => {
    const site = docked(); const st = storeAt(site.id); st.cargo.ferrous = storageCapOf(site.id) + 20; const rent = rentPerDay(site.id);
    P.credits = rent * 100; awayFor(60); expect(P.credits).toBe(rent * 100 - AWAY.chargeDays * rent);
    P.credits = 0; awayFor(60); expect(st.impound).toBeNull(); expect(st.unpaid).toBe(0); expect(st.mods).toBeDefined();
    // the same debt in the foreground does impound (the rule is unchanged while the pilot is here)
    stay(STORAGE.impoundAfter + 1);
    expect(st.impound).not.toBeNull();
  });
  it('nothing hostile touches an unattended ship: no raider losses or damage on job cycles while away, the old odds when present', () => {
    const run = (away: boolean) => {
      const site = docked(); buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const sid = P.assets.ships[0].id;
      assignCaptain(site, sid, hireRole(site, 'pilot')); expect(setFleetRole(site, sid, 'patrol').ok).toBe(true);
      const s = ownedShip(sid)!; const full = s.hull; syncWorld();
      if (away) awayFor(50); else stay(50);
      return { hull: s.hull, full, done: s.job?.done ?? 0 };
    };
    const away = run(true); expect(away.hull).toBe(away.full); expect(away.done).toBeGreaterThan(0); // it kept working
    const home = run(false); expect(home.hull).toBeLessThan(home.full);
  });
  it('an absence longer than the job capacity stays protected after save, reload and foreground ticks', () => {
    const site = docked(); buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const sid = P.assets.ships[0].id;
    assignCaptain(site, sid, hireRole(site, 'pilot')); expect(setFleetRole(site, sid, 'patrol').ok).toBe(true);
    syncWorld(); const full = ownedShip(sid)!.hull;
    awayFor(10_000);
    const p = migrateSave(json(P))!; setPlayer(p); // reload: the away window is gone, only the saved anchor remains
    stay(1);
    const s = p.assets.ships.find(x => x.id === sid)!;
    expect(s.hull).toBe(full); // no attack from the absence lands afterwards
    expect(s.job!.next).toBeGreaterThan(gameDay() - 20); // the schedule has caught up, nothing is left to replay
  });
  it('story missions have no real-time deadline: a campaign mission is still active, and completable, after a long absence', () => {
    const o = ownerStuckSave(); const p = migrateSave(json(o))!; setPlayer(p);
    expect(missionStatus('a1_02_wrong_crate')).toBe('active');
    awayFor(2000); expect(missionStatus('a1_02_wrong_crate')).toBe('active'); expect(p.story.obj['a1_02_wrong_crate']).toBeTruthy();
    // ...and it can still be played to the end: the expedition chain, then the debrief, ends in 'done'
    P.sys = p.story.obj['a1_02_wrong_crate'].sys;
    expect(startExpedition('derelict')!.chain).toBe('q_wreck');
    for (let g = 0; g < 50 && chainView('q_wreck'); g++) chooseChain('q_wreck', chainView('q_wreck')!.choices.find(x => x.available)!.index);
    expect(p.story.obj['a1_02_wrong_crate'].met).toBe(true);
    expect(startDialogue('a1_02_wrong_crate')?.phase).toBe('debrief');
    for (let i = 0; i < 10 && currentDialogue(); i++) choose(currentDialogue()!.choices[0].index);
    expect(missionStatus('a1_02_wrong_crate')).toBe('done');
  });
  it('contract deadlines are real time: a contract due in N galaxy days is due in N real hours, and lapses when that day ends', () => {
    const site = docked();
    const mk = (id: string) => ({ id, type: 'delivery' as const, title: 'Crates', desc: '', faction: site.faction, reward: 1000, deadline: gameDay() + 12, destSys: site.sysId, destName: 'Here', destSite: site.id, cargo: { id: 'food', qty: 1 } });
    accept(mk('on-time')); accept(mk('late'));
    const c0 = P.credits; stay(12); expect(gameDay()).toBe(13); // 12 real hours later it is the last day of the contract
    expect(finish(P.missions.find(m => m.id === 'on-time')!)).toMatch(/^Mission complete/); expect(P.credits).toBeGreaterThan(c0);
    stay(1); expect(gameDay()).toBe(14);
    expect(finish(P.missions.find(m => m.id === 'late')!)).toMatch(/deadline passed/);
  });
  it('the player closing the app does not stop contract deadlines: an absence past the deadline fails the contract on return', () => {
    const site = docked(); accept({ id: 'm', type: 'delivery', title: 'Crates', desc: '', faction: site.faction, reward: 1000, deadline: gameDay() + 5, destSys: site.sysId, destName: 'Here', destSite: site.id, cargo: { id: 'food', qty: 1 } });
    awayFor(8); expect(arriveAt(site).join(' ')).toMatch(/deadline passed/); expect(P.missions).toHaveLength(0);
  });
});

describe('save migration (v6, v7, v8 fixtures and a hand-damaged v9)', () => {
  const fixture = (n: string) => JSON.parse(readFileSync(`tests/fixtures/${n}.json`, 'utf8'));
  it('is save version 10 with one migration per step', () => { expect(SAVE_VERSION).toBe(13); expect(MIGRATIONS.length).toBe(12); });   // ISL-142: v12, ISL-145: v13
  it.each([['save-v1', 9], ['save-v6', 42], ['save-v7-m5', 42], ['save-v8-m55', 15]])('%s: the day counter becomes a clock anchor that reads the same day', (name, day) => {
    const raw = fixture(name); const p = migrateSave(raw)!; expect(p).toBeTruthy(); expect(p.v).toBe(SAVE_VERSION);
    const d = Number.isFinite(raw.day) ? raw.day : 1; expect(d).toBe(day);
    setPlayer(p); expect(gameDay()).toBe(Math.floor(d)); expect(dayAt(p.gclock.epoch, p.gclock.seen)).toBe(Math.floor(d));
    expect((p as any).day).toBeUndefined();
    // an old save has no wall time to catch up from: it resumes where it left, with no away days
    syncWorld(); expect(lastCatchUp.away).toBe(0);
  });
  it('a v8 save keeps its contract and its crew, and the contract is still due in the future', () => {
    const p = migrateSave(fixture('save-v8-m55'))!; setPlayer(p);
    expect(p.missions).toHaveLength(1); expect(p.missions[0].deadline).toBeGreaterThanOrEqual(gameDay());
    expect(p.assets.crew).toHaveLength(1); expect(p.lastTick).toBe(15);
  });
  it('an M5 v7 save keeps its campaign progress', () => {
    const raw = fixture('save-v7-m5'); const p = migrateSave(raw)!; setPlayer(p);
    expect(p.story.act).toBe(raw.story.act); expect(Object.keys(p.story.missions)).toEqual(Object.keys(raw.story.missions));
  });
  it('a migrated save then saved as v9 and reopened later is an absence, not a reset', () => {
    const p = migrateSave(fixture('save-v8-m55'))!; setPlayer(p); pulse(); const o = json(p);
    t += 6 * HOUR; const q = migrateSave(o)!; setPlayer(q); expect(gameDay()).toBe(21); syncWorld(); expect(lastCatchUp.away).toBe(6); expect(q.lastTick).toBe(21);
  });
  it('a damaged or future-dated clock falls back safely', () => {
    const o = json(newPlayerFor()); o.gclock = { epoch: 'x', seen: null }; const a = migrateSave(o)!; setPlayer(a); expect(gameDay()).toBe(Math.max(1, o.lastTick));
    const o2 = json(newPlayerFor()); o2.gclock = { epoch: T0 + 99 * HOUR, seen: T0 + 99 * HOUR }; const b = migrateSave(o2)!; setPlayer(b);
    expect(b.gclock.seen).toBeLessThanOrEqual(t); expect(gameDay()).toBe(1);
  });
});
function newPlayerFor() { newPlayer('Tester', 0); setGameDay(9); P.lastTick = 9; return P; }
