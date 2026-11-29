import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { Body } from '../../src/sim/body';
import { broadPhaseRadius } from '../../src/sim/projectiles';
import { SpatialHash } from '../../src/sim/spatialhash';
import { DEBRIS_FAMILY, DebrisField } from '../../src/sim/combat';

const step = (f: DebrisField, bodies: Body[], hash: SpatialHash, dt: number, hits: number[]) => {
  hash.clear();
  bodies.forEach((b, i) => { if (b.alive) { b.px = b.x; b.py = b.y; b.x += b.vx * dt; b.y += b.vy * dt; hash.insert(i, b.x, b.y, broadPhaseRadius(b)); } });
  return f.step(dt, bodies, hash, h => { hits.push(h.targetId); expect(h.family).toBe(DEBRIS_FAMILY); });
};

describe('debris', () => {
  it('respects the budget and conserves mass by thinning', () => {
    const f = new DebrisField(50), rng = new Rng(1);
    expect(f.burst(0, 0, 0, 0, 10, 40, 50, 2, rng)).toBe(40);
    expect(f.mass).toBeCloseTo(10, 9);
    expect(f.burst(0, 0, 0, 0, 10, 40, 50, 2, rng)).toBe(10);
    expect(f.thinned).toBe(1);
    expect(f.mass).toBeCloseTo(20, 9);
    expect(f.count).toBe(50);
    expect(f.burst(0, 0, 0, 0, 5, 10, 50, 2, rng)).toBe(0);
    expect(f.droppedMass).toBe(5);
    expect(f.spawned).toBe(50);
    f.clear(); expect(f.count).toBe(0);
  });
  it('fragments are short-lived', () => {
    const f = new DebrisField(), rng = new Rng(2), hash = new SpatialHash(32);
    f.burst(0, 0, 0, 0, 1, 20, 10, 1, rng);
    for (let i = 0; i < 61; i++) step(f, [], hash, 1 / 60, []);
    expect(f.count).toBe(0);
  });
  it('fragments hit ships with swept collision, even fast ones (no tunnelling)', () => {
    const f = new DebrisField(400), rng = new Rng(3), hash = new SpatialHash(32);
    // A ship crossing a debris cloud at 1500 gu/s (25 gu per step, far more than its 3 gu radius).
    const ship = new Body({ id: 7, x: -300, y: 0, vx: 1500, vy: 0, radius: 3 });
    f.burst(0, 0, 0, 0, 2, 300, 4, 3, rng);
    const hits: number[] = [];
    for (let i = 0; i < 40; i++) step(f, [ship], hash, 1 / 60, hits);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every(id => id === 7)).toBe(true);
  });
  it('does not hit the owner and is deterministic', () => {
    const run = () => {
      const f = new DebrisField(200), rng = new Rng(4), hash = new SpatialHash(32);
      const a = new Body({ id: 1, x: 0, y: 0, radius: 5 }), b = new Body({ id: 2, x: 30, y: 0, radius: 5 });
      f.burst(0, 0, 0, 0, 1, 100, 80, 2, rng, 1);
      const hits: number[] = [];
      for (let i = 0; i < 120; i++) step(f, [a, b], hash, 1 / 60, hits);
      return hits;
    };
    const h = run();
    expect(h).not.toContain(1);
    expect(h.length).toBeGreaterThan(0);
    expect(run()).toEqual(h);
  });
});
