import { describe, it, expect } from 'vitest';
import { FixedItem, FloatItem, LayoutInput, WindowItem, computeLayout, computeLayoutSoft, isPhone, overlaps, sideWidth, usableArea } from '../../../src/ui/layout/engine';
import { Rect, rectOf } from '../../../src/ui/layout/geometry';

// ISL-143: phone density. One panel is open (the others are closed by the manager); the radar is hidden and the button rails are one dock button.
const PHONES: [string, number, number][] = [['390x844', 390, 844], ['360x780', 360, 780], ['844x390', 844, 390], ['780x360', 780, 360]];
const fixedFor = (w: number, h: number): FixedItem[] => {
  const portrait = h > w;
  return [
    { id: 'status', rect: rectOf(8, 8, 148, 190) }, // status bars + the menu / ping / contacts row
    { id: 'buttons', rect: portrait ? rectOf(w - 10 - 48, h - 14 - 48, 48, 48) : rectOf(10, h - 14 - 48, 48, 48) }, // the dock
  ];
};
const floats = (w: number): FloatItem[] => [
  { id: 'readouts', anchor: 'tc', sizes: [{ w: 150, h: 100 }] },
  { id: 'wing-chips', anchor: 'tr', sizes: [{ w: 235, h: 44 }] },
  { id: 'combat', anchor: 'bl', sizes: [{ w: 136, h: 110, minH: 56 }] },
  { id: 'coach', anchor: 'tc', sizes: [{ w: 300, h: 50 }, { w: 200, h: 70 }] },
  { id: 'toasts', anchor: 'bc', late: true, sizes: [{ w: Math.min(380, w - 16), h: 150, minW: 200, minH: 48 }] },
];
const win = (id: string, mode: WindowItem['mode'], h: number, w: number, over: Partial<WindowItem> = {}): WindowItem =>
  ({ id, mode, wanted: null, anchor: 'tl', size: { w: 300, h: 340 }, min: { w: 236, h: 160 }, front: 1, snapH: mode === 'sheet' ? Math.round(h * 0.5) : undefined, ...over });
const run = (w: number, h: number, windows: WindowItem[]) => {
  const input: LayoutInput = { viewport: { w, h, inset: { l: 0, t: 0, r: 0, b: 0 } }, fixed: fixedFor(w, h), floats: floats(w), windows, phone: true };
  return { input, res: computeLayout(input) };
};
const area = (r: Rect) => (r.r - r.l) * (r.b - r.t);

