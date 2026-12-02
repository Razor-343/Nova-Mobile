import { describe, it, expect } from 'vitest';
import { clampInto, contains, freeRects, largestGap, intersects, rectOf, rw, rh, area } from '../../../src/ui/layout/geometry';

describe('layout geometry', () => {
  it('intersects: touching edges do not count, overlapping interiors do', () => {
    expect(intersects(rectOf(0, 0, 10, 10), rectOf(10, 0, 10, 10))).toBe(false);
    expect(intersects(rectOf(0, 0, 10, 10), rectOf(9, 9, 10, 10))).toBe(true);
    expect(intersects(rectOf(0, 0, 10, 10), rectOf(2, 2, 3, 3))).toBe(true);
  });
  it('clampInto keeps a rect inside, pinning oversized rects to the top-left', () => {
    const within = rectOf(8, 8, 100, 60);
    expect(clampInto(-50, 500, 40, 20, within)).toEqual({ x: 8, y: 48 });
    expect(clampInto(90, 10, 40, 20, within)).toEqual({ x: 68, y: 10 });
    expect(clampInto(30, 30, 200, 200, within)).toEqual({ x: 8, y: 8 });
  });
  it('largestGap picks the biggest free rect that is at least min wide and tall', () => {
    const b = rectOf(0, 0, 100, 100), blocks = [rectOf(0, 30, 100, 20)];
    expect(largestGap(b, blocks)).toEqual({ l: 0, t: 50, r: 100, b: 100 });
    expect(largestGap(b, blocks, 55)).toBeNull();
    expect(largestGap(b, [rectOf(0, 0, 100, 100)])).toBeNull();
  });
  it('freeRects of an empty area is the area itself', () => {
    expect(freeRects(rectOf(0, 0, 100, 50), [])).toEqual([{ l: 0, t: 0, r: 100, b: 50 }]);
  });
  it('freeRects around one obstacle returns the maximal strips, none of which touch it', () => {
    const bounds = rectOf(0, 0, 100, 100), ob = rectOf(40, 40, 20, 20);
    const gaps = freeRects(bounds, [ob]);
    expect(gaps.length).toBe(4); // left, right, above, below
    for (const g of gaps) { expect(intersects(g, ob)).toBe(false); expect(contains(bounds, g)).toBe(true); }
    expect(gaps.map(area).sort((a, b) => a - b)).toEqual([4000, 4000, 4000, 4000]);
  });
  it('freeRects ignores obstacles outside the bounds and clips those that straddle it', () => {
    const gaps = freeRects(rectOf(0, 0, 100, 100), [rectOf(200, 200, 10, 10), rectOf(-20, -20, 40, 40)]);
    expect(gaps.every(g => !intersects(g, rectOf(0, 0, 20, 20)))).toBe(true);
    expect(gaps.some(g => rw(g) === 80 && rh(g) === 100)).toBe(true);
    expect(gaps.some(g => rw(g) === 100 && rh(g) === 80)).toBe(true);
  });
  it('freeRects returns nothing when the obstacles cover the area', () => {
    expect(freeRects(rectOf(0, 0, 10, 10), [rectOf(-1, -1, 12, 12)])).toEqual([]);
  });
});
