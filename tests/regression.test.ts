// Regression tests for the ISL-16 assessment exploits. Each test failed against the code on main before ISL-17.
import { describe, it, expect, beforeEach } from 'vitest';
import { SHIP, MODULE, FACTIONS } from '../src/data';
import { RNG } from '../src/core/util';
import {
  P, newPlayer, cleanName, cargoUsed, cargoFree, computeStats, stats, shipValue, shipQuote, buyShip,
  unfitBlock, callRescue, strandedFuel, skimPass, skimEfficiency, SAVE_VERSION, Mission,
} from '../src/sim/game/state';
import { save, load } from '../src/save/store';
import { migrateSave } from '../src/save/migrate';
import { finish, arriveAt } from '../src/sim/game/missions';
import { EVENTS, choiceBlock } from '../src/events';
import { gameDay, setGameDay, advanceGameDays } from '../src/sim/clock';

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k),
};
const KEY = 'driftline.save.v1';

const mission = (o: Partial<Mission>): Mission => ({
  id: 'm1', type: 'delivery', title: 'T', desc: '', faction: 'concord', reward: 1000, deadline: 50, destSys: 0, destName: 'X', ...o,
});

beforeEach(() => { store.clear(); newPlayer('Tester', 0); });

describe('1. shipyard trade-in', () => {
  const others = Object.keys(SHIP).filter(id => id !== 'skiff' && SHIP[id].tech <= 3 && !SHIP[id].faction);
  it('buying and selling back never increases credits', () => {
    P.credits = 5e6;
    for (const id of others) {
      newPlayer('T', 0); P.credits = 5e6; P.xp.combat = 1e6; const start = P.credits; // rank 20: this checks trade-in, not rank gates
      expect(buyShip(id, 3).ok).toBe(true);
      expect(buyShip('skiff', 3).ok).toBe(true);
      expect(P.credits, `${id} round trip`).toBeLessThanOrEqual(start);
    }
  });
  it('quote includes the standard fit that comes with the new ship', () => {
    const d = SHIP[others[0]]; const q = shipQuote(d, 3);
    expect(q.net).toBe(d.cost + q.mods.reduce((n, m) => n + MODULE[m].cost, 0) - shipValue());
  });
  it('a purchase does not repair or refuel the ship', () => {
    P.credits = 5e6; const id = others[0];
    const old = stats(); P.hull = old.hullMax * 0.4; P.fuel = old.fuelMax * 0.25;
    expect(buyShip(id, 3).ok).toBe(true);
    const now = stats();
    expect(P.hull / now.hullMax).toBeCloseTo(0.4, 5);
    expect(P.fuel / now.fuelMax).toBeCloseTo(0.25, 5);
  });
});

describe('2. mining contracts and cargoUsed', () => {
  it('does not count mining contract tonnage on top of the ore in the hold', () => {
    P.cargo = { ferrous: 10 };
    P.missions = [mission({ type: 'mining', cargo: { id: 'ferrous', qty: 10 } })];
    expect(cargoUsed()).toBe(10);
  });
  it('still counts delivery cargo', () => {
    P.missions = [mission({ cargo: { id: 'food', qty: 7 } })];
    expect(cargoUsed()).toBe(7);
  });
  it('a full hold of ore completes the mining contract', () => {
    const free = cargoFree(); P.cargo = { ferrous: free };
    P.missions = [mission({ type: 'mining', destSite: 's1', cargo: { id: 'ferrous', qty: free } })];
    expect(cargoFree()).toBe(0);
    const msgs = arriveAt({ id: 's1' } as any);
    expect(msgs[0]).toMatch(/Mission complete/);
    expect(P.missions).toHaveLength(0);
  });
});

describe('3. saving a destroyed ship', () => {
  it('save() refuses to write while hull <= 0', () => {
    save(); expect(store.has(KEY)).toBe(true); store.clear();
    P.hull = 0; save(); expect(store.has(KEY)).toBe(false);
    P.hull = -5; save(); expect(store.has(KEY)).toBe(false);
  });
  it('a dead-ship save already on disk is repaired, not loaded with zero hull', () => {
    store.set(KEY, JSON.stringify({ ...P, hull: 0 }));
    const p = load()!;
    expect(p.hull).toBeGreaterThan(0);
  });
});

