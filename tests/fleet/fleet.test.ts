// Wingman rules (design 8.1): candidates, hiring, cap, wages, levelling, repair, permadeath, save v4 round trip.
import { describe, it, expect, beforeEach } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import {
  candidates, hire, dismiss, hireBlock, fleetCap, maxFleetNow, MAX_FLEET, payWages, addXp, creditKill, loseWingman, repairCost, repairWingman, hullMaxOf,
  xpForLevel, setOrder, awardSurvival, wageFor, PORTRAITS, MAX_SKILL, WING_ORDERS, EPOCH_DAYS,
} from '../../src/sim/game/fleet';
import { migrateSave } from '../../src/save/migrate';
import { SHIP } from '../../src/content/tables';
import { SITE } from './helpers';

(globalThis as { localStorage?: unknown }).localStorage ??= { getItem: () => null, setItem() { }, removeItem() { } };
beforeEach(() => { newPlayer('Tester', 0); P.credits = 1e6; });

describe('cantina candidates', () => {
  it('same site and epoch give the same people; a new epoch gives new ones', () => {
    const a = candidates(SITE, 10), b = candidates(SITE, 10);
    expect(a).toEqual(b); expect(a).toHaveLength(3);
    const sameEpoch = candidates(SITE, 10 + 1), next = candidates(SITE, 10 + EPOCH_DAYS);
    expect(Math.floor(10 / EPOCH_DAYS) === Math.floor(11 / EPOCH_DAYS)).toBe(true);
    expect(sameEpoch).toEqual(a); expect(next.map(c => c.id)).not.toEqual(a.map(c => c.id));
    expect(candidates({ ...SITE, id: 'other' }, 10).map(c => c.name)).not.toEqual(a.map(c => c.name));
  });
  it('are well-formed: skill 1..10, drawn from real hulls and modules, portrait index in range', () => {
    for (let d = 1; d < 60; d += 3) for (const c of candidates(SITE, d)) {
      expect(c.skill).toBeGreaterThanOrEqual(1); expect(c.skill).toBeLessThanOrEqual(MAX_SKILL);
      expect(SHIP[c.ship]).toBeTruthy(); expect(SHIP[c.ship].role).toBe('war'); expect(c.mods.length).toBeGreaterThan(0);
      expect(c.portrait).toBeGreaterThanOrEqual(0); expect(c.portrait).toBeLessThan(PORTRAITS);
      expect(c.wage).toBe(wageFor(c.skill, SHIP[c.ship])); expect(c.fee).toBeGreaterThan(0); expect(c.name.length).toBeGreaterThan(3); expect(c.line.length).toBeGreaterThan(5);
    }
  });
  it('tech and faction shape the ships on offer', () => {
    const low = new Set<string>(), high = new Set<string>();
    for (let d = 1; d < 90; d += 3) { for (const c of candidates({ id: 's', faction: 'concord', tech: 1 }, d)) low.add(SHIP[c.ship].size + ''); for (const c of candidates({ id: 's', faction: 'concord', tech: 5 }, d)) high.add(SHIP[c.ship].size + ''); }
    expect([...low]).toEqual(['1']); expect(high.has('2')).toBe(true);
  });
});

