// World tick (ISL-39): idempotence, catch-up cap, wages, bus handlers, call sites, save round-trip of every M4 field.
import { describe, it, expect, beforeEach } from 'vitest';
import { TICK, WAGES, WAR, LAW } from '../../src/content/data/world';
import { NEWS_CAP, Wingman } from '../../src/sim/game/living';
import { P, callRescue, skimPass, stats } from '../../src/sim/game/state';
import { RNG } from '../../src/core/util';
import { bus } from '../../src/core/events';
import { syncWorld, registerWorldHandlers, unpaidDays, payWages } from '../../src/sim/game/worldTick';
import { controlOf, systemOwner, applyWarEffort } from '../../src/sim/game/war';
import { legalStatus } from '../../src/sim/game/law';
import { pushNews, newsFor } from '../../src/sim/game/news';
import { addEvent } from '../../src/sim/game/worldEvents';
import { recordTrade } from '../../src/sim/game/market';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { migrateSave } from '../../src/save/migrate';
import { fresh, lawfulFront, lawfulMarket } from './helpers';
import { gameDay, setGameDay } from '../../src/sim/clock';

beforeEach(() => { fresh(); });
const snap = () => JSON.stringify({ d: P.diff, n: P.news, e: P.worldEvents, b: P.bounty, c: P.credits, f: P.fleet, dp: P.depth });
const wing = (id: string, wage: number): Wingman => ({ id, name: `Pilot ${id}`, portrait: 0, skill: 5, wage, line: '', faction: 'concord', ship: 'gnat', mods: ['pulse1'], hull: 100, xp: 0, kills: 0, level: 1, order: 'formation', hiredDay: 1 });

describe('syncWorld', () => {
  it('is idempotent: a second call on the same day changes nothing', () => {
    setGameDay(40); syncWorld(); const a = snap(); expect(P.lastTick).toBe(40);
    syncWorld(); syncWorld(); expect(snap()).toBe(a);
  });
  it('processes each day exactly once, so stepping day by day equals one catch-up', () => {
    for (let d = 2; d <= 50; d++) { setGameDay(d); syncWorld(); } const stepped = snap();
    fresh(); setGameDay(50); syncWorld(); expect(snap()).toBe(stepped);
  });
  it('caps catch-up at TICK.catchUpCap days', () => {
    P.credits = 1e6; P.fleet = [wing('w1', 10)];
    setGameDay(1 + 500); syncWorld();
    expect(P.lastTick).toBe(501); expect(P.credits).toBe(1e6 - 10 * TICK.catchUpCap);
  });
  it('never runs backwards and needs a player', () => {
    P.lastTick = 10; setGameDay(5); const a = snap(); syncWorld(); expect(snap()).toBe(a); expect(P.lastTick).toBe(10);
  });
  it('is called by the sim paths that move gameDay() (rescue, skimming)', () => {
    P.fuel = 0; callRescue(); expect(P.lastTick).toBe(gameDay());
    const giant = systemDetail(P.sys).bodies.find(b => b.sub === 'gas' || b.sub === 'icegiant');
    if (giant) { skimPass(stats(), giant.id, new RNG(1)); expect(P.lastTick).toBe(gameDay()); }
  });
});

describe('wages', () => {
  it('pays each wingman per day and never takes credits below 0', () => {
    P.fleet = [wing('a', 100), wing('b', 50)]; P.credits = 1000; setGameDay(5); syncWorld();
    expect(P.credits).toBe(1000 - 4 * 150);
    P.credits = 120; payWages(6); expect(P.credits).toBe(20); expect(unpaidDays('b')).toBe(1);
  });
  it('three unpaid days and the pilot walks, with a news line', () => {
    P.fleet = [wing('a', 500)]; P.credits = 0;
    payWages(2); payWages(3); expect(P.fleet).toHaveLength(1); expect(unpaidDays('a')).toBe(WAGES.dismissAfter - 1);
    payWages(4); expect(P.fleet).toHaveLength(0); expect(P.news[0].kind).toBe('player'); expect(P.news[0].text).toContain('Pilot a');
    expect(P.credits).toBe(0);
  });
  it('paying again clears the unpaid count', () => {
    P.fleet = [wing('a', 500)]; P.credits = 0; payWages(2); P.credits = 600; payWages(3); expect(unpaidDays('a')).toBe(0);
  });
});