describe('4. out-of-fuel rescue', () => {
  it('a stranded ship with no credits can call a rescue and jump again', () => {
    P.fuel = 0; P.credits = 0; const day = gameDay();
    expect(strandedFuel()).toBe(true);
    const r = callRescue();
    expect(r.ok).toBe(true);
    expect(strandedFuel()).toBe(false);
    expect(P.credits).toBe(0);
    expect(gameDay()).toBe(day); // a distress call costs no game time: the clock only runs on the wall clock
  });
  it('charges a fee when affordable, never more than the credits held', () => {
    P.fuel = 0; P.credits = 100000; callRescue();
    expect(P.credits).toBeLessThan(100000);
    expect(P.credits).toBeGreaterThanOrEqual(0);
  });
  it('is refused when the ship can still jump', () => {
    P.fuel = stats().fuelMax; expect(callRescue().ok).toBe(false);
  });
});

describe('7. gas giant skimming', () => {
  it('Helium-3 runs out after repeated passes and passes cost no game time', () => {
    P.mods = [...P.mods, 'scoop1']; const st = computeStats(SHIP[P.ship], P.mods); expect(st.scoop).toBeGreaterThan(0);
    P.cargo = {}; P.fuel = 0; const day = gameDay(); let he = 0;
    for (let i = 0; i < 30; i++) { P.cargo = {}; he += skimPass(st, 'gg1', new RNG(i)).helium; P.hull = st.hullMax; }
    expect(gameDay()).toBe(day);
    expect(he).toBeLessThanOrEqual(3 * 3 * st.scoop); // at most ~3 productive passes, not 30
    expect(skimEfficiency('gg1')).toBe(0);
  });
  it('recovers after a rest period', () => {
    P.mods = [...P.mods, 'scoop1']; const st = computeStats(SHIP[P.ship], P.mods);
    for (let i = 0; i < 5; i++) skimPass(st, 'gg2', new RNG(i));
    expect(skimEfficiency('gg2')).toBe(0);
    advanceGameDays(20); expect(skimEfficiency('gg2')).toBe(1);
  });
});

describe('8. save validation and migration', () => {
  it('round-trips a valid save', () => {
    save(); const p = load()!; expect(p.v).toBe(SAVE_VERSION); expect(p.name).toBe('Tester'); expect(p.credits).toBe(P.credits);
  });
  it('migrates a v1 save to the current version', () => {
    const v1: any = { ...JSON.parse(JSON.stringify(P)), v: 1 }; delete v1.rescues;
    const p = migrateSave(v1)!; expect(p.v).toBe(SAVE_VERSION); expect(p.rescues).toBe(0);
  });
  it.each([
    ['null', null], ['array', []], ['string', 'x'], ['future version', { v: 99 }], ['version 0', { v: 0 }], ['unknown ship', { v: 1, ship: 'nope' }],
  ])('rejects %s', (_n, raw) => { expect(migrateSave(raw)).toBeNull(); });
  it('rejects bad system index and empty modules', () => {
    expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), sys: 99999 })).toBeNull();
    expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), mods: ['bogus'] })).toBeNull();
  });
  it('repairs malformed fields', () => {
    const bad: any = { ...JSON.parse(JSON.stringify(P)), credits: 'lots', fuel: NaN, cargo: { food: -4, unobtainium: 9, ice: 3.7 }, missions: [{ nope: 1 }, 5], hull: -10, rep: 'x', log: [1, 'ok'] };
    const p = migrateSave(bad)!;
    expect(p.credits).toBe(0); expect(Number.isFinite(p.fuel)).toBe(true); expect(p.hull).toBeGreaterThan(0);
    expect(p.cargo).toEqual({ ice: 3 }); expect(p.missions).toEqual([]); expect(p.log).toEqual(['ok']);
    for (const f of FACTIONS) expect(typeof p.rep[f.id]).toBe('number');
  });
  it('discards type-incomplete missions so docking cannot throw', () => {
    const base = { id: 'x', faction: 'concord', reward: 10, deadline: 99, destSys: 0, title: 'T', desc: '', destName: 'X' };
    const bad = [
      { ...base, type: 'mining', destSite: 's' }, { ...base, type: 'delivery', destSite: 's' }, { ...base, type: 'smuggle', destSite: 's' },
      { ...base, type: 'mining', cargo: { id: 'ice', qty: 2 } }, { ...base, type: 'passenger', destSite: 's' },
      { ...base, type: 'bounty', targetShip: 'nope' }, { ...base, type: 'survey' },
    ];
    const p = migrateSave({ ...JSON.parse(JSON.stringify(P)), missions: bad })!;
    expect(p.missions).toEqual([]);
  });
  it('a malformed mining mission in a save does not crash arrival', () => {
    const m: any = { ...mission({ type: 'mining', destSite: 's1' }) }; // no cargo
    store.set(KEY, JSON.stringify({ ...JSON.parse(JSON.stringify(P)), missions: [m] }));
    load();
    expect(() => arriveAt({ id: 's1' } as any)).not.toThrow();
  });
  it('load() returns null for unparseable JSON', () => { store.set(KEY, '{not json'); expect(load()).toBeNull(); });
  it('clamps hull and fuel to the ship maximum', () => {
    const p = migrateSave({ ...JSON.parse(JSON.stringify(P)), hull: 1e9, fuel: 1e9 })!; const st = stats();
    expect(p.hull).toBe(st.hullMax); expect(p.fuel).toBe(st.fuelMax);
  });
});

