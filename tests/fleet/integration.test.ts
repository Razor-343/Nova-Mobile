// M4 wiring in the arena (ISL-40 phase 2): law spawns, traffic faction, world sync on jumps, police summons, and how
// wingmen behave around the law. The world modules are mocked to their contract; their own behaviour is tested elsewhere.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const hooks = vi.hoisted(() => ({ law: [] as unknown[], traffic: null as null | string, synced: 0 }));
vi.mock('../../src/sim/game/law', async orig => ({ ...(await orig<typeof import('../../src/sim/game/law')>()), lawSpawns: () => hooks.law }));
vi.mock('../../src/sim/game/war', async orig => { const m = await orig<typeof import('../../src/sim/game/war')>(); return { ...m, trafficFaction: (id: number) => hooks.traffic ?? m.trafficFaction(id) }; });
vi.mock('../../src/sim/game/worldTick', () => ({ syncWorld: () => { hooks.synced++; }, registerWorldHandlers: () => () => { } }));

import { P } from '../../src/sim/game/state';
import { SIM_DT } from '../../src/sim/units';
import { PARKED } from '../combat/scenarios';
import { fleetArena, run, wings, dist } from './helpers';
import { galaxy } from '../../src/sim/game/galaxy';

beforeEach(() => { hooks.law = []; hooks.traffic = null; hooks.synced = 0; });

describe('law spawns', () => {
  it('police and bounty hunters from lawSpawns() appear; hunters are angry and go for the player', () => {
    hooks.law = [{ role: 'hunter', faction: 'hegemony', count: 2, maxSize: 1, hunting: true }, { role: 'police', faction: 'concord', count: 1, maxSize: 1, hunting: false }];
    const a = fleetArena(0); a.load(P.sys, -1);
    const law = a.ships.filter(s => s.law);
    expect(law).toHaveLength(3);
    const hunters = law.filter(s => s.name.startsWith('Bounty hunter')); expect(hunters).toHaveLength(2);
    for (const h of hunters) { expect(h.angry).toBe(true); expect(h.ai!.tgt).toBe(a.player); expect(a.hostile(a.player, h)).toBe(true); }
    expect(law.filter(s => s.name.startsWith('Police'))[0].angry).toBe(false);
  });
  it('wingmen do not start a fight with the law but defend themselves against it', () => {
    const a = fleetArena(2); a.orderAllWings('attack');
    const cop = a.spawn('patrol', 'concord', PARKED.x + 900, PARKED.z); cop.law = true; cop.angry = true; cop.hull = 1e6; a.target = cop;
    cop.ai!.tgt = a.player; run(a, 60 * 10);
    expect(wings(a).every(s => s.wing!.tgt !== cop)).toBe(true);
    cop.ai!.tgt = wings(a)[0]; run(a, 60 * 2); // it turns on a wingman: now they return fire
    expect(wings(a).some(s => s.wing!.tgt === cop)).toBe(true);
  });
  it('summonPolice drops hunting police near the player', () => {
    const a = fleetArena(0); a.summonPolice('concord', 2);
    const cops = a.ships.filter(s => s.law); expect(cops).toHaveLength(2);
    for (const c of cops) { expect(c.angry).toBe(true); expect(c.ai!.tgt).toBe(a.player); expect(dist(c, a.player)).toBeLessThan(2500); }
  });
});

describe('traffic and world sync', () => {
  it('lane traffic comes from trafficFaction(), not the seeded owner', () => {
    const own = galaxy().find(s => s.faction === 'concord' && !s.capital)!;
    hooks.traffic = 'hegemony';
    const a = fleetArena(0); a.load(own.id, -1);
    const traders = a.ships.filter(s => s.ai?.role === 'trader' || s.ai?.role === 'patrol');
    expect(traders.length).toBeGreaterThan(0);
    const mine = traders.filter(s => s.faction === 'hegemony').length;
    expect(mine).toBeGreaterThan(traders.length / 2);
  });
  it('a jump advances the day and syncs the world, pays wages and awards survival xp', () => {
    const a = fleetArena(1); P.credits = 1e6; const credits = P.credits, day = P.day, xp = P.fleet[0].xp, hop = galaxy()[P.sys].links[0];
    P.routeTo = hop; a.player.hull = a.player.st.hullMax; P.fuel = 50; a.startJump();
    for (let i = 0; i < 60 * 8 && a.jumping >= 0 && P.sys !== hop; i++) a.step(SIM_DT);
    expect(P.sys).toBe(hop); expect(P.day).toBeGreaterThan(day); expect(hooks.synced).toBeGreaterThanOrEqual(1);
    expect(P.credits).toBe(credits - P.fleet[0].wage * (P.day - day)); expect(P.fleet[0].xp).toBeGreaterThan(xp);
    expect(wings(a)).toHaveLength(1); // they came through the jump with the player
  });
});
