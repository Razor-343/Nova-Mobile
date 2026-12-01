// Galaxy-map levels of detail (Addendum B4, ISL-83). The 180 galaxy keeps the single system view it always had. Scaled galaxies
// read as a star map at every zoom: GALAXY and REGION draw soft territory tint, a density sample of each sector's real stars and
// hairline sector borders; SECTOR draws systems and lanes. Nothing switches at a band edge: system marks grow continuously from a
// dot to the full icon, lanes from a faint hairline, labels appear only where they fit, and the overview cross-fades into the
// systems between FADE_K0 and FADE_K1. The fourth level, the system itself, is the existing system screen.
// Cost follows the screen, not the galaxy: only the sectors in the viewport's grid cells are visited, star dots thin out as a
// sector shrinks, overview data (territory, region owners) is filled in incrementally and cached, and sectors are generated one
// per animation frame (`buildNext`) instead of inside a zoom or pan event.
import { darkSystem, isDarkId } from '../sim/game/darkSystems';
import { FACTION } from '../content/tables';
import { hex } from '../core/util';
import { galaxy } from '../sim/game/galaxy';
import {
  CELL, SECTOR_SYSTEMS, armCentreX, armCentreY, armCount, armName, armSectorCount, coarseOwner, densityAtPoint, galaxySize, isRealShape, isScaled, mapExtent, layoutOf, onGalaxyReset, regionCentreX, regionCentreY, regionCount, regionName, regionOfSector, sectorsOfRegion,
  layoutCached, sectorAtPoint, sectorBounds, sectorBuilt, sectorCount, sectorGrid, summaryCached, sectorName, sectorOf, sectorSummary, sectorSystems, sectorX0, sectorY0, sectorsInRect,
} from '../sim/game/galaxyScale';

export type Lod = 'arm' | 'galaxy' | 'region' | 'sector';
export interface MapView { x: number; y: number; k: number }
export const LOD_REGION_K = 0.045, LOD_SECTOR_K = 0.2;
/** Real-shaped galaxies (100,000 and up) have a band above the galaxy one: the arms and the core, named, with regions too small to read. */
export const LOD_ARM_K = 0.005;
/** Narrowest map the zoom-out must fit, in CSS px (a small phone). */
const FIT_PX = 340;

/** Zoom limits: 180 keeps its original 0.25-3; scaled galaxies zoom out far enough to see the whole thing (at 1,000,000 systems that is about 0.0014). */
export const zoomRange = (): [number, number] => !isScaled(galaxySize()) ? [0.25, 3] : isRealShape(galaxySize()) ? [Math.min(0.012, FIT_PX / (2 * mapExtent())), 3] : [0.012, 3];
/** The band a tap acts in: below SECTOR a tap zooms into the sector under it, from SECTOR on it selects a system. */
export const lodOf = (k: number): Lod => !isScaled(galaxySize()) || k >= LOD_SECTOR_K ? 'sector' : k >= LOD_REGION_K ? 'region' : isRealShape(galaxySize()) && k < LOD_ARM_K ? 'arm' : 'galaxy';
/** Cells narrower than this (CSS px) draw no per-sector content in real-shaped galaxies: a screen full of sectors costs the same as a few. */
export const OVERVIEW_CELL_PX = 18;
/** Arm names: shown zoomed far out, fading as the regions become readable. */
export const armLabelAlpha = (k: number): number => 1 - smooth(LOD_ARM_K * 1.2, LOD_ARM_K * 2.4, k);
/** Region names in a real-shaped galaxy wait until a region (5 sectors wide) is wide enough to hold its name. */
export const regionFitAlpha = (k: number): number => smooth(40, 70, 5 * CELL * k);
/** The most sectors whose star dots one frame will draw (a phone-sized screen at OVERVIEW_CELL_PX shows about 950). */
export const MAX_DOT_SECTORS = 1100;

// ---------------------------------------------------------------- per-redraw work budget

/**
 * What one map redraw may compute from scratch, whatever the galaxy's size (ISL-124). Everything else a redraw touches is cached or
 * a lookup over the sectors on screen (at most MAX_VISIBLE_CELLS grid cells, and star dots thinned to the screen's area). Work
 * over budget is left for the next animation frame (the redraw reports `more`), so a run of wheel events costs the same per event
 * at 1,000,000 systems as at 10,000, and the picture fills in as frames come.
 */
