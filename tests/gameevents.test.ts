import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { bus } from '../src/core/events';
import { P, newPlayer, addCargo, adjustRep } from '../src/sim/game/state';
import { accept, finish, abandon } from '../src/sim/game/missions';
import { sellCommodity, refine, repairHull } from '../src/sim/game/economy';
import { allSites } from '../src/sim/game/galaxy';
import { resolveDamage, isHostile } from '../src/sim/game/combat';
import { SHIP, WeaponDef } from '../src/data';
import { computeStats } from '../src/sim/game/state';

let log: [string, any][] = []; let offs: (() => void)[] = [];
const watch = (...types: (keyof import('../src/core/events').GameEvents)[]) => { for (const t of types) offs.push(bus.on(t, p => log.push([t, p]))); };
beforeEach(() => { log = []; newPlayer('T', 0); });
afterEach(() => { offs.forEach(f => f()); offs = []; });

const m = { id: 'e1', type: 'delivery' as const, title: 'T', desc: '', faction: 'concord', reward: 700, deadline: 50, destSys: 0, destName: 'X' };

describe('simulation emits game events', () => {
  it('cargo, credits and rep changes', () => {
    watch('cargoChanged', 'creditsChanged', 'repChanged');
    addCargo('food', 2);
    const site = allSites(0).find(s => s.services.includes('market'))!;
    sellCommodity(site, 'food', 2);
    adjustRep('concord', 3);
    const types = log.map(l => l[0]);
    expect(types).toContain('cargoChanged'); expect(types).toContain('creditsChanged'); expect(types).toContain('repChanged');
    expect(log.find(l => l[0] === 'repChanged')![1]).toEqual({ faction: 'concord', delta: 3 });
  });
  it('mission lifecycle', () => {
    watch('missionUpdated', 'creditsChanged');
    accept(m); finish(m);
    accept({ ...m, id: 'e2' }); abandon(P.missions.find(x => x.id === 'e2')!);
    expect(log.filter(l => l[0] === 'missionUpdated').map(l => l[1].state)).toEqual(['accepted', 'complete', 'accepted', 'failed']);
    expect(log.find(l => l[0] === 'creditsChanged')![1].delta).toBe(700);
  });
  it('a refine with no input emits nothing and unaffordable repair stays silent', () => {
    watch('creditsChanged', 'cargoChanged');
    expect(refine('ferrous', 'alloys', 2, 5)).toBe('');
    P.credits = 0; P.hull = 1; repairHull();
    expect(log).toEqual([]);
  });
});

describe('combat rules without three.js', () => {
  const ship = (faction: string, isPlayer = false) => ({ id: 1, def: SHIP.skiff, st: computeStats(SHIP.skiff, ['reactor1', 'shield1']), x: 0, z: 0, vx: 0, vz: 0, rot: 0, hull: 100, shield: 20, energy: 0, faction, isPlayer, ai: null, radius: 5, dead: false, angry: false, bounty: 0, cruiseF: 0 });
  const w = { shield: 1, hull: 1 } as WeaponDef;
  it('shield absorbs before hull, and the player takes 30% less from ships', () => {
    const t = ship('redwake'); const r = resolveDamage(t, 10, w, ship('concord'));
    expect(t.shield).toBe(10); expect(t.hull).toBe(100); expect(r.shieldHit).toBe(true);
    const p = ship('concord', true); resolveDamage(p, 100, null, ship('redwake')); expect(p.hull).toBeCloseTo(100 - 70 * (1 - p.st.resist));
  });
  it('pirates are hostile to the player until standing reaches 25', () => {
    const pirate = ship('redwake'); const p = ship('concord', true);
    P.rep.redwake = 0; expect(isHostile(p, pirate)).toBe(true);
    P.rep.redwake = 30; expect(isHostile(p, pirate)).toBe(false);
  });
});
