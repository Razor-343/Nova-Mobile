// Balance sim gate (design 10.1, 10.3; ISL-39). Runs scripts/balance-sim.ts and fails CI when a strategy leaves the
// target curve. `npm run balance` prints the full table; a failing gate always prints it.
import { describe, it, expect } from 'vitest';
import { BALANCE } from '../../src/content/data/world';
import { SHIP, autoFit } from '../../src/content/tables';
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import { runBalance, runStrategy, gate, pirateBounty, wealthAt, Run } from '../../scripts/balance-sim';
import './helpers';

const PRINT = process.env.npm_lifecycle_event === 'balance' || !!process.env.BALANCE_PRINT;

/**
 * Live Arena engagements: a hull from each fighter ladder step against a typical pirate, 45 s each, 4 seeds. Returns
 * the median ammunition credits (record price x1) per hull+shield point destroyed, over fights that did real damage.
 */
function liveAmmoPerPoint(): { median: number; samples: number[] } {
  const out: number[] = [];
  for (const [hunter, prey, tech] of [['gnat', 'gnat', 1], ['halberd', 'cutthroat', 2], ['bulwark', 'marauder', 3], ['warden', 'marauder', 4]] as const) {
    for (let seed = 1; seed <= 4; seed++) {
      newPlayer('Calibration', 0); P.clock = 100 + seed; P.pos = null; P.hull = 1e9;
      const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
      for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true;
      a.step(SIM_DT); a.player.x = 1e6; a.player.z = 1e6;
      const h = a.spawnCombatant({ def: SHIP[hunter], faction: 'concord', x: 0, z: 0, mounts: undefined as never, mods: autoFit(SHIP[hunter], tech, seed * 7) });
      const t = a.spawn('pirate', 'redwake', 1200, 200, SHIP[prey]);
      const p0 = t.hull + t.shield;
      for (let i = 0; i < 60 * 45 && !t.dead && !h.dead; i++) a.step(SIM_DT);
      const spent = h.combat.mounts.reduce((n, m) => n + (Number.isFinite(m.maxRounds) ? (m.maxRounds - m.rounds) * m.ammo.price : 0), 0);
      const dealt = t.dead ? p0 : p0 - (t.hull + t.shield);
      if (dealt > p0 * 0.1) out.push(spent / dealt);
    }
  }
  out.sort((x, y) => x - y);
  return { median: out[Math.floor(out.length / 2)], samples: out };
}

describe('balance sim calibration', () => {
  it('the fighter ammo abstraction stays within 2x of live Arena engagements', () => {
    const live = liveAmmoPerPoint();
    expect(live.samples.length).toBeGreaterThanOrEqual(6);
    if (PRINT) console.log(`live ammo per point: median ${live.median.toFixed(1)} cr (${live.samples.map(x => x.toFixed(0)).join(', ')}); BALANCE uses ${BALANCE.fighter.ammoCrPerPoint}`);
    expect(BALANCE.fighter.ammoCrPerPoint).toBeGreaterThanOrEqual(live.median / 2);
    expect(BALANCE.fighter.ammoCrPerPoint).toBeLessThanOrEqual(live.median * 2);
  }, 120000);
  it('pirate bounties in the sim match what the arena pays', () => {
    newPlayer('Calibration', 0); const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
    for (const id of ['gnat', 'cutthroat', 'marauder', 'dreadwake']) expect(a.spawn('pirate', 'redwake', 0, 0, SHIP[id]).bounty, id).toBe(pirateBounty(SHIP[id]));
  });
});

describe('balance gate (10.1 curve, CI)', () => {
  let res: ReturnType<typeof runBalance>;
  it('all three strategies stay on the curve, ammo stays a fraction of bounties, no strategy out-earns another 2x', () => {
    res = runBalance();
    if (PRINT || !res.gate.ok) console.log(res.table);
    expect(res.gate.failures).toEqual([]);
  }, 300000);
  it('is deterministic', () => {
    const a = runStrategy('trader', 3), b = runStrategy('trader', 3);
    expect(a.samples).toEqual(b.samples); expect(a.ledger).toEqual(b.ledger);
  }, 60000);
  it('starts every strategy at the 0 h point and books sinks as well as faucets', () => {
    for (const r of res.runs) {
      expect(r.samples[0].wealth).toBeGreaterThan(4500); expect(r.samples[0].wealth).toBeLessThanOrEqual(6000);
      expect(Object.values(r.ledger).some(v => v < 0)).toBe(true);
    }
    const f = res.runs.find(r => r.strategy === 'fighter')!;
    expect(f.ledger.ammo).toBeLessThan(0); expect(f.ledger.repair).toBeLessThan(0); expect(f.ledger.insurance).toBeLessThan(0);
  });
  it('the gate rejects a run off the curve', () => {
    const fake = (k: number): Run => ({ ...res.runs[0], samples: res.runs[0].samples.map(s => ({ ...s, wealth: s.wealth * k })) });
    expect(gate([fake(3), res.runs[1], res.runs[2]]).ok).toBe(false);
    expect(gate(res.runs).ok).toBe(true);
    expect(wealthAt(res.runs[0], 2)).toBeGreaterThan(0);
  });
});