export const REDRAW_BUDGET = { layouts: 6, summaries: 3, farRows: 4, glowRows: 2 };
const used = { layouts: 0, summaries: 0 };
/** Called at the top of every redraw. */
export function beginRedraw(): void { used.layouts = used.summaries = 0; }
/** Takes one of the redraw's fresh-layout allowances; false when a sector's layout is neither cached nor affordable. */
const takeLayout = (si: number): boolean => layoutCached(si) || used.layouts++ < REDRAW_BUDGET.layouts;
const takeSummary = (si: number): boolean => summaryCached(si) || used.summaries++ < REDRAW_BUDGET.summaries;

// ---------------------------------------------------------------- zoom ramps (pure; tests/ui/galaxyLod.test.ts)

/** The overview hands over to systems and lanes between these zooms: overview alone below FADE_K0, systems alone above FADE_K1. */
export const FADE_K0 = 0.13, FADE_K1 = 0.24;
/** A system mark grows from a dot of radius DOT_R (CSS px) at DOT_K to the full icon at ICON_K. */
export const DOT_K = 0.12, ICON_K = 0.42, DOT_R = 1;
/** Control rings fade in over this range; below it a system is a plain dot. */
export const DETAIL_K0 = 0.26, DETAIL_K1 = 0.38;
/** Ordinary system names fade in over LABEL_K, capitals' over CAPITAL_LABEL_K. The player's, route and mission labels are always on. */
export const LABEL_K0 = 0.3, LABEL_K1 = 0.42, CAPITAL_LABEL_K0 = 0.17, CAPITAL_LABEL_K1 = 0.24;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 at or below a, 1 at or above b, smooth (no kink) in between. */
export function smooth(a: number, b: number, v: number): number { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }
/** Opacity of the systems layer (the overview gets 1 minus this). Always 1 in the 180 galaxy, which has no overview. */
export const systemMix = (k: number, scaled = isScaled(galaxySize())): number => scaled ? smooth(FADE_K0, FADE_K1, k) : 1;
/** Radius in CSS px of a system mark. */
export const markRadius = (k: number, capital: boolean): number => lerp(capital ? DOT_R * 1.2 : DOT_R, capital ? 6 : 4, smooth(DOT_K, ICON_K, k));
/** Opacity of a system's control ring. */
export const detailAlpha = (k: number): number => smooth(DETAIL_K0, DETAIL_K1, k);
/** Lane stroke: a faint hairline zoomed out, the old 1 px at 0.22 alpha zoomed in. Gate lanes between sectors stay a little brighter. */
export function laneStyle(k: number, gate: boolean): { width: number; alpha: number } {
  const t = smooth(0.05, ICON_K, k), a = lerp(0.07, 0.22, t);
  return { width: lerp(0.5, 1, t) + (gate ? 0.25 : 0), alpha: gate ? Math.min(0.45, a * 1.7) : a };
}
export type LabelKind = 'priority' | 'capital' | 'system';
/** Opacity of a system name before collision culling. */
export const labelAlpha = (k: number, kind: LabelKind): number =>
  kind === 'priority' ? 1 : kind === 'capital' ? smooth(CAPITAL_LABEL_K0, CAPITAL_LABEL_K1, k) : smooth(LABEL_K0, LABEL_K1, k);
/** How many of a sector's stars the overview draws when the cell is `cellPx` wide: about one per 36 px², so the density, not the count, holds as you zoom out. */
export const starDotCount = (cellPx: number): number => cellPx < 4 ? 0 : Math.min(SECTOR_SYSTEMS, Math.ceil(cellPx * cellPx / 36));
/** Real-shaped galaxies draw dots only once a sector is OVERVIEW_CELL_PX wide: below that the density glow and territory tint carry the picture. */
const dotsFor = (cellPx: number): number => isRealShape(galaxySize()) && cellPx < OVERVIEW_CELL_PX ? 0 : starDotCount(cellPx);
/** Side in CSS px of an overview star dot: 1 px fully zoomed out, the system dot's size where the overview hands over. */
export const starDotSize = (k: number): number => lerp(1, 2 * DOT_R, smooth(0.012, DOT_K, k));
/** Sector name and stats line opacity by the cell's on-screen width. */
export const sectorLabelAlpha = (cellPx: number): number => smooth(90, 130, cellPx);
export const sectorStatsAlpha = (cellPx: number): number => smooth(170, 220, cellPx);
/** Region names: full at galaxy zoom, quieter at region zoom, gone as systems take over. The owner line under them only at galaxy zoom. */
export const regionOwnerAlpha = (k: number): number => 1 - smooth(LOD_REGION_K * 0.9, LOD_REGION_K * 1.6, k);
export const regionLabelAlpha = (k: number): number => (0.45 + 0.55 * regionOwnerAlpha(k)) * (1 - smooth(0.1, 0.16, k));
/** Territory tint opacity for a sector whose dominant power holds `share` (0..1) of it. Unclaimed space has none and independent
 *  worlds only a trace, so the map shows the powers' territory, not a grey grid. */
