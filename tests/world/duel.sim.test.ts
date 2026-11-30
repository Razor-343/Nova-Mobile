// Seeded duel sim (ISL-70, requirement 3): a stock starter ship against pirates graded for it. The pilot is fixed
// (see securitySim.ts), so only the encounter varies. Measured rates are logged for the PR description.
import { describe, it, expect } from 'vitest';
import { duel, systemsOfBand, Outcome } from './securitySim';

function tally(band: 'low' | 'null', n: number | 'graded', mode: 'fight' | 'flee', maxS: number, range?: number, SEEDS = 12): Record<Outcome, number> {
  const t: Record<Outcome, number> = { win: 0, loss: 0, timeout: 0, escaped: 0 }, sys = systemsOfBand(band, 4);
  for (let s = 0; s < SEEDS; s++) t[duel(sys[s % sys.length], s, n, mode, maxS, range).outcome]++;
  return t;
}

describe('starter ship vs graded pirates', () => {
  it('escapes a graded null-sec ambush (it drops 2600 gu out) nearly every time', () => {
    const t = tally('null', 'graded', 'flee', 120);
    console.log('null-sec ambush, flee:', t);
    expect(t.escaped).toBeGreaterThanOrEqual(10);
  });
  it('survives a pursuit from 1000 gu in null-sec: it is not killed, and it gets away at least sometimes', () => {
    const t = tally('null', 'graded', 'flee', 120, 1000);
    console.log('null-sec pursuit at 1000 gu, flee:', t);
    expect(t.loss).toBe(0); expect(t.escaped).toBeGreaterThan(0);
  });
  it('is not killed by a single low-sec pirate in 200 s of brawling', () => {
    const t = tally('low', 1, 'fight', 200, undefined, 6);
    console.log('low-sec 1v1, fight 200 s:', t);
    expect(t.loss).toBe(0);
  });
}, 300_000);