describe('deadlines', () => {
  it.each(['bounty', 'survey'] as const)('a %s contract completed after its deadline pays nothing', type => {
    setGameDay(20); const m = mission({ type, deadline: 10, reward: 5000, done: true }); P.missions = [m]; const c = P.credits;
    expect(finish(m)).toMatch(/failed/);
    expect(P.credits).toBe(c); expect(P.missions).toHaveLength(0);
  });
  it('on-time completion still pays', () => {
    setGameDay(5); const m = mission({ type: 'bounty', deadline: 10, reward: 5000, done: true }); P.missions = [m]; const c = P.credits;
    finish(m); expect(P.credits).toBe(c + 5000);
  });
  it('arriveAt expires done-but-late contracts instead of paying them', () => {
    setGameDay(20); P.missions = [mission({ type: 'survey', deadline: 10, done: true })]; const c = P.credits;
    arriveAt({ id: 'x' } as any); expect(P.credits).toBe(c);
  });
});

describe('cabins and passengers', () => {
  it('cannot sell the last cabin module while carrying passengers', () => {
    P.ship = 'solace'; P.mods = ['reactor1', 'cabins1'];
    const idx = P.mods.indexOf('cabins1'); expect(computeStats(SHIP.solace, P.mods).cabins).toBeGreaterThan(0);
    P.missions = [mission({ type: 'passenger', pax: 2 })];
    expect(unfitBlock(idx)).toMatch(/passengers/);
  });
  it('can sell it with no passengers', () => {
    P.ship = 'solace'; P.mods = ['reactor1', 'cabins1']; expect(unfitBlock(P.mods.indexOf('cabins1'))).toBe('');
  });
});

describe('player name', () => {
  it('strips markup from names', () => {
    expect(cleanName('<img src=x onerror=alert(1)>')).not.toMatch(/[<>]/);
    expect(cleanName('<>&"\'')).toBe('Pilot'); expect(cleanName(undefined)).toBe('Pilot'); expect(cleanName('a'.repeat(50))).toHaveLength(18);
  });
  it('newPlayer and loaded saves are sanitised', () => {
    newPlayer('<b>x</b>', 0); expect(P.name).not.toMatch(/[<>]/);
    expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), name: '<script>' })!.name).not.toMatch(/[<>]/);
  });
});

describe('"buy their finds" event', () => {
  const choice = EVENTS.find(e => e.id === 'scav')!.choices.find(c => c.label.includes('buy their finds'))!;
  it('is unavailable with no credits', () => { expect(choiceBlock(choice, 0, {})).not.toBe(''); });
  it('is available when the player can cover the worst-case price', () => { expect(choiceBlock(choice, 2600, {})).toBe(''); });
  it('every choice that can cost credits requires them', () => {
    for (const e of EVENTS) for (const c of e.choices)
      if (c.outcomes.some(o => o.credits && o.credits[0] < 0)) expect(c.cost, `${e.id}: ${c.label}`).toBeGreaterThanOrEqual(-Math.min(...c.outcomes.map(o => o.credits?.[0] ?? 0)));
  });
});