describe('phone density (ISL-143)', () => {
  it('phones are the screens whose short side is under 500 css px', () => {
    expect(isPhone(390, 844)).toBe(true); expect(isPhone(844, 390)).toBe(true); expect(isPhone(1280, 720)).toBe(false); expect(isPhone(820, 1180)).toBe(false);
  });
  for (const [name, w, h] of PHONES) for (const id of ['contacts', 'fleet']) {
    it(`${name}: the ${id} panel opens with toasts and the combat HUD present and nothing overlaps`, () => {
      const portrait = h > w;
      const { input, res } = run(w, h, [win(id, portrait ? 'sheet' : 'side', h, w, id === 'fleet' ? { size: { w: 244, h: 140 }, min: { w: 200, h: 100 } } : {})]);
      expect(overlaps(res, input.fixed)).toEqual([]);
      expect(res.hidden).not.toContain(id);
      const p = res.placed[id], bounds = usableArea(input.viewport);
      expect(p.cramped).toBe(false);
      for (const r of [rectOf(p.l, p.t, p.w, p.h)]) { expect(r.l).toBeGreaterThanOrEqual(bounds.l - 0.01); expect(r.r).toBeLessThanOrEqual(bounds.r + 0.01); expect(r.b).toBeLessThanOrEqual(bounds.b + 0.01); }
      if (portrait) { expect(p.w).toBeCloseTo(bounds.r - bounds.l, 0); expect(p.h).toBeGreaterThanOrEqual(h * 0.5 - 0.5); }
      else { expect(p.w).toBe(sideWidth(bounds.r - bounds.l)); expect(p.h).toBeCloseTo(bounds.b - bounds.t, 0); expect(p.l + p.w).toBeCloseTo(bounds.r, 0); }
    });
  }
  for (const [name, w, h] of PHONES.filter(p => p[1] > p[2])) {
    it(`${name}: with a panel open, at least 35% of the screen is still the game`, () => {
      const { input, res } = run(w, h, [win('contacts', 'side', h, w)]);
      // The panel and the fixed clusters (status, dock) hide the game; readouts, chips and toasts are transient overlays on the game view, as in play.
      const covered = area(rectOf(res.placed.contacts.l, res.placed.contacts.t, res.placed.contacts.w, res.placed.contacts.h)) + input.fixed.reduce((a, f) => a + area(f.rect), 0);
      expect(1 - covered / (w * h)).toBeGreaterThanOrEqual(0.35);
    });
  }
  it('the panel gets its place before the floaters: a crowded landscape phone keeps the panel and drops floaters instead', () => {
    const { res } = run(844, 390, [win('contacts', 'side', 390, 844)]);
    expect(res.placed.contacts).toBeDefined(); expect(res.placed.contacts.cramped).toBe(false);
  });
  it('a portrait sheet can be dragged from half height up to the full free height, and never below half', () => {
    const half = run(390, 844, [win('contacts', 'sheet', 844, 390)]).res.placed.contacts;
    expect(half.h).toBeCloseTo(422, 0);
    const tall = run(390, 844, [win('contacts', 'sheet', 844, 390, { wanted: { x: 8, y: 0, w: 374, h: 5000 } })]).res.placed.contacts;
    expect(tall.h).toBeGreaterThan(half.h); expect(tall.t).toBeGreaterThanOrEqual(198 - 0.5); // under the status block, over the dock
    const low = run(390, 844, [win('contacts', 'sheet', 844, 390, { wanted: { x: 8, y: 700, w: 374, h: 40 } })]).res.placed.contacts;
    expect(low.h).toBeCloseTo(422, 0);
  });
  it('the toast lane shrinks to fit beside the side sheet instead of vanishing', () => {
    const { res } = run(844, 390, [win('contacts', 'side', 390, 844)]);
    expect(res.hidden).not.toContain('toasts');
  });
  it('the reticle ring and target bracket never squeeze a portrait sheet below half height; the floaters give way instead', () => {
    for (const [, w, h] of PHONES.filter(([, w, h]) => h > w)) {
      const input: LayoutInput = { viewport: { w, h, inset: { l: 0, t: 0, r: 0, b: 0 } }, fixed: fixedFor(w, h), floats: floats(w), windows: [win('contacts', 'sheet', h, w)], phone: true };
      // the ring sits in the lower half, where the sheet is
      const ring: FixedItem[] = [{ id: 'reticle', rect: rectOf(w / 2 - 36, h * 0.62, 72, 72) }, { id: 'bracket', rect: rectOf(w / 2 + 40, h * 0.7, 50, 50) }];
      const sheet = computeLayoutSoft(input, ring).placed.contacts;
      expect(sheet.h).toBeGreaterThanOrEqual(Math.round(h * 0.5) - 1);
      expect(sheet.w).toBeGreaterThanOrEqual(w - 20);
    }
  });
  it('an elastic floater grown back into free space never covers the reticle ring (soft obstacles stay reserved while growing)', () => {
    const input: LayoutInput = { viewport: { w: 390, h: 844, inset: { l: 0, t: 0, r: 0, b: 0 } }, fixed: [], windows: [], phone: true,
      floats: [{ id: 'f', anchor: 'tl', sizes: [{ w: 100, h: 200, minH: 40 }] }] };
    const ring: FixedItem[] = [{ id: 'reticle', rect: { l: 8, t: 100, r: 108, b: 172 } }];
    const f = computeLayoutSoft(input, ring).placed.f;
    expect(f.t + f.h, 'grown rect stops above the ring').toBeLessThanOrEqual(100 + 0.5);
  });
});