export const tintAlpha = (share: number, neutral = false): number => share <= 0 ? 0 : (0.08 + 0.3 * Math.min(1, share)) * (neutral ? 0.25 : 1);
/** Rough width of a label (system-ui at `px`), so culling needs no measureText. */
export const textWidth = (s: string, px: number): number => s.length * px * 0.56;

// ---------------------------------------------------------------- label culling

/**
 * Screen-space label culling: a coarse occupancy grid of C-px cells. A label is placed only when every cell its box touches is
 * free, so two placed labels never overlap (the grid errs toward leaving a gap). Reused every frame.
 */
export class LabelGrid {
  static readonly C = 6;
  private cols = 0; private rows = 0; private W = 0; private H = 0; private occ = new Uint8Array(0);
  /** Placed boxes, four numbers each (x0, y0, x1, y1): read by the tests and the e2e overlap check. */
  readonly boxes: number[] = [];
  /** How many of the placed boxes were forced (always-on labels may touch each other; no other label may touch anything). */
  forced = 0;
  reset(W: number, H: number): void {
    this.W = W; this.H = H;
    this.cols = Math.max(1, Math.ceil(W / LabelGrid.C)); this.rows = Math.max(1, Math.ceil(H / LabelGrid.C));
    const n = this.cols * this.rows; if (this.occ.length < n) this.occ = new Uint8Array(n); else this.occ.fill(0, 0, n);
    this.boxes.length = 0; this.forced = 0;
  }
  /** Reserves a w x h box centred on cx with its bottom edge at `by`. Returns false (reserving nothing) when it is off screen or
   *  something is already there, or (unless forced) it would be cut off by the screen edge; `force` places it regardless (labels that must always show). */
  place(cx: number, by: number, w: number, h: number, force = false): boolean {
    const C = LabelGrid.C, x0 = cx - w / 2, y0 = by - h;
    if (!force && (x0 < 0 || y0 < 0 || x0 + w > this.W || by > this.H)) return false;
    const c0 = Math.max(0, Math.floor(x0 / C)), c1 = Math.min(this.cols - 1, Math.floor((x0 + w) / C));
    const r0 = Math.max(0, Math.floor(y0 / C)), r1 = Math.min(this.rows - 1, Math.floor(by / C));
    if (c0 > c1 || r0 > r1) return force;   // off screen: nothing to reserve
    if (!force) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.occ[r * this.cols + c]) return false;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.occ[r * this.cols + c] = 1;
    this.boxes.push(x0, y0, x0 + w, by); if (force) this.forced++;
    return true;
  }
}

// ---------------------------------------------------------------- batching

/** One Path2D per style per frame: a fill or stroke per colour instead of one per system. */
export class Batch {
  private m = new Map<string, Path2D>();
  path(style: string): Path2D { let p = this.m.get(style); if (!p) this.m.set(style, p = new Path2D()); return p; }
  /** A round mark; tiny ones are squares, which read the same and rasterise far cheaper. */
  dot(style: string, x: number, y: number, r: number): void {
    const p = this.path(style); if (r < 1.6) p.rect(x - r, y - r, 2 * r, 2 * r); else { p.moveTo(x + r, y); p.arc(x, y, r, 0, 6.2832); }
  }
  arc(style: string, x: number, y: number, r: number, a0: number, a1: number): void {
    const p = this.path(style); p.moveTo(x + r * Math.cos(a0), y + r * Math.sin(a0)); p.arc(x, y, r, a0, a1);
  }
  fill(c: CanvasRenderingContext2D, alpha: number): void {
    if (alpha > 0.004) { c.globalAlpha = alpha; for (const [s, p] of this.m) { c.fillStyle = s; c.fill(p); } c.globalAlpha = 1; }
    this.m.clear();
  }
  stroke(c: CanvasRenderingContext2D, alpha: number, width: number): void {
    if (alpha > 0.004) { c.globalAlpha = alpha; c.lineWidth = width; for (const [s, p] of this.m) { c.strokeStyle = s; c.stroke(p); } c.globalAlpha = 1; }
    this.m.clear();
  }
}

/** A map label with a dark halo, so it stays readable over stars, lanes and the route. Uses the current font, fill and alpha. */
export function haloText(x: CanvasRenderingContext2D, s: string, px: number, py: number): void {
  x.lineJoin = 'round'; x.lineWidth = 3; x.strokeStyle = 'rgba(4,6,12,0.85)'; x.strokeText(s, px, py); x.fillText(s, px, py);
}

