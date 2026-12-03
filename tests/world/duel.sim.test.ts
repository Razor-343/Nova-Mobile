// Seeded duel sim (ISL-70, requirement 3): a stock starter ship against pirates graded for it. The pilot is fixed
// (see patrolSim.ts), so only the encounter varies. Measured rates are logged for the PR description.
import { describe, it, expect } from 'vitest';
import { duel, systemsOfBand, aiTtk, Outcome } from './patrolSim';
import { STARTER_EFFECT } from '../../src/sim/game/arenaCombat';

function tally(band: 'frontier' | 'lawless', n: number | 'graded', mode: 'fight' | 'flee', maxS: number, range?: number, SEEDS = 12): Record<Outcome, number> {
  const t: Record<Outcome, number> = { win: 0, loss: 0, timeout: 0, escaped: 0 }, sys = systemsOfBand(band, 4);
  for (let s = 0; s < SEEDS; s++) t[duel(sys[s % sys.length], s, n, mode, maxS, range).outcome]++;
  return t;
}

describe('starter ship vs graded pirates', () => {
  it('beats a single low-sec pirate within 120 s at least 60% of the time (a pilot using the touch aim assist)', () => {
    const t = tally('frontier', 1, 'fight', 120, undefined, 24);
    console.log('low-sec 1v1, fight 120 s, 24 seeds:', t);
    expect(t.win / 24).toBeGreaterThanOrEqual(0.6);
  });
  it('escapes a graded null-sec ambush (it drops 2600 gu out) most of the time', () => {
    const t = tally('lawless', 'graded', 'flee', 120);
    console.log('null-sec ambush, flee:', t);
    expect(t.escaped).toBeGreaterThanOrEqual(7);
  });
  it('keeps null-sec dangerous: a graded group usually beats a starter that stays to fight', () => {
    const t = tally('lawless', 'graded', 'fight', 120, undefined, 12);
    console.log('null-sec graded group, fight 120 s:', t);
    expect(t.loss).toBeGreaterThan(t.win);
  });
  it('reports starter vs tier-1 pirate time-to-kill (both directions) and mid-tier vs mid-tier time-to-kill', () => {
    const sys = systemsOfBand('frontier', 4), win: number[] = [], loss: number[] = [];
    for (let s = 0; s < 24; s++) { const r = duel(sys[s % sys.length], s, 1, 'fight', 120); (r.outcome === 'win' ? win : loss).push(r.t); }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
    console.log(`TTK starter kills tier-1 pirate: median ${med(win).toFixed(1)} s (n=${win.length}, min ${Math.min(...win).toFixed(1)}); tier-1 pirate kills starter: median ${med(loss).toFixed(1)} s (n=${loss.length}, min ${Math.min(...loss).toFixed(1)})`);
    expect(Math.min(...win, ...loss)).toBeGreaterThan(3); // not a one-shot either way (includes closing from 2600 gu)
    for (const hull of ['bulwark', 'warden']) {
      const ks = Array.from({ length: 12 }, (_, s) => aiTtk(hull, s)).filter(r => r.dead).map(r => r.t).sort((a, b) => a - b);
      console.log(`TTK ${hull} vs ${hull} (AI, low-sec): ${ks.length}/12 decided, median ${ks[ks.length >> 1]?.toFixed(1)} s, min ${ks[0]?.toFixed(1)} s`);
      const saved = { ...STARTER_EFFECT }; for (const k of Object.keys(saved)) (STARTER_EFFECT as any)[k] = 1;
      const off = Array.from({ length: 12 }, (_, s) => aiTtk(hull, s)).filter(r => r.dead).map(r => r.t).sort((a, b) => a - b);
      Object.assign(STARTER_EFFECT, saved);
      expect(ks).toEqual(off); // the starter-gun multiplier does not touch mid-tier hulls
    }
  });
}, 300_000);
