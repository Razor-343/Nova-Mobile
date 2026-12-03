// ISL-145 AC6: the gate graph's nearest-neighbour lists come from a grid search; they must equal testing every pair.
import { describe, expect, it } from 'vitest';
import { nearestLists } from '../../src/sim/game/gateNet';
import { RNG } from '../../src/core/util';
import { populationAt, gateCount } from '../../src/sim/game/formation';
import { primaryGateStar, primaryStar } from '../../src/sim/game/systemGen';

/** The reference: every pair, ordered by (squared distance, index). */
function brute(xs: number[], ys: number[], k: number): number[][] {
  return xs.map((_, i) => xs.map((_, j) => j).filter(j => j !== i)
    .map(j => [(xs[i] - xs[j]) ** 2 + (ys[i] - ys[j]) ** 2, j]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, k).map(p => p[1]));
}

describe('nearestLists', () => {
  it('matches the all-pairs search on scattered, clustered, lattice and collinear point sets', () => {
    const r = new RNG(145);
    const sets: [string, number[], number[]][] = [];
    for (const n of [70, 300, 900]) { const xs = Array.from({ length: n }, () => r.next() * 1000), ys = Array.from({ length: n }, () => r.next() * 600); sets.push([`uniform ${n}`, xs, ys]); }
    { const xs: number[] = [], ys: number[] = []; for (let c = 0; c < 6; c++) { const cx = r.next() * 1e5, cy = r.next() * 1e5; for (let i = 0; i < 80; i++) { xs.push(cx + r.next() * 50); ys.push(cy + r.next() * 50); } } sets.push(['clusters', xs, ys]); }
    { const xs: number[] = [], ys: number[] = []; for (let i = 0; i < 20; i++) for (let j = 0; j < 12; j++) { xs.push(i * 3); ys.push(j * 3); } sets.push(['lattice (equal distances)', xs, ys]); }
    { const xs: number[] = [], ys: number[] = []; for (let i = 0; i < 200; i++) { xs.push(r.int(0, 40)); ys.push(r.int(0, 40)); } sets.push(['duplicates', xs, ys]); }
    { const xs = Array.from({ length: 150 }, () => r.next() * 500); sets.push(['collinear', xs, xs.map(() => 7)]); }
    for (const [name, xs, ys] of sets) for (const k of [1, 6, 12]) expect(nearestLists(xs, ys, k), `${name}, k ${k}`).toEqual(brute(xs, ys, k));
  });
});

describe('primaryGateStar', () => {
  it('draws the same kind, mass and age as primaryStar, so sector gate counts match the system each star generates', () => {
    const where = [{ rKpc: 8, core: 0, arm: 0.5 }, { rKpc: 1, core: 0.9, arm: 0 }, { rKpc: 14, core: 0, arm: 1 }, { rKpc: 25, core: 0, arm: 0 }];
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 4000; seed++) {
      const w = where[seed % where.length] as Parameters<typeof populationAt>[1];
      for (const pop of [undefined, { ...populationAt(seed, w), gated: true }, { ...populationAt(seed, w), gated: false }]) {
        const full = primaryStar(seed, '', pop), lean = primaryGateStar(seed, pop);
        expect({ kind: lean.kind, mass: lean.mass, ageGyr: lean.ageGyr }, `seed ${seed}`).toEqual({ kind: full.kind, mass: full.mass, ageGyr: full.ageGyr });
        expect(gateCount(lean, seed)).toBe(gateCount(full, seed)); kinds.add(full.kind);
      }
    }
    expect([...kinds].sort(), 'every branch of the draw is exercised').toEqual(['blackhole', 'giant', 'main', 'neutron', 'whitedwarf']);
  });
});