const facCols = new Map<string, string>();
/** Faction colour as a cached CSS string (no string building in draw loops). */
export function facCol(f: string): string { let c = facCols.get(f); if (!c) facCols.set(f, c = FACTION[f] ? hex(FACTION[f].color) : '#566070'); return c; }
const starCols = new Map<number, string>();
const starCol = (n: number) => { let c = starCols.get(n); if (!c) starCols.set(n, c = hex(n)); return c; };

// ---------------------------------------------------------------- positions and visible sectors

/** Map position of any system without generating its sector (scaled galaxies read the cheap layout). */
export function posX(id: number): number { return isDarkId(id) ? darkSystem(id)?.x ?? 0 : isScaled(galaxySize()) ? layoutOf(sectorOf(id)).x[id % SECTOR_SYSTEMS] : galaxy()[id].x; }
export function posY(id: number): number { return isDarkId(id) ? darkSystem(id)?.y ?? 0 : isScaled(galaxySize()) ? layoutOf(sectorOf(id)).y[id % SECTOR_SYSTEMS] : galaxy()[id].y; }

/** Sectors overlapping the viewport grown by `marginPx`, into `out`. Visits only the grid cells on screen. */
export function visibleSectors(v: MapView, W: number, H: number, marginPx: number, out: number[], maxCells = MAX_VISIBLE_CELLS): number[] {
  const hw = (W / 2 + marginPx) / v.k, hh = (H / 2 + marginPx) / v.k;
  return sectorsInRect(v.x - hw, v.y - hh, v.x + hw, v.y + hh, out, maxCells);
}
/** Most grid cells one frame looks at (a phone screen of 18 px cells is about 950; a whole-galaxy view is sampled down to this, not scanned). */
export const MAX_VISIBLE_CELLS = 2400;

// Regions already labelled this frame (a set of the few on screen, never sized by the galaxy).
const labelled = new Set<number>();
onGalaxyReset(() => { labelled.clear(); tint.clear(); farTint.clear(); sectorTint.clear(); glow.clear(); regionOwner.clear(); regionAcc.clear(); pending.length = 0; });

/** Key of the day-dependent overview data: it changes with the galaxy, the day and the player's conquests. */
const dataKey = (day: number, diff: Record<string, string>) => `${galaxySize()}|${day}|${Object.keys(diff).length}`;

/**
 * Territory tint as a tiny image, one pixel per sector, drawn scaled up with smoothing: soft faction colour that blends across
 * sector borders instead of a grid of tiles. Pixels are filled as their sectors come on screen, within a time budget per frame.
 */
class TintMap {
  private cv: HTMLCanvasElement | null = null; private img: ImageData | null = null; private filled = new Uint8Array(0);
  private key = ''; private dirty = false;
  clear(): void { this.key = ''; }
  /** Fills visible sectors' pixels until `deadline`; returns whether a visible sector is still missing. */
  update(sectors: number[], day: number, diff: Record<string, string>, deadline: number, coarse = false): boolean {
    const { gw, gh } = sectorGrid(); const key = dataKey(day, diff) + (coarse ? '|c' : '');
    if (key !== this.key || !this.cv) {
      if (!this.cv) this.cv = document.createElement('canvas');
      if (this.cv.width !== gw + 2 || this.cv.height !== gh + 2) { this.cv.width = gw + 2; this.cv.height = gh + 2; this.img = null; }
      if (!this.img) this.img = new ImageData(gw + 2, gh + 2); else this.img.data.fill(0);
      if (this.filled.length !== gw * gh) this.filled = new Uint8Array(gw * gh); else this.filled.fill(0);
      this.key = key; this.dirty = true;
    }
    let more = false; const d = this.img!.data;
    for (const si of sectors) {
      if (this.filled[si]) continue;
      if (performance.now() > deadline || (!coarse && !takeSummary(si))) { more = true; break; }
      // zoomed far out (real-shaped galaxies) the tint is each sector's strongest claim from the seats alone: microseconds, no systems built
      const dom = coarse ? coarseOwner(si) : '', s = coarse ? null : sectorSummary(si, day, diff), f = FACTION[coarse ? dom : s!.dominant];
      const gx = Math.round(sectorX0(si) / CELL + gw / 2) + 1, gy = Math.round(sectorY0(si) / CELL + gh / 2) + 1, i = (gy * (gw + 2) + gx) * 4;
      if (f) { d[i] = (f.color >> 16) & 255; d[i + 1] = (f.color >> 8) & 255; d[i + 2] = f.color & 255; d[i + 3] = Math.round(255 * tintAlpha(s ? (s.byFaction[s.dominant] ?? 0) / s.systems : 0.7, (coarse ? dom : s!.dominant) === 'independent')); }
      this.filled[si] = 1; this.dirty = true;
    }
    if (this.dirty) { this.cv!.getContext('2d')!.putImageData(this.img!, 0, 0); this.dirty = false; }
    return more;
  }
  draw(x: CanvasRenderingContext2D, v: MapView, W: number, H: number, alpha: number): void {
    if (!this.cv) return; const { gw, gh } = sectorGrid();
    const px = (-(gw / 2 + 1) * CELL - v.x) * v.k + W / 2, py = (-(gh / 2 + 1) * CELL - v.y) * v.k + H / 2;
    x.globalAlpha = alpha; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(this.cv, px, py, (gw + 2) * CELL * v.k, (gh + 2) * CELL * v.k); x.globalAlpha = 1;
  }
}
const tint = new TintMap();

