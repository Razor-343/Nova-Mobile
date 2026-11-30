// ISL-63 AC5: one km-per-gu scale; readouts in km, AU and light-time; bodies drawn larger than true scale at range.
import { describe, it, expect } from 'vitest';
import { KM_PER_GU, auToGu, distanceReadout, drawScale, formatDistance, formatSpeed, guToAu, guToKm, kmToGu, kmToLightMin, kmToLy } from '../../src/sim/game/scale';
import { DIST_SCALE } from '../../src/content/scale';
import { ASTRO, PHYS } from '../../src/content/data/astro';
import { galaxySeconds } from '../../src/sim/game/clock';

describe('distance scale', () => {
  it('1 gu = 20 m everywhere, consistent with the combat scale', () => {
    expect(KM_PER_GU).toBeCloseTo(0.02, 12); expect(DIST_SCALE).toBe(0.05);
    expect(kmToGu(1)).toBeCloseTo(50, 9); expect(guToKm(kmToGu(1234.5))).toBeCloseTo(1234.5, 6);
    expect(auToGu(1)).toBeCloseTo(PHYS.AU_KM * 50, 0); expect(guToAu(auToGu(3.3))).toBeCloseTo(3.3, 12);
  });
  it('light-time: 1 AU is 8.32 light-minutes; a light-year is a light-year', () => {
    expect(kmToLightMin(PHYS.AU_KM)).toBeCloseTo(8.317, 3); expect(kmToLy(PHYS.LY_KM)).toBe(1);
  });
  it('readouts pick a readable unit and add AU and light-time', () => {
    expect(distanceReadout(384400)).toEqual({ main: '384,400 km', au: '0.00257 AU', light: '1.28 light-s' });
    expect(distanceReadout(PHYS.AU_KM)).toEqual({ main: '150M km', au: '1 AU', light: '8.32 light-min' });
    expect(distanceReadout(5.2 * PHYS.AU_KM * 10).main).toBe('52 AU');
    expect(distanceReadout(120 * PHYS.AU_KM).light).toBe('16.6 light-h');
    expect(distanceReadout(1e5 * PHYS.AU_KM)).toMatchObject({ main: '1.58 ly', light: '1.58 ly' });
    expect(distanceReadout(500).au).toBe('');
    expect(formatDistance(PHYS.AU_KM)).toBe('150M km · 1 AU · 8.32 light-min');
    expect(formatDistance(52 * PHYS.AU_KM)).toBe('52 AU · 432 light-min');
    expect(formatSpeed(300)).toBe('300 km/s'); expect(formatSpeed(3 * PHYS.C_KMS)).toBe('3 c');
  });
  it('bodies are drawn larger than true scale at range, true size up close', () => {
    const fov = Math.PI / 3, px = 400;
    expect(drawScale(6371, 1e5, fov, px)).toBe(1);
    const k = drawScale(6371, PHYS.AU_KM, fov, px);
    expect(k).toBeGreaterThan(100);
    expect(2 * Math.atan(6371 * k / PHYS.AU_KM) / fov * px).toBeCloseTo(ASTRO.minBodyPx, 1);
    expect(drawScale(10, 5, fov, px)).toBe(1);
  });
});

describe('one galaxy clock (D1)', () => {
  it('reads days and flown seconds through one function, with no rate input', () => {
    expect(galaxySeconds({ day: 1, clock: 0 })).toBe(0);
    expect(galaxySeconds({ day: 3, clock: 12.5 })).toBe(2 * 86400 + 12.5);
    expect(galaxySeconds.length).toBe(1);
  });
});
