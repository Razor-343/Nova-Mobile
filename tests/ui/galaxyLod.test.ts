// Galaxy-map zoom ramps, label culling and viewport culling (ISL-83). The draw itself is checked in e2e/galaxy-map-lod.spec.ts.
import { describe, it, expect, afterEach } from 'vitest';
import { galaxy } from '../../src/sim/game/galaxy';
import {
  CELL, LEGACY_SIZE, regionCentreX, regionCentreY, regionCount, regionOfSector, regionSummary, sectorBounds, sectorBuilt, sectorCount, sectorX0, sectorY0,
  sectorsInRect, sectorsOfRegion, setGalaxySize, summarisedSectors,
} from '../../src/sim/game/galaxyScale';
import {
  CAPITAL_LABEL_K0, DETAIL_K0, DOT_K, FADE_K0, FADE_K1, ICON_K, LABEL_K0, LOD_SECTOR_K, LabelGrid, buildNext, clearWanted, detailAlpha, labelAlpha, laneStyle,
  GIANT_LUM, crowdAlpha, fieldBrightness, fieldLoadAlpha, fieldZoomAlpha, FIELD_MAX_SECTORS, lumScale, pointAlpha, starSpacingPx,
  lodOf, markRadius, posX, posY, sectorAtScreen, smooth, systemMix, tintAlpha, visibleSectors, wantSector, zoomRange,
} from '../../src/ui/galaxyLod';

afterEach(() => { setGalaxySize(LEGACY_SIZE); clearWanted(); });
/** Zoom levels one wheel notch apart (the map's 1.15 step), across the whole scaled range. */
const notches = (): number[] => { const ks: number[] = []; for (let k = 0.012; k <= 3; k *= 1.15) ks.push(k); return ks; };
const increasing = (f: (k: number) => number) => notches().every((k, i, a) => i === 0 || f(k) >= f(a[i - 1]) - 1e-12);