/**
 * Real-shaped galaxies, whole-galaxy zoom: the territory as a fixed 128 x 128 image of the strongest seat claim at each pixel's map
 * position, filled a few rows per frame. Its cost is the image, whatever the galaxy's size (no sector is enumerated).
 */
class FarTint {
  private cv: HTMLCanvasElement | null = null; private img: ImageData | null = null; private row = 0; private ext = 0; private n = 128; private memo = new Map<number, number>();
  clear(): void { this.cv = null; this.img = null; this.row = 0; this.memo.clear(); }
  update(deadline: number): boolean {
    const n = this.n; if (!this.cv) { this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = n; this.img = new ImageData(n, n); this.row = 0; this.ext = mapExtent(); }
    if (this.row >= n) return false;
    const d = this.img!.data;
    const stop = Math.min(n, this.row + REDRAW_BUDGET.farRows);
    while (this.row < stop && performance.now() < deadline) {
      const j = this.row++;
      for (let i = 0; i < n; i++) {
        const si = sectorAtPoint(((i + 0.5) / n * 2 - 1) * this.ext, ((j + 0.5) / n * 2 - 1) * this.ext); if (si < 0) continue;
        let c = this.memo.get(si); if (c === undefined) { const f = FACTION[coarseOwner(si)]; c = f ? f.color : -1; if (this.memo.size > 4096) this.memo.clear(); this.memo.set(si, c); }
        if (c < 0) continue; const o = (j * n + i) * 4; d[o] = (c >> 16) & 255; d[o + 1] = (c >> 8) & 255; d[o + 2] = c & 255; d[o + 3] = Math.round(255 * tintAlpha(0.7, c === FACTION.independent?.color));
      }
    }
    this.cv.getContext('2d')!.putImageData(this.img!, 0, 0); return this.row < n;
  }
  draw(x: CanvasRenderingContext2D, v: MapView, W: number, H: number, alpha: number): void {
    if (!this.cv) return; const e = this.ext, px = (-e - v.x) * v.k + W / 2, py = (-e - v.y) * v.k + H / 2;
    x.globalAlpha = alpha; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(this.cv, px, py, 2 * e * v.k, 2 * e * v.k); x.globalAlpha = 1;
  }
}
const farTint = new FarTint();

/**
 * Real-shaped galaxies, below whole-galaxy zoom: each visible sector's tint, a colour kept in a bounded cache and drawn as a rectangle.
 * Only the sectors on screen are ever looked at, so the cost follows the screen, not the galaxy.
 */
class SectorTint {
  private cache = new Map<number, string>(); private key = '';
  clear(): void { this.cache.clear(); this.key = ''; }
  update(sectors: number[], day: number, diff: Record<string, string>, deadline: number): boolean {
    const key = dataKey(day, diff); if (key !== this.key) { this.cache.clear(); this.key = key; }
    if (this.cache.size > 6000) this.cache.clear();
    for (const si of sectors) {
      if (this.cache.has(si)) continue;
      if (performance.now() > deadline || !takeSummary(si)) return true;
      const s = sectorSummary(si, day, diff), f = FACTION[s.dominant];
      this.cache.set(si, f ? `rgba(${(f.color >> 16) & 255},${(f.color >> 8) & 255},${f.color & 255},${tintAlpha((s.byFaction[s.dominant] ?? 0) / s.systems, s.dominant === 'independent').toFixed(3)})` : '');
    }
    return false;
  }
  draw(x: CanvasRenderingContext2D, v: MapView, sectors: number[], W: number, H: number, alpha: number): void {
    const w = CELL * v.k; x.globalAlpha = alpha;
    for (const si of sectors) { const c = this.cache.get(si); if (!c) continue; x.fillStyle = c; x.fillRect((sectorX0(si) - v.x) * v.k + W / 2 - 0.5, (sectorY0(si) - v.y) * v.k + H / 2 - 0.5, w + 1, w + 1); }
    x.globalAlpha = 1;
  }
}
const sectorTint = new SectorTint();

