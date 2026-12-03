// ISL-63: the real layout in game units (the shape the arena, HUD and map consume at the switch-over).
import { describe, it, expect } from 'vitest';
import { galaxy } from '../../src/sim/game/galaxy';
import { realDetail, updateRealOrbits, zoneOf, lagrangeGu } from '../../src/sim/game/realDetail';
import { bodyPosAU } from '../../src/sim/game/systemGen';
import { auToGu, guToAu, kmToGu } from '../../src/sim/game/scale';
import { PHYS } from '../../src/content/data/astro';

const dets = galaxy().slice(0, 60).map(realDetail);

describe('real layout in game units', () => {
  it('maps every real body, plus mining patches, with stable ids and parents that exist', () => {
    for (const d of dets) {
      expect(d.bodies[0].kind).toBe('star');
      expect(d.bodies.length).toBe(1 + d.real.bodies.length + d.real.belts.reduce((n, b) => n + b.patches.length, 0));
      const ids = d.bodies.map(b => b.id); expect(new Set(ids).size).toBe(ids.length);
      d.bodies.forEach((b, i) => { expect(b.idx).toBe(i); expect(b.parent).toBeLessThan(d.bodies.length); expect(b.sysId).toBe(d.sys.id); });
      for (const b of d.bodies.filter(x => x.kind === 'field')) expect(Object.keys(b.res).length).toBeGreaterThan(0);
    }
  });
  it('true proportions in gu: radii and orbits use the one km-per-gu scale', () => {
    const d = dets.find(x => x.real.bodies.some(b => b.kind === 'planet'))!;
    const p = d.bodies.find(b => b.realKind === 'planet')!;
    expect(p.radius).toBeCloseTo(kmToGu(p.radiusKm), 6);
    expect(p.orbitR).toBeCloseTo(auToGu(p.orbit!.aAU), 0);
    expect(d.bodies[0].radius).toBeCloseTo(kmToGu(d.real.stars[0].radiusKm), 6);
    expect(p.orbitR / d.bodies[0].radius).toBeGreaterThan(19.9);
  });
  it('positions match the real Kepler positions at any galaxy time', () => {
    for (const d of dets.slice(0, 20)) for (const t of [0, 3.7e6]) {
      updateRealOrbits(d, t);
      for (const b of d.bodies.filter(x => x.orbit)) {
        const rb = d.real.bodies.find(x => x.id === b.realId)!, [x, y] = bodyPosAU(d.real, rb, t);
        expect(Math.hypot(guToAu(b.x) - x, guToAu(b.z) - y)).toBeLessThan(1e-9 + Math.hypot(x, y) * 1e-9);
      }
    }
  });
  it('Trojan patches keep their 60-degree lead or lag on the giant as both orbit', () => {
    const d = dets.find(x => x.real.belts.some(b => b.kind === 'trojan' && b.patches.length))!;
    const belt = d.real.belts.find(b => b.kind === 'trojan' && b.patches.length)!;
    const patch = d.bodies.find(b => b.realId === belt.patches[0].id)!, giant = d.bodies.find(b => b.realId === belt.parent)!;
    const angle = (t: number) => { updateRealOrbits(d, t); return Math.atan2(patch.z, patch.x) - Math.atan2(giant.z, giant.x); };
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    expect(Math.abs(wrap(angle(0) - angle(giant.orbit!.periodS * 3)))).toBeLessThan(1e-6);
  });
  it('belts, boundaries and zones come through in gu', () => {
    for (const d of dets) {
      expect(d.extent).toBe(d.bounds.planetary);
      expect(d.bounds.gravEdge).toBeGreaterThan(d.bounds.planetary);
      for (const g of d.belts) { expect(g.outer).toBeGreaterThan(g.inner); for (const [c] of g.gaps) { expect(c).toBeGreaterThan(g.inner); expect(c).toBeLessThanOrEqual(g.outer); } }
      expect(zoneOf(d, 0, 0)).toBe('planetary');
      expect(zoneOf(d, d.bounds.gravEdge * 2, 0)).toBe('interstellar');
      expect(zoneOf(d, (Math.max(d.bounds.planetary, d.bounds.heliopause) + d.bounds.gravEdge) / 2, 0)).toBe('oort');
    }
  });
  it('Lagrange points convert to gu on the planet orbit', () => {
    const d = dets.find(x => x.real.lagrange.length)!, l = d.real.lagrange.find(x => x.n === 4)!;
    const p = d.bodies.find(b => b.realId === l.body)!;
    updateRealOrbits(d, 0);
    // Measured from the point the planet orbits (ISL-147: binaries circle their barycentre, so the primary is not at the origin).
    const host = d.real.binary?.type === 'P' ? { x: 0, z: 0 } : d.bodies[0];
    const [x, y] = lagrangeGu(d, l, 0);
    expect(Math.hypot(x - host.x, y - host.z) / Math.hypot(p.x - host.x, p.z - host.z)).toBeCloseTo(1, 6);
    expect(Math.hypot(x, y) / PHYS.AU_KM).toBeGreaterThan(0);
  });
});