describe('zoom ramps', () => {
  it('smooth clamps to 0..1 and is monotone', () => {
    expect(smooth(1, 2, 0)).toBe(0); expect(smooth(1, 2, 3)).toBe(1); expect(smooth(1, 2, 1.5)).toBeCloseTo(0.5);
    expect(increasing(k => smooth(0.1, 0.5, k))).toBe(true);
  });
  it('the overview cross-fades into the systems over a zoom range, not at one band edge', () => {
    expect(systemMix(FADE_K0 * 0.99, true)).toBe(0); expect(systemMix(FADE_K1 * 1.01, true)).toBe(1);
    expect(FADE_K0).toBeLessThan(LOD_SECTOR_K); expect(FADE_K1).toBeGreaterThan(LOD_SECTOR_K);
    const mid = systemMix(LOD_SECTOR_K, true); expect(mid).toBeGreaterThan(0.2); expect(mid).toBeLessThan(0.9);
    expect(increasing(k => systemMix(k, true))).toBe(true);
    // no pop: one wheel notch never moves either layer by more than half its opacity
    const ks = notches(); for (let i = 1; i < ks.length; i++) expect(Math.abs(systemMix(ks[i], true) - systemMix(ks[i - 1], true))).toBeLessThan(0.5);
    expect(systemMix(0.012, false)).toBe(1);                 // the 180 galaxy has no overview
  });
  it('system marks shrink to a 1.5-2.5 px dot zoomed out and reach the old icon size zoomed in', () => {
    for (const cap of [false, true]) {
      const d = 2 * markRadius(DOT_K, cap); expect(d).toBeGreaterThanOrEqual(1.5); expect(d).toBeLessThanOrEqual(2.5);
      expect(2 * markRadius(0.012, cap)).toBe(d);
      expect(increasing(k => markRadius(k, cap))).toBe(true);
    }
    expect(markRadius(ICON_K, false)).toBe(4); expect(markRadius(ICON_K, true)).toBe(6); expect(markRadius(3, true)).toBe(6);
  });
  it('rings and badges appear only once the marks are icons', () => {
    expect(detailAlpha(DETAIL_K0)).toBe(0); expect(detailAlpha(0.15)).toBe(0); expect(detailAlpha(0.55)).toBe(1);
    expect(DETAIL_K0).toBeGreaterThan(FADE_K1);               // never on while the overview is still fading out
  });
  it('lanes are faint hairlines zoomed out and the old 1 px / 0.22 zoomed in; gate lanes are brighter', () => {
    const out = laneStyle(0.02, false), inn = laneStyle(0.55, false);
    expect(out.width).toBeLessThanOrEqual(0.5); expect(out.alpha).toBeLessThan(0.1);
    expect(inn.width).toBe(1); expect(inn.alpha).toBeCloseTo(0.22);
    expect(increasing(k => laneStyle(k, false).width)).toBe(true); expect(increasing(k => laneStyle(k, false).alpha)).toBe(true);
    for (const k of notches()) expect(laneStyle(k, true).alpha).toBeGreaterThan(laneStyle(k, false).alpha);
  });
  it('labels: player/route/mission always, capitals before ordinary systems, all names by the old 0.45 threshold', () => {
    for (const k of notches()) expect(labelAlpha(k, 'priority')).toBe(1);
    expect(labelAlpha(LABEL_K0, 'system')).toBe(0); expect(labelAlpha(0.45, 'system')).toBe(1);
    expect(labelAlpha(CAPITAL_LABEL_K0, 'capital')).toBe(0); expect(labelAlpha(0.3, 'capital')).toBe(1);
    for (const k of notches()) expect(labelAlpha(k, 'capital')).toBeGreaterThanOrEqual(labelAlpha(k, 'system'));
  });
  it('stars (ISL-141): points fade into the field and the field into the galaxy image, with no gap and no band switch', () => {
    const ks = notches();
    expect(pointAlpha(ks[0])).toBe(0); expect(pointAlpha(0.55)).toBe(1); expect(fieldZoomAlpha(ks[0])).toBe(1); expect(fieldZoomAlpha(0.55)).toBe(0);
    expect(increasing(pointAlpha)).toBe(true); expect(increasing(k => -fieldZoomAlpha(k))).toBe(true);
    for (let i = 0; i < ks.length; i++) {
      // at every zoom the stars are drawn by the points, the field or both
      expect(Math.max(pointAlpha(ks[i]), fieldZoomAlpha(ks[i])), `k=${ks[i]}`).toBeGreaterThan(0.75);
      // one wheel notch never moves a layer by more than half its opacity
      if (i) { expect(Math.abs(pointAlpha(ks[i]) - pointAlpha(ks[i - 1]))).toBeLessThan(0.5); expect(Math.abs(fieldZoomAlpha(ks[i]) - fieldZoomAlpha(ks[i - 1]))).toBeLessThan(0.5); }
    }
    // the field hands over to the image by the screen's sector count, smoothly
    expect(fieldLoadAlpha(100)).toBe(1); expect(fieldLoadAlpha(FIELD_MAX_SECTORS)).toBe(0); expect(fieldLoadAlpha(FIELD_MAX_SECTORS * 0.8)).toBeGreaterThan(0.2);
    // points start where stars are 6 px apart and are all on by 22 px
    expect(starSpacingPx(0.1)).toBeCloseTo(16); expect(pointAlpha(6 / 160)).toBe(0); expect(pointAlpha(22 / 160)).toBe(1);
  });
  it('stars (ISL-141): opacity and brightness follow the on-screen density, so the view never saturates', () => {
    // field: exposure against the screen's own mean; no count reaches full white, and denser bins stay brighter
    for (const mean of [0.02, 0.5, 1, 4, 30]) {
      expect(fieldBrightness(mean, mean)).toBeGreaterThan(0.35); expect(fieldBrightness(mean, mean)).toBeLessThan(0.6);
      expect(fieldBrightness(1e6, mean)).toBeLessThanOrEqual(1); expect(fieldBrightness(3 * mean, mean)).toBeLessThan(0.9);
      expect(fieldBrightness(2 * mean, mean)).toBeGreaterThan(fieldBrightness(mean, mean));
    }
    // points: alone at full opacity, among n at about 1/n, so a crowd sums to about one point's light
    expect(crowdAlpha(1)).toBe(1); expect(crowdAlpha(0)).toBe(1);
    for (const n of [2, 5, 20, 100]) { expect(crowdAlpha(n)).toBeLessThan(crowdAlpha(n - 1)); expect(n * crowdAlpha(n)).toBeLessThan(1.6); }
    // size by luminosity: a red dwarf smaller than the Sun, a bright giant bigger, all within 0.6-1.6 of the base mark
    expect(lumScale(0.001)).toBeLessThan(lumScale(1)); expect(lumScale(GIANT_LUM)).toBeGreaterThan(lumScale(1));
    for (const l of [1e-6, 1e-3, 1, 1e3, 1e6]) { expect(lumScale(l)).toBeGreaterThanOrEqual(0.6); expect(lumScale(l)).toBeLessThanOrEqual(1.6); }
  });
  it('territory tint stays light', () => {
    expect(tintAlpha(0)).toBe(0); expect(tintAlpha(1)).toBeLessThan(0.4); expect(tintAlpha(0.5)).toBeLessThan(tintAlpha(1)); expect(tintAlpha(1, true)).toBeLessThan(0.1);
  });
});