/**
 * The galaxy's own light for real-shaped galaxies: the density model painted into a fixed 128 x 128 image (bulge warm, arms blue-white,
 * only where sectors exist), drawn scaled and smoothed under the territory tint. Its cost is the image, whatever the galaxy's size, and
 * it fades out as the sectors' own star dots fade in.
 */
class GlowMap {
  private cv: HTMLCanvasElement | null = null; private img: ImageData | null = null; private row = 0; private n = 128; private ext = 0; private ref = 1; private lo = 0; private span = 1;
  clear(): void { this.cv = null; this.img = null; this.row = 0; }
  /** Paints the next few rows of the image (REDRAW_BUDGET.glowRows per redraw: a row is 128 density evaluations); returns whether rows remain. */
  step(): boolean {
    const n = this.n; if (this.row >= n) return false;
    if (!this.cv) {
      this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = n; this.img = new ImageData(n, n); this.ext = mapExtent();
      this.ref = densityAtPoint(0, 0); this.lo = Math.log(this.ref * 0.003); this.span = Math.log(this.ref) - this.lo;
    }
    const d = this.img!.data, stop = Math.min(n, this.row + REDRAW_BUDGET.glowRows);
    for (; this.row < stop; this.row++) for (let i = 0; i < n; i++) {
      const j = this.row, wx = ((i + 0.5) / n * 2 - 1) * this.ext, wy = ((j + 0.5) / n * 2 - 1) * this.ext; if (sectorAtPoint(wx, wy) < 0) continue;
      const t = Math.max(0, Math.min(1, (Math.log(densityAtPoint(wx, wy)) - this.lo) / this.span)), o = (j * n + i) * 4;
      const core = Math.max(0, Math.min(1, (t - 0.55) / 0.4));          // warm in the bulge and bar, cool in the arms
      d[o] = 150 + 105 * core; d[o + 1] = 175 + 45 * core; d[o + 2] = 255 - 85 * core; d[o + 3] = Math.round(255 * (0.05 + 0.5 * t * t));
    }
    this.cv.getContext('2d')!.putImageData(this.img!, 0, 0); return this.row < n;
  }
  draw(x: CanvasRenderingContext2D, v: MapView, W: number, H: number, alpha: number): void {
    if (alpha <= 0.004 || !this.cv) return;
    const e = this.ext, px = (-e - v.x) * v.k + W / 2, py = (-e - v.y) * v.k + H / 2;
    x.globalAlpha = alpha; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(this.cv, px, py, 2 * e * v.k, 2 * e * v.k); x.globalAlpha = 1;
  }
}
const glow = new GlowMap();
const regionOwner = new Map<number, string>(); let regionKey = '';
const regionAcc = new Map<number, { i: number; by: Record<string, number> }>();
/** A region's owner is the power with most systems over its sectors (up to 10). Sectors are summed as the redraw's summary allowance lets, the running total kept between frames; the owner is known when the last is in. */
function regionOwnerStep(ri: number, day: number, diff: Record<string, string>): string | undefined {
  const secs = sectorsOfRegion(ri); let a = regionAcc.get(ri); if (!a) regionAcc.set(ri, a = { i: 0, by: {} });
  for (; a.i < secs.length && takeSummary(secs[a.i]); a.i++) { const s = sectorSummary(secs[a.i], day, diff); for (const f in s.byFaction) a.by[f] = (a.by[f] ?? 0) + s.byFaction[f]; }
  if (a.i < secs.length) return undefined;
  let dominant = 'none', top = -1; for (const f of Object.keys(a.by).sort()) if (f !== 'none' && a.by[f] > top) { top = a.by[f]; dominant = f; }
  regionAcc.delete(ri); regionOwner.set(ri, dominant); return dominant;
}

// ---------------------------------------------------------------- building sectors off the input path

const pending: number[] = [];
/** Asks for a sector's systems; the map shows its layout dots until `buildNext` has generated it. */
export function wantSector(si: number): void { if (!sectorBuilt(si) && !pending.includes(si)) pending.push(si); }
export function clearWanted(): void { pending.length = 0; }
export const wantedSectors = (): readonly number[] => pending;
/** Generates wanted sectors for up to `budgetMs` (always at least one); returns whether more are waiting. Called from an animation frame. */
export function buildNext(budgetMs: number): boolean {
  const t = performance.now();
  while (pending.length) { const si = pending.shift()!; if (!sectorBuilt(si)) sectorSystems(si); if (performance.now() - t > budgetMs) break; }
  return pending.length > 0;
}

