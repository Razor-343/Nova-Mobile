import { describe, it, expect } from 'vitest';
import { clampWindow, parseStored, resizeFrom, serializeStored, toFrac, fromFrac, windowMin, withWindow, wantedFor, HUD_LAYOUT_KEY } from '../../../src/ui/layout/windows';
import { rectOf } from '../../../src/ui/layout/geometry';

describe('window minimum size', () => {
  const m = { contentMinW: 250, chromeW: 12, floorW: 200, headerH: 80, rowH: 44, minRows: 2, chromeH: 4 };
  it('is wide enough for the widest row (no horizontal overflow) and tall enough for header plus rows', () => {
    expect(windowMin(m, 1000, 800)).toEqual({ w: 262, h: 172 });
  });
  it('never drops below the floor width when every row can truncate', () => {
    expect(windowMin({ ...m, contentMinW: 20, chromeW: 0 }, 1000, 800).w).toBe(200);
  });
  it('never exceeds the free area', () => {
    expect(windowMin({ ...m, contentMinW: 900 }, 380, 120)).toEqual({ w: 380, h: 120 });
  });
});

describe('window clamping', () => {
  const area = rectOf(8, 8, 800, 400);
  it('keeps a window inside the area and above its minimum', () => {
    expect(clampWindow({ x: -10, y: 900, w: 50, h: 50 }, { w: 236, h: 160 }, area)).toEqual({ x: 8, y: 248, w: 236, h: 160 });
    expect(clampWindow({ x: 700, y: 10, w: 2000, h: 2000 }, { w: 236, h: 160 }, area)).toEqual({ x: 8, y: 8, w: 800, h: 400 });
  });
  it('resize: stops at the minimum and at the far edges of the free area', () => {
    const start = { x: 100, y: 100, w: 300, h: 200 }, min = { w: 236, h: 160 };
    expect(resizeFrom(start, -500, -500, min, area)).toEqual({ w: 236, h: 160 });
    expect(resizeFrom(start, 5000, 5000, min, area)).toEqual({ w: 708, h: 308 });
    expect(resizeFrom(start, 50, 50, min, area)).toEqual({ w: 350, h: 250 });
  });
  it('resize in sheet mode changes the height only', () => {
    expect(resizeFrom({ x: 8, y: 100, w: 374, h: 200 }, 80, 40, { w: 374, h: 160 }, area, true)).toEqual({ w: 374, h: 240 });
  });
});

describe('persistence (per orientation, relative to the viewport)', () => {
  it('round-trips a rect through fractions', () => {
    const r = { x: 100, y: 50, w: 300, h: 200 }, f = toFrac(r, 1000, 500);
    expect(f).toEqual({ fx: 0.1, fy: 0.1, fw: 0.3, fh: 0.4 });
    expect(fromFrac(f, 1000, 500)).toEqual(r);
  });
  it('stores landscape and portrait separately and scales to a different screen', () => {
    let s = withWindow({}, 1280, 720, 'contacts', { x: 640, y: 360, w: 320, h: 360 });
    s = withWindow(s, 390, 844, 'contacts', { x: 8, y: 400, w: 374, h: 300 });
    expect(wantedFor(s, 2560, 1440, 'contacts')).toEqual({ x: 1280, y: 720, w: 640, h: 720 }); // same orientation, bigger screen
    expect(wantedFor(s, 780, 1688, 'contacts')?.h).toBeCloseTo(600);
    expect(wantedFor(s, 1280, 720, 'fleet')).toBeNull();
  });
  it('serialises and parses; the key is a local setting, not the save file', () => {
    const s = withWindow({}, 1280, 720, 'contacts', { x: 10, y: 20, w: 300, h: 200 });
    expect(parseStored(serializeStored(s))).toEqual(s);
    expect(HUD_LAYOUT_KEY).toBe('driftline.settings.hudLayout');
  });
  it('parse is tolerant: garbage, wrong types and absurd values are dropped, never thrown', () => {
    expect(parseStored(null)).toEqual({}); expect(parseStored('not json')).toEqual({}); expect(parseStored('[1,2]')).toEqual({});
    expect(parseStored(JSON.stringify({ landscape: { a: { fx: 'x', fy: 0, fw: 1, fh: 1 }, b: { fx: 0.1, fy: 0.1, fw: 0.3, fh: 0.3 }, c: { fx: 0, fy: 0, fw: 99, fh: 1 }, d: { fx: 0, fy: 0, fw: -1, fh: 1 } }, portrait: 5 })))
      .toEqual({ landscape: { b: { fx: 0.1, fy: 0.1, fw: 0.3, fh: 0.3 } } });
  });
});
