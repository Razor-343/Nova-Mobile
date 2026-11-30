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
  it('beats a single low-sec pirate within 120 s at least 60% of the time (a pilot using the touch aim assist)', () => {
    const t = tally('low', 1, 'fight', 120, undefined, 24);
    console.log('low-sec 1v1, fight 120 s, 24 seeds:', t);
    expect(t.win / 24).toBeGreaterThanOrEqual(0.6);
  });
  it('escapes a graded null-sec ambush (it drops 2600 gu out) most of the time', () => {
    const t = tally('null', 'graded', 'flee', 120);
    console.log('null-sec ambush, flee:', t);
    expect(t.escaped).toBeGreaterThanOrEqual(7);
  });
  it('keeps null-sec dangerous: a graded group usually beats a starter that stays to fight', () => {
    const t = tally('null', 'graded', 'fight', 120, undefined, 12);
    console.log('null-sec group, fight 120 s:', t);
    expect(t.loss).toBeGreaterThan(t.win);
  });
}, 300_000);