describe('label culling', () => {
  it('rejects a label that would overlap one already placed, and keeps forced labels', () => {
    const g = new LabelGrid(); g.reset(400, 300);
    expect(g.place(100, 100, 60, 13)).toBe(true);
    expect(g.place(120, 105, 60, 13)).toBe(false);
    expect(g.place(100, 140, 60, 13)).toBe(true);
    expect(g.place(110, 100, 60, 13, true)).toBe(true);       // forced: drawn anyway
    expect(g.place(-200, 100, 60, 13)).toBe(false);           // entirely off screen
    expect(g.place(10, 200, 60, 13)).toBe(false);             // would be cut off by the edge
    expect(g.place(10, 200, 60, 13, true)).toBe(true);
    g.reset(400, 300); expect(g.boxes.length).toBe(0); expect(g.place(120, 105, 60, 13)).toBe(true);
  });
  it('never lets two unforced labels overlap', () => {
    const g = new LabelGrid(); g.reset(412, 520); let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 2000; i++) g.place(rnd() * 412, rnd() * 520, 20 + rnd() * 80, 13);
    const b = g.boxes; expect(b.length / 4).toBeGreaterThan(20);
    for (let i = 0; i < b.length; i += 4) for (let j = i + 4; j < b.length; j += 4)
      expect(b[i] < b[j + 2] && b[j] < b[i + 2] && b[i + 1] < b[j + 3] && b[j + 1] < b[i + 3], `labels ${i / 4} and ${j / 4} overlap`).toBe(false);
  });
});