describe('hire, dismiss, cap', () => {
  it('hire charges the fee, adds a wingman with full hull and a default order; dismiss removes them', () => {
    const [c] = candidates(SITE, 1), cr = P.credits;
    expect(hire(c).ok).toBe(true);
    expect(P.credits).toBe(cr - c.fee);
    const w = P.fleet[0]; expect(w).toMatchObject({ id: c.id, name: c.name, order: 'defend', level: 1, xp: 0, kills: 0, hull: hullMaxOf(w), hiredDay: P.day });
    expect(hireBlock(c)).toMatch(/Already/); expect(hire(c).ok).toBe(false);
    expect(dismiss(c.id).ok).toBe(true); expect(P.fleet).toHaveLength(0); expect(dismiss(c.id).ok).toBe(false);
  });
  it('cannot hire without credits', () => {
    const [c] = candidates(SITE, 1); P.credits = c.fee - 1;
    expect(hire(c).ok).toBe(false); expect(P.fleet).toHaveLength(0);
  });
  it('the cap grows with kills, never exceeds MAX_FLEET, and blocks hiring beyond it', () => {
    expect(MAX_FLEET).toBe(4);
    expect([0, 9, 10, 34, 35, 79, 80, 5000].map(fleetCap)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    P.kills = 0; expect(maxFleetNow()).toBe(1);
    const cs = candidates(SITE, 1);
    expect(hire(cs[0]).ok).toBe(true);
    expect(hire(cs[1]).ok).toBe(false); expect(hireBlock(cs[1])).toMatch(/Fleet full/);
    P.kills = 80; expect(hire(cs[1]).ok).toBe(true); expect(hire(cs[2]).ok).toBe(true);
    expect(hire(candidates(SITE, 4)[0]).ok).toBe(true);
    expect(P.fleet).toHaveLength(4); expect(hire(candidates(SITE, 7)[0]).ok).toBe(false);
  });
  it('orders are validated', () => {
    const [c] = candidates(SITE, 1); hire(c);
    for (const o of WING_ORDERS) { expect(setOrder(c.id, o)).toBe(true); expect(P.fleet[0].order).toBe(o); }
    expect(setOrder(c.id, 'nope' as never)).toBe(false); expect(setOrder('ghost', 'hold')).toBe(false);
  });
});

describe('wages', () => {
  it('are paid per elapsed day; an unpaid wingman walks out with a news line', () => {
    const [a, b] = candidates(SITE, 1); P.kills = 100; hire(a); hire(b);
    P.credits = 1e6; const cr = P.credits, due = (a.wage + b.wage) * 4;
    expect(payWages(1, 5)).toEqual([]); expect(P.credits).toBe(cr - due);
    P.credits = Math.max(a.wage, b.wage) * 2 - 1; const poor = P.fleet.find(w => w.wage === Math.max(a.wage, b.wage))!;
    const left = payWages(5, 7); expect(left.length).toBeGreaterThanOrEqual(1);
    expect(P.fleet.find(w => w.id === poor.id)).toBeUndefined();
    expect(P.news[0]).toMatchObject({ kind: 'player' }); expect(P.news[0].text).toMatch(/unpaid/);
  });
  it('no days, no wages', () => { const [a] = candidates(SITE, 1); hire(a); const cr = P.credits; payWages(5, 5); payWages(5, 3); expect(P.credits).toBe(cr); });
});

describe('levelling', () => {
  it('xp and kills level a wingman up: +1 skill and a bigger wage, capped at 10', () => {
    const [c] = candidates({ ...SITE, tech: 1 }, 1); hire(c); const w = P.fleet[0], skill = w.skill, wage = w.wage;
    expect(addXp(w, xpForLevel(1) - 1)).toBe(0); expect(w.level).toBe(1);
    expect(addXp(w, 1)).toBe(1); expect(w.level).toBe(2); expect(w.skill).toBe(Math.min(10, skill + 1));
    if (skill < 10) expect(w.wage).toBeGreaterThan(wage);
    addXp(w, 1e6); expect(w.level).toBe(10); expect(w.skill).toBe(10);
  });
  it('kills and surviving a jump give xp', () => {
    const [c] = candidates(SITE, 1); hire(c); const w = P.fleet[0];
    creditKill(c.id, 2); expect(w.kills).toBe(1); expect(w.xp).toBeGreaterThan(0);
    const xp = w.xp; awardSurvival(); expect(w.xp).toBeGreaterThan(xp); expect(creditKill('ghost', 1)).toBe(false);
  });
});

describe('repair and permadeath', () => {
  it('repair costs credits per missing hull point and restores full hull', () => {
    const [c] = candidates(SITE, 1); hire(c); const w = P.fleet[0];
    expect(repairCost(w)).toBe(0); expect(repairWingman(c.id).ok).toBe(false);
    w.hull = hullMaxOf(w) * 0.4; const cost = repairCost(w), cr = P.credits;
    expect(cost).toBeGreaterThan(0); expect(repairWingman(c.id).ok).toBe(true);
    expect(P.credits).toBe(cr - cost); expect(w.hull).toBe(hullMaxOf(w));
    w.hull = 1; P.credits = 0; expect(repairWingman(c.id).ok).toBe(false); expect(w.hull).toBe(1);
  });
  it('a lost wingman is gone for good, with a news line and log entry', () => {
    const [c] = candidates(SITE, 1); hire(c);
    const lost = loseWingman(c.id, 'Testland'); expect(lost?.name).toBe(c.name);
    expect(P.fleet).toHaveLength(0); expect(P.news[0].text).toContain(c.name); expect(P.news[0].text).toContain('Testland'); expect(P.log[0]).toContain('lost');
    expect(loseWingman(c.id)).toBeNull();
  });
});

describe('save v4 round trip', () => {
  it('fleet hull, wage, xp and orders survive a JSON save and migration', () => {
    const cs = candidates(SITE, 1); P.kills = 100; for (const c of cs) hire(c);
    P.fleet[0].hull = 7; P.fleet[0].xp = 11; P.fleet[1].order = 'hold'; P.fleet[1].kills = 3;
    const back = migrateSave(JSON.parse(JSON.stringify(P)));
    expect(back).not.toBeNull(); expect(back!.fleet).toEqual(P.fleet);
  });
});
