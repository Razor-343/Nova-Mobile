import { describe, it, expect } from 'vitest';
import { FloatItem, FixedItem, WindowItem, Viewport, computeLayout, computeLayoutSoft, isSheetMode, orientationOf, overlaps, usableArea } from '../../../src/ui/layout/engine';
import { Rect, contains, intersects, rectOf } from '../../../src/ui/layout/geometry';

const vp = (w: number, h: number, inset = { l: 0, t: 0, r: 0, b: 0 }): Viewport => ({ w, h, inset });
/** The fixed clusters as CSS puts them: status top-left, radar top-right, flight/fire cluster bottom-right. */
const clusters = (w: number, h: number, narrow = false): FixedItem[] => [
  { id: 'status', rect: rectOf(8, 8, narrow ? 128 : 156, 150) },
  { id: 'radar', rect: rectOf(w - 8 - (narrow ? 96 : 120), 8, narrow ? 96 : 120, narrow ? 96 : 120) },
  { id: 'buttons', rect: rectOf(w - 10 - 290, h - 14 - 200, 290, 200) },
];
const float = (id: string, anchor: FloatItem['anchor'], w: number, h: number): FloatItem => ({ id, anchor, sizes: [{ w, h }] });
const win = (id: string, mode: WindowItem['mode'], over: Partial<WindowItem> = {}): WindowItem => ({ id, mode, wanted: null, anchor: 'tl', size: { w: 300, h: 340 }, min: { w: 236, h: 160 }, front: 1, ...over });
const rects = (res: ReturnType<typeof computeLayout>): Rect[] => Object.values(res.placed).map(p => rectOf(p.l, p.t, p.w, p.h));

const SIZES: [string, number, number][] = [['phone portrait', 390, 844], ['phone landscape', 844, 390], ['desktop', 1280, 720], ['desktop xl', 2552, 1351]];