describe('viewport culling', () => {
  it('sectorsInRect matches a scan of every sector, and visits only the cells in the rectangle', () => {
    setGalaxySize(10000); let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const out: number[] = [];
    for (let n = 0; n < 50; n++) {
      const x0 = (rnd() - 0.5) * 20000, y0 = (rnd() - 0.5) * 20000, x1 = x0 + rnd() * 6000, y1 = y0 + rnd() * 6000;
      const brute: number[] = []; for (let si = 0; si < sectorCount(); si++) { const b = sectorBounds(si); if (b.x1 > x0 && b.x0 <= x1 && b.y1 > y0 && b.y0 <= y1) brute.push(si); }
      expect(sectorsInRect(x0, y0, x1, y1, out).slice().sort((a, b) => a - b)).toEqual(brute.sort((a, b) => a - b));
    }
  });
  it('sectorAtScreen is the sector under the point', () => {
    setGalaxySize(10000); const v = { x: 0, y: 0, k: 0.05 };
    for (const si of [0, 17, 50, 99]) {
      const b = sectorBounds(si), mx = ((b.x0 + b.x1) / 2 - v.x) * v.k + 200, my = ((b.y0 + b.y1) / 2 - v.y) * v.k + 150;
      expect(sectorAtScreen(v, 400, 300, mx, my)).toBe(si);
    }
    expect(sectorAtScreen(v, 400, 300, -1e6, -1e6)).toBe(-1);
  });
  it('what is drawn depends on the viewport, not the galaxy size', () => {
    const out: number[] = []; const v = { x: 0, y: 0, k: 0.3 };
    setGalaxySize(2000); const a = visibleSectors(v, 412, 520, 40, out).length;
    setGalaxySize(10000); const b = visibleSectors(v, 412, 520, 40, out).length;
    expect(a).toBe(b); expect(b).toBeLessThanOrEqual(Math.ceil((412 + 80) / 0.3 / CELL + 1) * Math.ceil((520 + 80) / 0.3 / CELL + 1));
  });
  it("a visible region's owner lookup reads only that region's sectors", () => {
    setGalaxySize(10000);
    // membership and centres are built once with the grid: lookups return the cached list instead of scanning every sector
    expect(sectorsOfRegion(7)).toBe(sectorsOfRegion(7));
    for (let ri = 0; ri < regionCount(); ri++) {
      const m = sectorsOfRegion(ri); expect(m.length).toBeGreaterThan(0); expect(m.length).toBeLessThanOrEqual(10);
      expect(m.every(si => regionOfSector(si) === ri)).toBe(true);
      const b = m.map(sectorBounds);
      expect(regionCentreX(ri)).toBeCloseTo(b.reduce((t, q) => t + (q.x0 + q.x1) / 2, 0) / m.length);
      expect(regionCentreY(ri)).toBeCloseTo(b.reduce((t, q) => t + (q.y0 + q.y1) / 2, 0) / m.length);
    }
    expect(Array.from({ length: regionCount() }, (_, ri) => sectorsOfRegion(ri).length).reduce((a, b) => a + b, 0)).toBe(sectorCount());
    for (let si = 0; si < sectorCount(); si += 13) { const b = sectorBounds(si); expect([sectorX0(si), sectorY0(si)]).toEqual([b.x0, b.y0]); }
    // an uncached owner summary touches exactly the region's own sectors, none of the other ~990
    setGalaxySize(LEGACY_SIZE); setGalaxySize(10000); expect(summarisedSectors()).toBe(0);
    const ri = regionOfSector(500); regionSummary(ri, 40, {});
    expect(summarisedSectors()).toBe(sectorsOfRegion(ri).length);
  });
  it('positions come from the layout without generating sectors, and wanted sectors are built off the draw', () => {
    setGalaxySize(10000); const id = 4321, si = Math.floor(id / 100);
    expect(sectorBuilt(si)).toBe(false);
    const x = posX(id), y = posY(id); expect(sectorBuilt(si)).toBe(false);
    wantSector(si); wantSector(si); expect(buildNext(0)).toBe(false); expect(sectorBuilt(si)).toBe(true);
    expect(galaxy()[id].x).toBe(x); expect(galaxy()[id].y).toBe(y);
  });
  it('the 180 galaxy keeps its single system view and zoom limits', () => {
    expect(lodOf(0.25)).toBe('sector'); expect(zoomRange()).toEqual([0.25, 3]);
    expect(markRadius(0.55, false)).toBe(4); expect(detailAlpha(0.55)).toBe(1); expect(laneStyle(0.55, false)).toEqual({ width: 1, alpha: 0.22 });
    expect(posX(5)).toBe(galaxy()[5].x);
  });
});