// ---------------------------------------------------------------- drawing

const dots = new Batch();
/** Star dots of the given sectors (a density sample of each sector's real stars, in star colours), as squares of `size` px. */
export function drawStarDots(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, sectors: readonly number[], alpha: number, size = starDotSize(v.k)): boolean {
  if (alpha <= 0.004 || sectors.length > MAX_DOT_SECTORS) return false;
  const n = dotsFor(CELL * v.k), h = size / 2; let more = false;
  if (n > 0) for (const si of sectors) {
    if (!takeLayout(si)) { more = true; continue; }     // a sector whose layout is not generated yet shows its glow only, until a later frame
    const l = layoutOf(si);
    for (let i = 0; i < n; i++) {
      const px = (l.x[i] - v.x) * v.k + W / 2, py = (l.y[i] - v.y) * v.k + H / 2;
      if (px < -2 || py < -2 || px > W + 2 || py > H + 2) continue;
      dots.path(starCol(l.star[i].color)).rect(px - h, py - h, size, size);
    }
  }
  dots.fill(x, alpha * 0.85);
  return more;
}

export interface OverviewOpts { alpha: number; me: number; day: number; diff: Record<string, string>; labels: LabelGrid; deadline: number }
const secs: number[] = [], near: number[] = [];
/**
 * The overview layer (galaxy and region bands, and the overview half of the cross-fade): territory tint, sector hairlines, star
 * dots, then region and sector names where they fit. Returns whether cached data is still being filled in (redraw next frame).
 */
