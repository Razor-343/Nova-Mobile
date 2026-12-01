import { describe, expect, it } from 'vitest';
import { G_LY_YR2, flipAndBurn, planHaul, rapidityBudget, rocketMassRatio } from '../../src/sim/relativity';

describe('relativistic flip-and-burn (ISL-64, AC3)', () => {
  it('one g is 1.0323 ly/yr^2', () => { expect(G_LY_YR2).toBeCloseTo(1.0323, 3); });

  it('matches the Addendum C3 example: 5 ly at 1 g is about 3.8 y ship time and 6.6 y galaxy time', () => {
    const t = flipAndBurn(5, 1);
    expect(t.ship).toBeCloseTo(3.78, 1);
    expect(t.galaxy).toBeCloseTo(6.66, 1);
  });

  it('agrees with the closed-form equations at several distances and accelerations', () => {
    for (const d of [0.5, 3, 5, 10, 40]) for (const g of [0.05, 0.3, 1, 2.5]) {
      const a = g * G_LY_YR2, tGal = 2 * Math.sqrt((d / 2) ** 2 + d / a);                 // t = 2 sqrt((d/2)^2 + 2(d/2)/a)
      const tau = (2 / a) * Math.asinh(a * tGal / 2);                                      // tau = (2/a) asinh(a t/2)
      const p = planHaul(d, g, 0.999999);
      expect(p.galaxyYears).toBeCloseTo(tGal, 8);
      expect(p.shipYears).toBeCloseTo(tau, 8);
      expect(p.coasts).toBe(false);
    }
  });

  it('ship time never exceeds galaxy time, and galaxy time never beats light', () => {
    for (const d of [0.1, 1, 4, 15, 120]) for (const g of [0.01, 0.2, 1, 4]) {
      const p = planHaul(d, g, 0.999999);
      expect(p.shipYears).toBeLessThanOrEqual(p.galaxyYears + 1e-12);
      expect(p.galaxyYears).toBeGreaterThan(d);
    }
  });

  it('low acceleration is Newtonian: t = 2 sqrt(d/a) for d << c^2/a', () => {
    const g = 0.001, d = 0.0005, a = g * G_LY_YR2;
    expect(planHaul(d, g).galaxyYears).toBeCloseTo(2 * Math.sqrt(d / a), 3);
  });

  it('a speed cap adds a coast: burn to the cap, coast, brake', () => {
    const free = planHaul(40, 1, 0.999999), capped = planHaul(40, 1, 0.5);
    expect(capped.coasts).toBe(true);
    expect(capped.peakBeta).toBe(0.5);
    expect(capped.galaxyYears).toBeGreaterThan(free.galaxyYears);
    // Distance check: two burns plus the coast cover d.
    const a = G_LY_YR2, phi = Math.atanh(0.5);
    const xBurn = (Math.cosh(phi) - 1) / a;
    const coastGalaxy = capped.galaxyYears - 2 * Math.sinh(phi) / a;
    expect(2 * xBurn + 0.5 * coastGalaxy).toBeCloseTo(40, 8);
    expect(capped.shipYears).toBeCloseTo(2 * phi / a + coastGalaxy / Math.cosh(phi), 8);
  });

  it('a short hop under the cap does not coast', () => { expect(planHaul(0.2, 1, 0.9).coasts).toBe(false); });

  it('degenerate inputs give an empty plan', () => {
    expect(planHaul(0, 1).shipYears).toBe(0);
    expect(planHaul(5, 0).galaxyYears).toBe(0);
  });

  it('rapidity budget and the relativistic rocket equation', () => {
    const p = planHaul(5, 1);
    expect(rapidityBudget(p)).toBeCloseTo(2 * Math.acosh(1 + G_LY_YR2 * 5 / 2), 6);
    expect(rocketMassRatio(0.5, 0.5)).toBeCloseTo(Math.E, 9);
  });
});

import { galaxyTimeAt } from '../../src/sim/relativity';
describe('galaxyTimeAt', () => {
  it('starts at 0, ends at the trip time, is monotone, and is symmetric', () => {
    for (const [d, g, cap] of [[5, 1, 0.999999], [40, 1, 0.5], [3, 0.3, 0.1]] as const) {
      const p = planHaul(d, g, cap);
      expect(galaxyTimeAt(d, g, cap, 0)).toBe(0);
      expect(galaxyTimeAt(d, g, cap, d)).toBeCloseTo(p.galaxyYears, 9);
      let prev = -1;
      for (let i = 0; i <= 50; i++) { const t = galaxyTimeAt(d, g, cap, d * i / 50); expect(t).toBeGreaterThanOrEqual(prev); prev = t; }
      expect(galaxyTimeAt(d, g, cap, d / 2)).toBeCloseTo(p.galaxyYears / 2, 9);
    }
  });
});
