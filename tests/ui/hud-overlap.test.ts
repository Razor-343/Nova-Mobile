import { describe as suite, it, expect } from 'vitest';
import { describe, findOverflow, findOverlaps, type HudBox } from '../e2e/helpers/hud-overlap';

// ISL-73: unit checks for the pure parts of the HUD overlap helper.
const box = (sel: string, x: number, y: number, width: number, height: number, path: string[] = []): HudBox => ({ sel, rect: { x, y, width, height }, path });

suite('findOverlaps', () => {
  it('reports intersecting pairs and names both elements', () => {
    const o = findOverlaps([box('#a', 0, 0, 100, 100), box('#b', 50, 50, 100, 100)]);
    expect(o).toHaveLength(1); expect(o[0].area).toEqual({ x: 50, y: 50, width: 50, height: 50 });
    const msg = describe('portrait/idle', { boxes: [box('#a', 0, 0, 100, 100), box('#b', 50, 50, 100, 100)], overflow: [], docOverflow: false })[0];
    expect(msg).toContain('#a'); expect(msg).toContain('#b'); expect(msg).toContain('x=0.0'); expect(msg).toContain('x=50.0');
  });
  it('ignores touching edges and disjoint boxes', () => {
    expect(findOverlaps([box('#a', 0, 0, 10, 10), box('#b', 10, 0, 10, 10), box('#c', 0, 10, 10, 10), box('#d', 500, 500, 5, 5)])).toEqual([]);
  });
  it('ignores parent/child pairs in either order', () => {
    const parent = box('#p', 0, 0, 100, 100); const child = box('#p > #c', 10, 10, 20, 20, ['#p']);
    expect(findOverlaps([parent, child])).toEqual([]); expect(findOverlaps([child, parent])).toEqual([]);
  });
  it('still reports siblings that share a parent', () => {
    const a = box('#p > #a', 0, 0, 50, 50, ['#p']), b = box('#p > #b', 25, 25, 50, 50, ['#p']);
    expect(findOverlaps([a, b])).toHaveLength(1);
  });
  it('finds every overlapping pair among three boxes', () => {
    expect(findOverlaps([box('#a', 0, 0, 100, 100), box('#b', 90, 0, 100, 100), box('#c', 180, 0, 100, 100)])).toHaveLength(2);
  });
});

suite('findOverflow', () => {
  it('flags scrollWidth > clientWidth (beyond 1px rounding) only', () => {
    const list = [{ sel: '#x', scrollWidth: 120, clientWidth: 100 }, { sel: '#y', scrollWidth: 100, clientWidth: 100 }, { sel: '#z', scrollWidth: 101, clientWidth: 100 }];
    expect(findOverflow(list).map(o => o.sel)).toEqual(['#x']);
    expect(describe('s', { boxes: [], overflow: list, docOverflow: true }).join('\n')).toMatch(/#x scrolls horizontally[\s\S]*page itself scrolls/);
  });
});
