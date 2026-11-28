import { describe, expect, it } from 'vitest';
import { SpatialHash } from '../../src/sim/spatialhash';
import { distSqPointSegment } from '../../src/sim/collision';
import { Rng } from '../../src/core/rng';

describe('spatial hash', () => {
  it('AABB and segment queries equal brute force (random, with removals and moves)', () => {
    const r = new Rng(77); const h = new SpatialHash(16, 8);
    const items = new Map<number, [number, number, number]>();
    for (let i = 0; i < 300; i++) { const c: [number, number, number] = [r.range(-400, 400), r.range(-400, 400), r.range(0.5, 40)]; items.set(i, c); h.insert(i, ...c); }
    for (let round = 0; round < 3; round++) {
      for (let k = 0; k < 60; k++) {
        const id = r.int(300);
        if (r.next() < 0.5) { h.remove(id); items.delete(id); } else { const c: [number, number, number] = [r.range(-400, 400), r.range(-400, 400), r.range(0.5, 40)]; items.set(id, c); h.insert(id, ...c); }
      }
      for (let q = 0; q < 500; q++) {
        const x0 = r.range(-450, 450), y0 = r.range(-450, 450), x1 = r.next() < 0.1 ? x0 : r.range(-450, 450), y1 = r.next() < 0.1 ? y0 : r.range(-450, 450);
        const got: number[] = []; h.querySegment(x0, y0, x1, y1, (id) => got.push(id));
        const want = [...items].filter(([, [x, y, rad]]) => distSqPointSegment(x, y, x0, y0, x1, y1) <= rad * rad).map(([id]) => id);
        expect(got.sort((a, b) => a - b)).toEqual(want.sort((a, b) => a - b));
        const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
        const ga: number[] = []; h.queryAABB(minX, minY, maxX, maxY, (id) => ga.push(id));
        const wa = [...items].filter(([, [x, y, rad]]) => { const px = Math.min(Math.max(x, minX), maxX), py = Math.min(Math.max(y, minY), maxY); return (x - px) ** 2 + (y - py) ** 2 <= rad * rad; }).map(([id]) => id);
        expect(ga.sort((a, b) => a - b)).toEqual(wa.sort((a, b) => a - b));
      }
    }
  });
  it('exact-corner diagonal segments, no duplicates, clear and has()', () => {
    const h = new SpatialHash(10);
    h.insert(0, 10, 0, 0.5); h.insert(1, 0, 10, 0.5); h.insert(2, 20, 20, 1);
    const got: number[] = []; h.querySegment(0, 0, 30, 30, (id) => got.push(id));
    expect(got).toEqual([2]);
    const g2: number[] = []; h.querySegment(5, 5, 10, 0, (id) => g2.push(id)); expect(g2).toEqual([0]);
    expect(h.has(0)).toBe(true); h.remove(0); expect(h.has(0)).toBe(false); h.remove(0); h.remove(999);
    h.clear(); expect(h.has(1)).toBe(false);
    const g3: number[] = []; h.queryAABB(-100, -100, 100, 100, (id) => g3.push(id)); expect(g3).toEqual([]);
  });
});
