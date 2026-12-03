// Integration checks through the real arena and the real world tick (nothing mocked).
import { describe, it, expect } from 'vitest';
import { fleetArena } from './helpers';
import { P } from '../../src/sim/game/state';
import { galaxy } from '../../src/sim/game/galaxy';
import { SIM_DT } from '../../src/sim/units';
import { syncWorld, unpaidDays } from '../../src/sim/game/worldTick';
import { rearmCost } from '../../src/sim/game/economy';
import { gameDay, advanceGameDays } from '../../src/sim/clock';
import type { Arena } from '../../src/sim/game/arena';

/** ISL-145: jumps happen at gates. Puts the ship (and its wing, alongside) in the capture range of the gate to `hop`. */
function atGate(a: Arena, hop: number): void {
  const at = a.gatePos(a.gateTo(hop)!), p = a.player, dx = at.x - p.x, dz = at.z - p.z;
  for (const s of a.ships) if (s === p || s.wing) { s.x += dx; s.z += dz; }
}

describe('live M4 integration', () => {
  it('a jump charges exactly one wage per elapsed day', () => {
    const a = fleetArena(1); P.credits = 1e6; const credits = P.credits, day = gameDay(), wage = P.fleet[0].wage;
    P.lastTick = gameDay(); const hop = galaxy()[P.sys].links[0]; P.routeTo = hop; P.fuel = 50; atGate(a, hop); a.startJump();
    for (let i = 0; i < 480 && P.sys !== hop; i++) a.step(SIM_DT);
    expect(P.sys).toBe(hop); expect(P.credits).toBe(credits - wage * (gameDay() - day));
  });
  it('a broke wingman is kept through the first unpaid day', () => {
    fleetArena(1); P.credits = 0; P.lastTick = gameDay(); advanceGameDays(1); syncWorld();
    expect(P.fleet).toHaveLength(1); expect(unpaidDays(P.fleet[0].id)).toBe(1);
  });
  it('refuel charges the ammunition cost', () => {
    const a = fleetArena(0); P.credits = 1e6; for (const m of a.player.combat.mounts) if (Number.isFinite(m.maxRounds)) m.rounds = 0;
    const cost = rearmCost(a.player.combat.mounts), credits = P.credits; expect(cost).toBeGreaterThan(0);
    a.refuel(); expect(P.credits).toBe(credits - cost);
  });
  it('refuel with no credits leaves magazines short', () => {
    const a = fleetArena(0); P.credits = 0; for (const m of a.player.combat.mounts) if (Number.isFinite(m.maxRounds)) m.rounds = 0;
    a.refuel(); expect(P.credits).toBe(0);
    expect(a.player.combat.mounts.some(m => Number.isFinite(m.maxRounds) && m.rounds < m.maxRounds)).toBe(true);
  });
  it('nonlethal assault posts a bounty once and burns a forged identity', () => {
    const a = fleetArena(0); const v = a.spawn('trader', 'concord', a.player.x + 500, a.player.z);
    P.rep.concord = 0; P.bounty = {}; P.fakeUntil = gameDay() + 10;
    a.damage(v, 1, null, a.player);
    expect(v.dead).toBe(false); const b1 = P.bounty.concord ?? 0; expect(b1).toBeGreaterThan(0); expect(P.fakeUntil).toBe(0);
    a.damage(v, 1, null, a.player); expect(P.bounty.concord).toBe(b1);
  });
});
