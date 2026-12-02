// The map redraw during zoom does bounded work, whatever the galaxy's size (ISL-124). Counts, not milliseconds, so the bound holds on any
// machine: per redraw, the fresh sector computations (layouts, summaries) are capped by REDRAW_BUDGET, and the drawing primitives and
// visited grid cells are capped by the screen (at 100,000 and 1,000,000 systems alike). The e2e check times the same redraws in a browser.
import { describe, it, expect, afterEach, vi } from 'vitest';
import '../../src/sim/game/galaxy';
import { LEGACY_SIZE, mapExtent, scaleWork, setGalaxySize, sectorOf } from '../../src/sim/game/galaxyScale';
import {
  LabelGrid, MAX_VISIBLE_CELLS, REDRAW_BUDGET, beginRedraw, buildNext, clearWanted, darkInView, drawOverview, lastStars, systemMix, visibleSectors, wantSector, zoomRange,
  type MapView,
} from '../../src/ui/galaxyLod';

let prims = 0;
/** A drawing context that counts what it is asked to draw and does nothing else. */
const stubCtx = () => new Proxy({} as Record<string, unknown>, {
  get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => { if (/^(fillRect|strokeRect|fillText|strokeText|drawImage|stroke|fill|putImageData)$/.test(k)) prims++; return undefined; },
  set: (t, k: string, v) => { t[k] = v; return true; },
}) as unknown as CanvasRenderingContext2D;
vi.stubGlobal('Path2D', class { rect() { prims++; } arc() { prims++; } moveTo() {} lineTo() {} });
vi.stubGlobal('ImageData', class { data: Uint8ClampedArray; constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(width * height * 4); } });
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx() }) });

afterEach(() => { setGalaxySize(LEGACY_SIZE); clearWanted(); });

const W = 412, H = 915;
/** A wheel-zoom sweep: out to the far limit and back in, at a few places (home, the core, a far arm), one redraw per notch, caches kept between redraws. */
function sweep(size: number, visit: (k: number, work: { layouts: number; summaries: number; prims: number; cells: number; points: number }) => void): void {
  setGalaxySize(size);
  const [kMin, kMax] = zoomRange(), e = mapExtent(), labels = new LabelGrid();
  const ks: number[] = []; for (let k = kMax; k > kMin; k *= 0.87) ks.push(k); ks.push(kMin); for (let k = kMin; k < kMax; k *= 1.15) ks.push(k);
  for (const [px, py] of [[0, 0], [e * 0.4, e * 0.1], [-e * 0.7, e * 0.5]]) for (const k of ks) {
    const v: MapView = { x: px, y: py, k }; const l0 = scaleWork.layouts, s0 = scaleWork.summaries; prims = 0;
    beginRedraw(); labels.reset(W, H);
    const mix = systemMix(k, true);
    // the overview and the star layers (image, field, points) at every zoom; then the dark stars on screen, as the map draws them
    drawOverview(stubCtx(), W, H, v, { alpha: 1 - mix, me: 0, day: 0, diff: {}, labels, deadline: Infinity });
    darkInView(v, W, H);
    if (mix > 0.004) { clearWanted(); const secs: number[] = []; for (const si of visibleSectors(v, W, H, 40, secs)) wantSector(si); }   // built off the draw, by buildNext
    visit(k, { layouts: scaleWork.layouts - l0, summaries: scaleWork.summaries - s0, prims, cells: visibleSectors(v, W, H, 2, []).length, points: lastStars.points });
  }
}

describe('map redraw work is bounded by the screen, not the galaxy', () => {
  for (const size of [100_000, 1_000_000]) it(`${size.toLocaleString('en-US')} systems: fresh computation per redraw is capped, drawing is capped`, () => {
    let worst = { layouts: 0, summaries: 0, prims: 0, cells: 0 }, redraws = 0;
    sweep(size, (_k, w) => { redraws++; for (const f of Object.keys(worst) as (keyof typeof worst)[]) worst[f] = Math.max(worst[f], w[f]); });
    expect(redraws).toBeGreaterThan(60);
    expect(worst.layouts, 'sector layouts generated in one redraw').toBeLessThanOrEqual(REDRAW_BUDGET.layouts + 6 * REDRAW_BUDGET.summaries);   // a summary also lays out the sector and the seat sectors around it
    // a summary is computed for a tint pixel, a region owner line or a stats line: all three draw on one budget (a region owner is summed a few sectors a frame)
    expect(worst.summaries, 'sector summaries computed in one redraw').toBeLessThanOrEqual(REDRAW_BUDGET.summaries);
    expect(worst.cells, 'grid cells visited in one redraw').toBeLessThanOrEqual(MAX_VISIBLE_CELLS);
    expect(worst.prims, 'drawing primitives in one redraw').toBeLessThan(25_000);
  });

  it('1,000,000 systems costs no more per redraw than 100,000', () => {
    const worst: Record<number, number> = {};
    for (const size of [100_000, 1_000_000]) { worst[size] = 0; sweep(size, (_k, w) => { worst[size] = Math.max(worst[size], w.layouts + w.summaries + w.prims); }); }
    expect(worst[1_000_000]).toBeLessThanOrEqual(worst[100_000] * 1.25 + 50);
  });

  it('what a bounded redraw leaves out is filled in by later frames', () => {
    setGalaxySize(1_000_000); const labels = new LabelGrid(), v: MapView = { x: 0, y: 0, k: 0.06 }, redraw = () => { beginRedraw(); labels.reset(W, H); return drawOverview(stubCtx(), W, H, v, { alpha: 1, me: 0, day: 0, diff: {}, labels, deadline: Infinity }); };
    let frames = 0; while (redraw() && frames < 2000) frames++;
    expect(frames).toBeGreaterThan(0); expect(frames).toBeLessThan(2000); expect(sectorOf(0)).toBeGreaterThanOrEqual(0);
    buildNext(0);
  });

  it('with the Territory overlay off, no sector is summarised for the tint (ISL-141: the stars carry the picture)', () => {
    const total = (terr: boolean) => {
      setGalaxySize(LEGACY_SIZE); setGalaxySize(10_000);
      const labels = new LabelGrid(), v: MapView = { x: 0, y: 0, k: 0.12 }, s0 = scaleWork.summaries;
      let frames = 0; while (frames < 2000) { beginRedraw(); labels.reset(W, H); if (!drawOverview(stubCtx(), W, H, v, { alpha: 1, me: 0, day: 0, diff: {}, labels, deadline: Infinity, terr })) break; frames++; }
      return scaleWork.summaries - s0;
    };
    const on = total(true), off = total(false);
    expect(on - off, 'one summary per tinted sector on screen').toBeGreaterThanOrEqual(visibleSectors({ x: 0, y: 0, k: 0.12 }, W, H, 2, []).length);
  });
});