describe('bus handlers', () => {
  it('a player kill of a lawful ship is murder; of a claimant moves control in the current system; unsubscribe works', () => {
    const off = registerWorldHandlers(); const { sys, owner } = lawfulFront(); P.sys = sys;
    const c0 = controlOf(sys, owner);
    bus.emit('shipDestroyed', { shipId: '1', size: 2, faction: owner, byPlayer: true });
    expect(controlOf(sys, owner)).toBeCloseTo(c0 - WAR.killShift * 2, 5);
    expect(P.bounty[owner]).toBe(LAW.crimes.murder.bounty + LAW.valuePerSize[2] * LAW.crimes.murder.perValue);
    bus.emit('shipDestroyed', { shipId: '2', size: 1, faction: owner, byPlayer: false });
    expect(P.bounty[owner]).toBe(LAW.crimes.murder.bounty + LAW.valuePerSize[2] * LAW.crimes.murder.perValue);
    bus.emit('shipDestroyed', { shipId: '3', size: 1, faction: 'redwake', byPlayer: true }); expect(P.bounty.redwake).toBeUndefined();
    off(); const b = P.bounty[owner];
    bus.emit('shipDestroyed', { shipId: '4', size: 1, faction: owner, byPlayer: true }); expect(P.bounty[owner]).toBe(b);
  });
  it('arrival ticks the world; entering a capital while wanted there is trespass', () => {
    const off = registerWorldHandlers();
    const cap = galaxy().find(s => s.capital && s.faction === 'concord')!;
    setGameDay(9); bus.emit('jumpArrived', { systemId: cap.id }); expect(P.lastTick).toBe(9);
    P.bounty.concord = LAW.wantedBounty; expect(legalStatus('concord')).toBe('wanted');
    bus.emit('jumpArrived', { systemId: cap.id }); expect(P.bounty.concord).toBe(LAW.wantedBounty + LAW.crimes.trespass.bounty);
    off();
  });
});

describe('news', () => {
  it('is newest first, deduplicated per day and capped at NEWS_CAP; newsFor filters by system', () => {
    for (let i = 0; i < NEWS_CAP + 10; i++) pushNews({ day: i, kind: 'market', text: `line ${i}`, sys: i % 2 });
    pushNews({ day: NEWS_CAP + 9, kind: 'market', text: `line ${NEWS_CAP + 9}`, sys: 1 });
    expect(P.news).toHaveLength(NEWS_CAP); expect(P.news[0].text).toBe(`line ${NEWS_CAP + 9}`);
    pushNews({ day: 1, kind: 'war', text: 'galaxy-wide' });
    expect(newsFor(0).every(n => n.sys === 0 || n.sys === undefined)).toBe(true); expect(newsFor().length).toBe(NEWS_CAP);
  });
});

describe('save round-trip of every M4 field', () => {
  it('war diff, news, events, depth, bounty, fleet, insurance, transponder, lastTick and war contracts survive', () => {
    const { sys, owner, enemy } = lawfulFront();
    applyWarEffort(sys, owner, -30); applyWarEffort(sys, enemy, 30); expect(systemOwner(sys)).toBe(enemy);
    addEvent('plague', 3, gameDay(), 4); recordTrade(lawfulMarket(), 'food', 50, 'sell');
    P.bounty.concord = 1234; P.fleet = [wing('w1', 40)]; P.insured = true; P.fakeUntil = 30; setGameDay(12); syncWorld();
    P.missions.push({ id: 'war1', type: 'bounty', title: 'Convoy', desc: '', faction: owner, reward: 5000, deadline: 60, destSys: sys, destName: 'x', targetName: 't', targetShip: 'gnat', war: { sys, faction: enemy, amount: -10 } });
    const before = JSON.parse(JSON.stringify(P));
    const p = migrateSave(JSON.parse(JSON.stringify(P)))!;
    for (const k of ['diff', 'news', 'worldEvents', 'depth', 'bounty', 'fleet', 'insured', 'fakeUntil', 'lastTick', 'missions'] as const) expect(p[k], k).toEqual(before[k]);
  });
});