export function drawOverview(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, o: OverviewOpts): boolean {
  // the galaxy's glow image is painted a few rows a redraw, so by the time the overview shows (the map opens on systems) it is mostly done
  const glowMore = isRealShape(galaxySize()) && glow.step();
  if (o.alpha <= 0.004) return glowMore;
  const k = v.k, w = CELL * k, tx = (wx: number) => (wx - v.x) * k + W / 2, ty = (wy: number) => (wy - v.y) * k + H / 2;
  const real = isRealShape(galaxySize()), far = real && w < OVERVIEW_CELL_PX;    // far: no per-sector work at all, the glow and tint carry the picture
  if (real) glow.draw(x, v, W, H, o.alpha * (1 - smooth(OVERVIEW_CELL_PX, 2 * OVERVIEW_CELL_PX, w)));
  let more = glowMore;
  if (real && far) { more = farTint.update(o.deadline); farTint.draw(x, v, W, H, o.alpha); }
  else if (real) { visibleSectors(v, W, H, 2, near); more = sectorTint.update(near, o.day, o.diff, o.deadline); sectorTint.draw(x, v, near, W, H, o.alpha); }
  else { visibleSectors(v, W, H, w, near); more = tint.update(near, o.day, o.diff, o.deadline, false); tint.draw(x, v, W, H, o.alpha); }   // one cell of margin so the smoothed tint has its neighbours
  // the sectors on screen, looked up only when something below uses them (a whole-galaxy view needs them for region names alone); the tint pass already has them
  let onScreen: number[] | null = real && !far ? near : null; const sectorsOnScreen = (): number[] => onScreen ??= visibleSectors(v, W, H, 2, secs);
  // sector borders: faint hairlines in one stroke (a shared edge is not drawn twice), the player's sector a little brighter
  const mySector = sectorOf(o.me);
  if (!far) {
    x.beginPath(); for (const si of sectorsOnScreen()) x.rect(tx(sectorX0(si)), ty(sectorY0(si)), w, w);
    x.globalAlpha = o.alpha * lerp(0.06, 0.14, smooth(0.02, 0.2, k)); x.strokeStyle = 'rgb(130,160,215)'; x.lineWidth = 0.5; x.stroke();
  }
  x.globalAlpha = o.alpha * 0.45; x.strokeStyle = '#fff'; x.lineWidth = 1; x.strokeRect(tx(sectorX0(mySector)), ty(sectorY0(mySector)), Math.max(w, 3), Math.max(w, 3)); x.globalAlpha = 1;
  if (!(real && far) && drawStarDots(x, W, H, v, sectorsOnScreen(), o.alpha)) more = true;
  // names: regions first (they win at galaxy zoom), then sectors where there is room
  const key = dataKey(o.day, o.diff); if (key !== regionKey) { regionOwner.clear(); regionAcc.clear(); regionKey = key; }
  const ra = regionLabelAlpha(k) * o.alpha * (real ? regionFitAlpha(k) : 1), rf = regionOwnerAlpha(k) * o.alpha * (real ? regionFitAlpha(k) : 1); labelled.clear();
  x.textAlign = 'center';
  if (real) {   // the arms and the core: the level above regions, named while the regions are still too small to read
    const aa = armLabelAlpha(k) * o.alpha;
    if (aa > 0.02) for (let ai = 0; ai < armCount(); ai++) {
      if (!armSectorCount(ai)) continue;
      const px = tx(armCentreX(ai)), py = ty(armCentreY(ai)), name = armName(ai), sub = `${(armSectorCount(ai) * SECTOR_SYSTEMS).toLocaleString('en-US')} systems`;
      if (!o.labels.place(px, py + 16, Math.max(textWidth(name, 14), textWidth(sub, 10)), 32)) continue;
      x.font = '14px system-ui'; x.globalAlpha = aa; x.fillStyle = '#e6eeff'; haloText(x, name, px, py);
      x.font = '10px system-ui'; x.globalAlpha = aa * 0.8; x.fillStyle = '#aabedc'; haloText(x, sub, px, py + 13);
    }
  }
  if (ra > 0.02) for (const si of sectorsOnScreen()) {
    const ri = regionOfSector(si); if (labelled.has(ri)) continue; labelled.add(ri);
    const px = tx(regionCentreX(ri)), py = ty(regionCentreY(ri)), name = regionName(ri), big = rf > 0.05;
    // the owner line: a summary of the region's own sectors only (at most 10, membership cached with the grid), within the frame budget
    let f = big ? regionOwner.get(ri) : undefined;
    if (big && f === undefined && performance.now() < o.deadline) f = regionOwnerStep(ri, o.day, o.diff);
    if (big && f === undefined) more = true;               // over this frame's budget: the owner line follows on the next frame
    const owner = f === undefined ? '' : FACTION[f]?.short ?? 'Unclaimed';
    if (!o.labels.place(px, py + (big ? 16 : 4), Math.max(textWidth(name, 13), big ? textWidth(owner || 'Unclaimed', 11) : 0), big ? 30 : 15)) continue;
    x.font = '13px system-ui'; x.globalAlpha = ra; x.fillStyle = '#dfe8fa'; haloText(x, name, px, py);
    if (owner) { x.font = '11px system-ui'; x.globalAlpha = rf; x.fillStyle = facCol(f!); haloText(x, owner, px, py + 14); }
  }
  const sa = sectorLabelAlpha(w) * o.alpha, st = sectorStatsAlpha(w) * o.alpha;
  if (sa > 0.02) for (const si of sectorsOnScreen()) {
    const px = tx(sectorX0(si) + CELL / 2), py = ty(sectorY0(si)) + 18, name = sectorName(si);   // a title along the top of the cell
    if (!o.labels.place(px, py + (st > 0.02 ? 14 : 2), Math.max(textWidth(name, 12), st > 0.02 ? 150 : 0), st > 0.02 ? 30 : 15)) continue;
    x.font = '12px system-ui'; x.globalAlpha = sa; x.fillStyle = '#d2e1fa'; haloText(x, name, px, py - 2);
    if (st > 0.02) {
      if (!takeSummary(si)) { more = true; continue; }
      const sum = sectorSummary(si, o.day, o.diff);
      x.font = '10px system-ui'; x.globalAlpha = st; x.fillStyle = '#aabedc';
      haloText(x, `${FACTION[sum.dominant]?.short ?? 'Unclaimed'} · tech ${sum.tech.toFixed(1)} · ${sum.contested} fronts`, px, py + 11);
    }
  }
  x.globalAlpha = 1;
  return more;
}

/** The sector under a screen point, or -1. A grid lookup, not a scan of every sector. */
export function sectorAtScreen(v: MapView, W: number, H: number, mx: number, my: number): number {
  return sectorAtPoint((mx - W / 2) / v.k + v.x, (my - H / 2) / v.k + v.y);
}
/** Zooms the view one band in, onto a sector. */
export function zoomIntoSector(v: MapView, si: number): void {
  const b = sectorBounds(si); v.x = (b.x0 + b.x1) / 2; v.y = (b.y0 + b.y1) / 2;
  const band = lodOf(v.k); v.k = band === 'arm' ? LOD_ARM_K * 4 : band === 'galaxy' ? LOD_REGION_K * 2.2 : LOD_SECTOR_K * 1.5;
}