describe('layout engine', () => {
  it('orientation and sheet mode: phones (portrait or narrower than 600) dock windows', () => {
    expect(orientationOf(844, 390)).toBe('landscape'); expect(orientationOf(390, 844)).toBe('portrait');
    expect(isSheetMode(390, 844)).toBe(true); expect(isSheetMode(844, 390)).toBe(false); expect(isSheetMode(1280, 720)).toBe(false);
    expect(isSheetMode(700, 900)).toBe(true); expect(isSheetMode(500, 300)).toBe(true);
  });
  it('usableArea removes safe-area insets and the margin', () => {
    expect(usableArea(vp(844, 390, { l: 44, t: 0, r: 44, b: 21 }), 8)).toEqual({ l: 52, t: 8, r: 792, b: 361 });
  });
  for (const [name, w, h] of SIZES) {
    it(`${name}: every floater, the toast lane and both windows avoid the fixed clusters and each other`, () => {
      const narrow = w < 720, fixed = clusters(w, h, narrow);
      const floats = [float('target', 'tc', 150, 54), float('nav', 'tc', 150, 40), float('combat', 'bl', narrow ? 136 : 176, 110), float('toasts', 'bc', Math.min(380, w - 16), 48)];
      const res = computeLayout({ viewport: vp(w, h), fixed, floats, windows: [win('contacts', isSheetMode(w, h) ? 'sheet' : 'float'), win('fleet', isSheetMode(w, h) ? 'sheet' : 'float', { size: { w: 244, h: 140 }, min: { w: 200, h: 100 }, anchor: 'bc', front: 2 })] });
      expect(overlaps(res, fixed)).toEqual([]);
      const area = usableArea(vp(w, h));
      for (const r of rects(res)) expect(contains(area, r)).toBe(true);
    });
  }
  it('a floater that is blocked slides to the nearest free spot instead of overlapping', () => {
    const fixed = [{ id: 'status', rect: rectOf(8, 8, 156, 150) }];
    const res = computeLayout({ viewport: vp(1280, 720), fixed, floats: [float('a', 'tl', 100, 40)], windows: [] });
    const a = res.placed.a; expect(intersects(rectOf(a.l, a.t, a.w, a.h), fixed[0].rect)).toBe(false);
    expect(a.l >= 164 || a.t >= 158).toBe(true);
  });
  it('the toast lane sits above the flight cluster, never over it (owner scene, ISL-16)', () => {
    const fixed = clusters(2552, 1351), cmb = float('combat', 'bl', 176, 110), lane = float('toasts', 'bc', 380, 120);
    const res = computeLayout({ viewport: vp(2552, 1351), fixed, floats: [cmb, lane], windows: [] });
    expect(overlaps(res, fixed)).toEqual([]);
    const l = res.placed.toasts; expect(l.t + l.h).toBeLessThanOrEqual(1351 - 8);
  });
  it('a window the player placed over a cluster is pushed out of it; one placed in free space stays where it is', () => {
    const fixed = clusters(1280, 720);
    const over = computeLayout({ viewport: vp(1280, 720), fixed, floats: [], windows: [win('contacts', 'float', { wanted: { x: 20, y: 20, w: 300, h: 300 } })] }).placed.contacts;
    expect(intersects(rectOf(over.l, over.t, over.w, over.h), fixed[0].rect)).toBe(false);
    const free = computeLayout({ viewport: vp(1280, 720), fixed, floats: [], windows: [win('contacts', 'float', { wanted: { x: 500, y: 200, w: 300, h: 300 } })] }).placed.contacts;
    expect([free.l, free.t, free.w, free.h]).toEqual([500, 200, 300, 300]);
  });
  it('a window dragged off screen is clamped back into the area', () => {
    const res = computeLayout({ viewport: vp(1280, 720), fixed: [], floats: [], windows: [win('contacts', 'float', { wanted: { x: 5000, y: -400, w: 300, h: 300 } })] });
    const p = res.placed.contacts; expect(p.l + p.w).toBeLessThanOrEqual(1272); expect(p.t).toBeGreaterThanOrEqual(8);
  });
  it('windows never overlap each other: the one in front keeps its place', () => {
    const wanted = { x: 400, y: 200, w: 300, h: 300 };
    const res = computeLayout({ viewport: vp(1280, 720), fixed: [], floats: [], windows: [win('a', 'float', { wanted, front: 1 }), win('b', 'float', { wanted, front: 2 })] });
    expect([res.placed.b.l, res.placed.b.t]).toEqual([400, 200]);
    expect(intersects(rectOf(res.placed.a.l, res.placed.a.t, res.placed.a.w, res.placed.a.h), rectOf(res.placed.b.l, res.placed.b.t, res.placed.b.w, res.placed.b.h))).toBe(false);
  });
  it('a window is never smaller than its minimum when there is room, and shrinks (never overlaps) when there is not', () => {
    const fixed = clusters(844, 390);
    const res = computeLayout({ viewport: vp(844, 390), fixed, floats: [float('combat', 'bl', 176, 250)], windows: [win('contacts', 'float', { wanted: { x: 300, y: 100, w: 60, h: 60 } })] });
    const p = res.placed.contacts; expect(p.w).toBeGreaterThanOrEqual(236); expect(p.h).toBeGreaterThanOrEqual(160);
    expect(overlaps(res, fixed)).toEqual([]);
  });
  it('sheet mode: full-width docked sheet in the free band, only its height is wanted', () => {
    const fixed = clusters(390, 844, true);
    const res = computeLayout({ viewport: vp(390, 844), fixed, floats: [float('toasts', 'bc', 374, 84)], windows: [win('contacts', 'sheet', { wanted: { x: 100, y: 100, w: 50, h: 250 } })] });
    const p = res.placed.contacts; expect(p.w).toBe(374); expect(p.l).toBe(8); expect(p.h).toBe(250);
    expect(overlaps(res, fixed)).toEqual([]);
  });
  it('re-clamps on resize: the same wanted rect lands inside a smaller viewport', () => {
    const wanted = { x: 900, y: 500, w: 300, h: 300 };
    const small = computeLayout({ viewport: vp(844, 390), fixed: [], floats: [], windows: [win('contacts', 'float', { wanted })] }).placed.contacts;
    expect(small.l + small.w).toBeLessThanOrEqual(844 - 8); expect(small.t + small.h).toBeLessThanOrEqual(390 - 8);
    expect(small.h).toBeLessThanOrEqual(374);
  });
  it('respects safe-area insets (notch / home indicator)', () => {
    const v = vp(844, 390, { l: 44, t: 0, r: 44, b: 21 });
    const res = computeLayout({ viewport: v, fixed: [], floats: [float('combat', 'bl', 176, 110)], windows: [] });
    expect(res.placed.combat.l).toBeGreaterThanOrEqual(44 + 8); expect(res.placed.combat.t + res.placed.combat.h).toBeLessThanOrEqual(390 - 21 - 8);
  });
  it('an element that cannot fit anywhere is reported hidden rather than overlapping', () => {
    const res = computeLayout({ viewport: vp(200, 200), fixed: [{ id: 'all', rect: rectOf(0, 0, 200, 200) }], floats: [float('x', 'tl', 50, 50)], windows: [] });
    expect(res.hidden).toEqual(['x']);
  });
  it('size options: the first that fits wins; the smaller is used only when the larger does not fit', () => {
    const fixed: FixedItem[] = [{ id: 'wall', rect: rectOf(100, 0, 700, 400) }];
    const item: FloatItem = { id: 'coach', anchor: 'tl', sizes: [{ w: 420, h: 40 }, { w: 80, h: 80 }] };
    const res = computeLayout({ viewport: vp(844, 390), fixed, floats: [item], windows: [] });
    expect(res.placed.coach.w).toBe(80);
  });
  it('elastic floaters keep their small size while a window needs the room, and grow into whatever is left', () => {
    const cmb: FloatItem = { id: 'combat', anchor: 'bl', sizes: [{ w: 176, h: 246, minH: 80 }] };
    const alone = computeLayout({ viewport: vp(844, 390), fixed: [], floats: [cmb], windows: [] }).placed.combat;
    expect(alone.h).toBe(246); expect(alone.shrunk).toBe(false); expect(alone.t + alone.h).toBe(382);
    // a window parked directly above the panel's collapsed size leaves it only part of its height
    const blocker = win('contacts', 'float', { wanted: { x: 8, y: 100, w: 300, h: 150 }, min: { w: 236, h: 100 } });
    const res = computeLayout({ viewport: vp(844, 390), fixed: [], floats: [cmb], windows: [blocker] });
    const c = res.placed.combat, w = res.placed.contacts;
    expect(intersects(rectOf(c.l, c.t, c.w, c.h), rectOf(w.l, w.t, w.w, w.h))).toBe(false);
    expect(w.t).toBe(100); expect(c.h).toBeGreaterThanOrEqual(80); expect(c.h).toBeLessThan(246); expect(c.shrunk).toBe(true);
  });
  for (const [name, w, h] of SIZES) {
    it(`${name}: both windows open at once never go below their minimum; the one that does not fit is left out, the front one stays`, () => {
      const narrow = w < 720, sheet = isSheetMode(w, h), fixed = clusters(w, h, narrow);
      const floats = [float('target', 'tc', 150, 54), float('combat', 'bl', narrow ? 136 : 176, 110), { ...float('toasts', 'bc', Math.min(380, w - 16), 84), late: true }];
      const mode = sheet ? 'sheet' : 'float';
      for (const frontId of ['contacts', 'fleet']) {
        const wins = [win('contacts', mode, { front: frontId === 'contacts' ? 2 : 1 }), win('fleet', mode, { size: { w: 244, h: 140 }, min: { w: 200, h: 100 }, anchor: 'bc', front: frontId === 'fleet' ? 2 : 1 })];
        const res = computeLayout({ viewport: vp(w, h), fixed, floats, windows: wins });
        expect(overlaps(res, fixed)).toEqual([]);
        for (const x of wins) { const p = res.placed[x.id]; if (p) { expect(p.cramped).toBe(false); expect(p.w).toBeGreaterThanOrEqual(x.min.w - 0.01); expect(p.h).toBeGreaterThanOrEqual(x.min.h - 0.01); } }
        expect(res.placed[frontId]).toBeDefined();
      }
    });
  }
});

describe('computeLayoutSoft (world-anchored obstacles)', () => {
  const viewport = { w: 390, h: 844, inset: { l: 0, t: 0, r: 0, b: 0 } };
  const win = (id: string, front: number) => ({ id, mode: 'sheet' as const, wanted: null, anchor: 'bc' as const, size: { w: 300, h: 208 }, min: { w: 236, h: 120 }, front });
  const ring = { id: 'reticle', rect: { l: 288, t: 416, r: 384, b: 512 } };
  it('keeps a window off the reticle ring when it fits', () => {
    const res = computeLayoutSoft({ viewport, fixed: [], floats: [], windows: [win('contacts', 1)] }, [ring]);
    const p = res.placed.contacts;
    expect(p).toBeTruthy();
    expect(intersects(rectOf(p.l, p.t, p.w, p.h), ring.rect)).toBe(false);
  });
  it('drops obstacles only when reserving them would hide a non-toast element', () => {
    const wall = { id: 'reticle', rect: { l: 0, t: 0, r: 390, b: 844 } };
    const res = computeLayoutSoft({ viewport, fixed: [], floats: [], windows: [win('contacts', 1)] }, [wall]);
    expect(res.placed.contacts).toBeTruthy();
  });
});
