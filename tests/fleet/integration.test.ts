// M4 wiring in the arena (ISL-40 phase 2): law spawns, traffic faction, world sync on jumps, police summons, and how
// wingmen behave around the law. The world modules are mocked to their contract; their own behaviour is tested elsewhere.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const hooks = vi.hoisted(() => ({ law: [] as unknown[], traffic: null as null | string, synced: 0 }));
vi.mock('../../src/sim/game/law', async orig => ({ ...(await orig<typeof import('../../src/sim/game/law')>()), lawSpawns: () => hooks.law }));
vi.mock('../../src/sim/game/war', async orig => { const m = await orig<typeof import('../../src/sim/game/war')>(); return { ...m, trafficFaction: (id: number) => hooks.traffic ?? m.trafficFaction(id) }; });
vi.mock('../../src/sim/game/worldTick', () => ({ syncWorld: () => { hooks.synced++; }, registerWorldHandlers: () => () => { } }));

import { P } from '../../src/sim/game/state';
import type { SimShip } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import { PARKED } from '../combat/scenarios';
import { fleetArena, run, wings, dist } from './helpers';
import { galaxy } from '../../src/sim/game/galaxy';
import { gameDay } from '../../src/sim/clock';
import type { Arena } from '../../src/sim/game/arena';

/** ISL-145: jumps happen at gates. Puts the ship (and its wing, alongside) in the capture range of the gate to `hop`. */
function atGate(a: Arena, hop: number): void {
  const at = a.gatePos(a.gateTo(hop)!), p = a.player, dx = at.x - p.x, dz = at.z - p.z;
  for (const s of a.ships) if (s === p || s.wing) { s.x += dx; s.z += dz; }
}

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
    // Pin the cop's target each step: left alone its AI soon retargets a wingman, which they rightly answer.
    const chase = (t: SimShip, steps: number) => { for (let i = 0; i < steps; i++) { cop.ai!.tgt = t; run(a, 1); } };
    chase(a.player, 60 * 10);
    expect(wings(a).every(s => s.wing!.tgt !== cop)).toBe(true);
    chase(wings(a)[0], 60 * 2); // it turns on a wingman: now they return fire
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
  it('a jump costs no game time, syncs the world and awards survival xp', () => {
    const a = fleetArena(1); P.credits = 1e6; const day = gameDay(), xp = P.fleet[0].xp, hop = galaxy()[P.sys].links[0];
    P.routeTo = hop; a.player.hull = a.player.st.hullMax; P.fuel = 50; atGate(a, hop); a.startJump();
    for (let i = 0; i < 60 * 8 && a.jumping >= 0 && P.sys !== hop; i++) a.step(SIM_DT);
    expect(P.sys).toBe(hop); expect(gameDay()).toBe(day); expect(hooks.synced).toBeGreaterThanOrEqual(1);
    expect(P.fleet[0].xp).toBeGreaterThan(xp);
    expect(wings(a)).toHaveLength(1); // they came through the jump with the player
  });
});
