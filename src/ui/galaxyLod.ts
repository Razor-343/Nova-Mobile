// Galaxy-map levels of detail (Addendum B4, ISL-83). The 180 galaxy keeps the single system view it always had. Scaled galaxies
// read as a star map at every zoom: GALAXY and REGION draw soft territory tint, a density sample of each sector's real stars and
// hairline sector borders; SECTOR draws systems and lanes. Nothing switches at a band edge: system marks grow continuously from a
// dot to the full icon, lanes from a faint hairline, labels appear only where they fit, and the overview cross-fades into the
// systems between FADE_K0 and FADE_K1. The fourth level, the system itself, is the existing system screen.
// Cost follows the screen, not the galaxy: only the sectors in the viewport's grid cells are visited, overview data (territory,
// region owners) is filled in incrementally and cached, and sectors are generated one per animation frame (`buildNext`) instead of
// inside a zoom or pan event.
//
// Stars (ISL-141, Addendum E1.3): one continuous scheme from real stars to the galactic view, with no band switch.
//  - Close: every star a point in its spectral colour, sized by luminosity (lanes, rings and labels come from panels.ts).
//  - Middle: the points fade into a star field: the sectors' real stars binned per BIN-px cell, brightness from the count in each
//    bin and colour from their mean light. Each point's opacity follows the star count around it on screen, and the field's exposure
//    follows the screen's own mean density, so the view never saturates. Bright giants stay points.
//  - Far: the galaxy image (bulge, bar, arms, dust lanes) from the same density model that places the stars, taking over as the
//    field's sectors become too many to bin.
import { darkGrid, darkSystem, darkSystemsInRect, isDarkId } from '../sim/game/darkSystems';
import { FACTION } from '../content/tables';
import { hex } from '../core/util';
import { galaxy, type Sys } from '../sim/game/galaxy';
import { isReal } from '../sim/game/layout';
import { starLight } from '../sim/game/starView';
import {
  CELL, SECTOR_SYSTEMS, armCentreX, armCentreY, armCount, armName, armSectorCount, coarseOwner, densityAtPoint, galaxySize, isRealShape, isScaled, lightAtPoint, mapExtent, layoutOf, onGalaxyReset, regionCentreX, regionCentreY, regionCount, regionName, regionOfSector, sectorsOfRegion,
  layoutCached, neighbourSectors, sectorAtPoint, sectorBounds, sectorBuilt, sectorCount, sectorGrid, summaryCached, sectorName, sectorOf, sectorSummary, sectorSystems, sectorX0, sectorY0, sectorsInRect,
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
/** The most sectors whose stars one frame bins into the star field (a phone-sized screen at OVERVIEW_CELL_PX shows about 1,170). */
export const FIELD_MAX_SECTORS = 1400;

// ---------------------------------------------------------------- per-redraw work budget

/**
 * What one map redraw may compute from scratch, whatever the galaxy's size (ISL-124). Everything else a redraw touches is cached or
 * a lookup over the sectors on screen (at most MAX_VISIBLE_CELLS grid cells, and star dots thinned to the screen's area). Work
 * over budget is left for the next animation frame (the redraw reports `more`), so a run of wheel events costs the same per event
 * at 1,000,000 systems as at 10,000, and the picture fills in as frames come.
 */
export const REDRAW_BUDGET = { layouts: 6, summaries: 3, farRows: 4, glowRows: 4, darkCells: 6 };
const used = { layouts: 0, summaries: 0 };
/** Called at the top of every redraw. */
export function beginRedraw(): void { used.layouts = used.summaries = 0; }
/** Takes one of the redraw's fresh-layout allowances; false when a sector's layout is neither cached nor affordable. */
export const takeLayout = (si: number): boolean => layoutCached(si) || used.layouts++ < REDRAW_BUDGET.layouts;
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
/** Mean distance between neighbouring stars on screen, in CSS px (a sector holds SECTOR_SYSTEMS stars in CELL x CELL units). */
export const starSpacingPx = (k: number): number => CELL / Math.sqrt(SECTOR_SYSTEMS) * k;
/** Opacity of individual star points: none while the stars are under 6 px apart (the field shows them), all of them from 22 px. */
export const pointAlpha = (k: number): number => smooth(6, 22, starSpacingPx(k));
/** Opacity of the star field by zoom: full while stars crowd, gone once they are 40 px apart (each is a point by then). */
export const fieldZoomAlpha = (k: number): number => 1 - smooth(18, 40, starSpacingPx(k));
/** Opacity of the star field by how many sectors it would bin: it hands over to the galaxy image before the work grows past FIELD_MAX_SECTORS. */
export const fieldLoadAlpha = (sectors: number): number => 1 - smooth(FIELD_MAX_SECTORS * 0.6, FIELD_MAX_SECTORS, sectors);
/** A star counts as a bright giant (drawn as a point in the middle band, Addendum E1.3) from this luminosity (Sun = 1). */
export const GIANT_LUM = 1000;
/** Point size factor by luminosity: a red dwarf about 0.6 of the base mark, the Sun 0.8, a bright giant 1.6 (log scale, like magnitudes). */
export const lumScale = (lum: number): number => Math.max(0.6, Math.min(1.6, 0.8 + 0.13 * Math.log10(Math.max(lum, 1e-6))));
/** A point's opacity factor from the stars within a 6 px box around it on screen: 1 when alone, about 1/n among n. */
export const crowdAlpha = (n: number): number => 1 / (1 + 0.7 * Math.max(0, n - 1));
/** Star field exposure: a bin holding `n` stars where the screen's non-empty bins hold `mean` on average. 0.46 at the mean, 0.85 at three times it, never 1. */
export const fieldBrightness = (n: number, mean: number): number => 1 - Math.exp(-n / (1.6 * Math.max(1e-9, mean)));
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
 * The galaxy image for real-shaped galaxies (ISL-141, the far end of the star scheme): the density model that places every star,
 * painted into a fixed 256 x 256 image by population: the old bulge and bar warm, the young arms blue-white, dust lanes along the arms'
 * inner edges darkening and reddening what is behind them. Only where sectors exist. Its cost is the image, whatever the galaxy's
 * size: REDRAW_BUDGET.glowRows rows per redraw. It is drawn under the star field, and gives way as the field covers the screen.
 */
class GlowMap {
  private cv: HTMLCanvasElement | null = null; private img: ImageData | null = null; private row = 0; private n = 256; private ext = 0; private lo = 0; private span = 1;
  clear(): void { this.cv = null; this.img = null; this.row = 0; }
  /** Paints the next few rows of the image; returns whether rows remain. */
  step(): boolean {
    const n = this.n; if (this.row >= n) return false;
    if (!this.cv) {
      this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = n; this.img = new ImageData(n, n); this.ext = mapExtent();
      const ref = densityAtPoint(0, 0); this.lo = Math.log(ref * 0.002); this.span = Math.log(ref) - this.lo;
    }
    const d = this.img!.data, stop = Math.min(n, this.row + REDRAW_BUDGET.glowRows);
    for (; this.row < stop; this.row++) for (let i = 0; i < n; i++) {
      const j = this.row, wx = ((i + 0.5) / n * 2 - 1) * this.ext, wy = ((j + 0.5) / n * 2 - 1) * this.ext; if (sectorAtPoint(wx, wy) < 0) continue;
      const L = lightAtPoint(wx, wy)!, o = (j * n + i) * 4;
      const t = Math.max(0, Math.min(1, (Math.log(L.density) - this.lo) / this.span)), dust = Math.min(0.75, L.dust * 0.8);
      // old light (bulge, bar) warm; young arm light blue-white; the disc between them a neutral cream
      const warm = L.old, blue = (1 - warm) * L.young;
      const r = 205 + 50 * warm - 40 * blue, g = 200 + 20 * warm - 5 * blue, b = 185 - 60 * warm + 70 * blue;
      d[o] = r * (1 - dust * 0.4); d[o + 1] = g * (1 - dust * 0.7); d[o + 2] = b * (1 - dust * 0.85);
      d[o + 3] = Math.round(255 * Math.min(0.92, (0.05 + 0.65 * t ** 1.2 + 0.45 * L.young * Math.sqrt(t)) * (1 - dust)));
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

// ---------------------------------------------------------------- stars: points, field and image (ISL-141)

/**
 * One sector's stars as the map draws them, built from its layout (no sector is generated): position, light colour, luminosity, and
 * how many of the galaxy's stars the system stands for in the field. Every sector holds SECTOR_SYSTEMS systems wherever it is, so
 * raw counts would be flat; in a real-shaped galaxy each system stands for the stars of its neighbourhood in proportion to the
 * density model that placed it (bulge, bar and arms bright, the gaps between arms faint). 1 in the other galaxies.
 */
interface SectorStars { x: Float32Array; y: Float32Array; col: Uint32Array; lum: Float32Array; stand: Float32Array; base: number }
const starCache = new Map<number, SectorStars>(); let starKey = '';
/** Sectors' stars kept between redraws (about 1.4 kB each). More than a phone screen of sectors at the field's widest. */
const STAR_CACHE = 3000;
function packStars(n: number, base: number, at: (i: number) => { x: number; y: number; seed: number; star: Sys['star'] }): SectorStars {
  const s: SectorStars = { x: new Float32Array(n), y: new Float32Array(n), col: new Uint32Array(n), lum: new Float32Array(n), stand: new Float32Array(n), base };
  const real = isRealShape(galaxySize()), ref = real ? densityAtPoint(0, 0) : 1;
  for (let i = 0; i < n; i++) {
    const p = at(i), l = starLight(p.seed, p.star, p.x, p.y); s.x[i] = p.x; s.y[i] = p.y; s.col[i] = l.color; s.lum[i] = l.lum;
    s.stand[i] = real ? densityAtPoint(p.x, p.y) / ref : 1;
  }
  return s;
}
/** A sector's stars (sector -1: the whole 180 galaxy), or null when its layout is neither cached nor affordable this redraw. */
function sectorStars(si: number): SectorStars | null {
  const key = `${galaxySize()}|${isReal()}`; if (key !== starKey) { starCache.clear(); starKey = key; }
  const hit = starCache.get(si); if (hit) return hit;
  let s: SectorStars;
  if (si < 0) { const g = galaxy(); s = packStars(g.length, 0, i => g[i]); }
  else { if (!takeLayout(si)) return null; const l = layoutOf(si); s = packStars(l.x.length, si * SECTOR_SYSTEMS, i => ({ x: l.x[i], y: l.y[i], seed: l.seed[i], star: l.star[i] })); }
  if (starCache.size >= STAR_CACHE) starCache.delete(starCache.keys().next().value!);
  starCache.set(si, s); return s;
}

/**
 * Star field bin side in CSS px at zoom `k`: about 2.5 star spacings, so a bin holds about six stars and the field reads as a density,
 * not as single-star noise (every sector holds the same number of stars; the structure is in how they clump). Never under 2 px
 * (per-pixel at the finest), never over 8.
 */
export const fieldBin = (k: number): number => Math.max(2, Math.min(8, Math.round(2.5 * starSpacingPx(k))));
/** A star's weight in its bin's colour: its light, compressed (a bin's colour is what the eye sees, which the few bright stars set). */
const colourWeight = (lum: number): number => Math.sqrt(Math.max(1e-4, Math.min(lum, 1e4)));
/**
 * The star field: the screen in bins (fieldBin px), each holding the count of stars that fall in it and their light-weighted colours.
 * Drawn as a small image scaled up with smoothing: brightness by the count (exposed against the screen's own mean, so dense regions
 * never saturate), colour the light-weighted mean of the stars' colours. Its counts also set each point's crowding.
 */
class StarField {
  private cv: HTMLCanvasElement | null = null; private img: ImageData | null = null;
  bin = 2; bw = 0; bh = 0; private n = new Float32Array(0); private s = new Float32Array(0); private w = new Float32Array(0); private r = new Float32Array(0); private g = new Float32Array(0); private b = new Float32Array(0);
  begin(W: number, H: number, bin: number): void {
    this.bin = bin; this.bw = Math.max(1, Math.ceil(W / bin)); this.bh = Math.max(1, Math.ceil(H / bin)); const m = this.bw * this.bh;
    if (this.n.length < m) { this.n = new Float32Array(m); this.s = new Float32Array(m); this.w = new Float32Array(m); this.r = new Float32Array(m); this.g = new Float32Array(m); this.b = new Float32Array(m); }
    else { this.n.fill(0, 0, m); this.s.fill(0, 0, m); this.w.fill(0, 0, m); this.r.fill(0, 0, m); this.g.fill(0, 0, m); this.b.fill(0, 0, m); }
  }
  add(px: number, py: number, col: number, lum: number, stand: number): void {
    const i = Math.floor(py / this.bin) * this.bw + Math.floor(px / this.bin), q = colourWeight(lum);
    this.n[i]++; this.s[i] += stand; this.w[i] += q; this.r[i] += ((col >> 16) & 255) * q; this.g[i] += ((col >> 8) & 255) * q; this.b[i] += (col & 255) * q;
  }
  /** Stars in a 6 px box around a screen point (the 3 x 3 bins around it, scaled to that box). */
  around(px: number, py: number): number {
    const cx = Math.floor(px / this.bin), cy = Math.floor(py / this.bin); let t = 0, c = 0;
    for (let y = Math.max(0, cy - 1); y <= Math.min(this.bh - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(this.bw - 1, cx + 1); x++) { t += this.n[y * this.bw + x]; c++; }
    return c ? t / (c * this.bin * this.bin) * 36 : 0;
  }
  /** The exposure reference: mean stars stood for in the non-empty bins, but never under 0.6 of an average star (a sparse screen of
   *  lone stars is not exposed up to a bright field). */
  mean(): number {
    const m = this.bw * this.bh; let s = 0, n = 0, c = 0; for (let i = 0; i < m; i++) if (this.n[i] > 0) { s += this.s[i]; n += this.n[i]; c++; }
    return c ? Math.max(s / c, 0.6 * s / n) : 1;
  }
  draw(x: CanvasRenderingContext2D, W: number, H: number, alpha: number): void {
    if (alpha <= 0.004) return;
    const bw = this.bw, bh = this.bh, m = bw * bh;
    if (!this.cv) this.cv = document.createElement('canvas');
    if (this.cv.width !== bw || this.cv.height !== bh || !this.img) { this.cv.width = bw; this.cv.height = bh; this.img = new ImageData(bw, bh); }
    const d = this.img.data, mean = this.mean();
    for (let i = 0; i < m; i++) {
      const n = this.n[i], o = i * 4; if (!n) { d[o + 3] = 0; continue; }
      // dim bins keep their colour, bright ones whiten a little, and none reaches white: the brightest bin is about 80% of its colour at 90% opacity
      const t = fieldBrightness(this.s[i], mean), lift = 0.5 + 0.3 * t, w = this.w[i];
      d[o] = this.r[i] / w * lift + 15 * t; d[o + 1] = this.g[i] / w * lift + 15 * t; d[o + 2] = this.b[i] / w * lift + 15 * t; d[o + 3] = 230 * t;
    }
    this.cv.getContext('2d')!.putImageData(this.img, 0, 0);
    x.globalAlpha = alpha; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(this.cv, 0, 0, bw * this.bin, bh * this.bin); x.globalAlpha = 1;
  }
}
const field = new StarField();
/** Point opacity levels: points are batched per level and colour, so a frame is a few dozen fills, not one per star. */
const LEVELS = 6;
const points = Array.from({ length: LEVELS }, () => new Batch());

export interface StarOpts {
  /** Opacity factor of a lane system's point (visited and fuel range, at close zoom); 1 when absent. */
  dim?: (id: number) => number;
}
export interface StarFrame {
  /** Cached data or layouts still to come: redraw next frame. */
  more: boolean;
  /** Share of the on-screen sectors whose stars are in this frame (0..1); the galaxy image fills the rest. */
  coverage: number;
  /** Opacity the star field was drawn at (before coverage). */
  field: number;
  /** Points drawn (for the tests and the e2e). */
  points: number;
}
const starSecs: number[] = [];
/** A star's point colour as a CSS string, the colour rounded to 4 bits a channel so a screen of stars is a few dozen batches. */
const pointCol = (c: number): string => starCol(c & 0xf0f0f0 | 0x080808);
/**
 * The star layers of one redraw, under everything else: the galaxy image, the star field and the star points. `under` is called
 * between the field and the points (the overview's territory tint and sector borders go there).
 */
export function drawStars(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, o: StarOpts = {}, under?: () => void): StarFrame {
  const k = v.k, scaled = isScaled(galaxySize()), real = isRealShape(galaxySize());
  const out: StarFrame = { more: false, coverage: 1, field: 0, points: 0 };
  // the sectors on screen: binned only while there are few enough to bin every one (a sampled whole-galaxy view is the image's)
  let secs: number[];
  if (!scaled) { starSecs.length = 0; starSecs.push(-1); secs = starSecs; }
  else {
    const hw = (W / 2 + 4) / k, hh = (H / 2 + 4) / k, cells = Math.ceil(2 * hw / CELL + 1) * Math.ceil(2 * hh / CELL + 1);
    secs = cells > FIELD_MAX_SECTORS ? [] : visibleSectors(v, W, H, 4, starSecs);
  }
  const fz = scaled ? fieldZoomAlpha(k) * fieldLoadAlpha(secs.length || Infinity) : 0, pa = pointAlpha(k);
  const r0 = markRadius(k, false), cap = Math.max(0.7, 0.45 * starSpacingPx(k));
  field.begin(W, H, fieldBin(k));
  const have: SectorStars[] = [];
  for (const si of secs) { const s = sectorStars(si); if (s) have.push(s); else out.more = true; }
  for (const s of have) for (let i = 0; i < s.x.length; i++) {
    const px = (s.x[i] - v.x) * k + W / 2, py = (s.y[i] - v.y) * k + H / 2;
    if (px >= 0 && py >= 0 && px < W && py < H) field.add(px, py, s.col[i], s.lum[i], s.stand[i]);
  }
  out.coverage = secs.length ? have.length / secs.length : 0;
  out.field = fz;
  // the galaxy image under the field: full where the field is not (zoomed far out, or sectors still arriving)
  if (real) glow.draw(x, v, W, H, 1 - fz * out.coverage);
  under?.();
  field.draw(x, W, H, fz);
  // points: every star once they are far enough apart, faded by the crowd around it; bright giants at any zoom the field shows
  const ga = Math.max(pa, Math.min(1, fz * 2));
  if (pa > 0.004 || ga > 0.004) {
    for (const s of have) for (let i = 0; i < s.x.length; i++) {
      const giant = s.lum[i] >= GIANT_LUM; if (!giant && pa <= 0.004) continue;
      const px = (s.x[i] - v.x) * k + W / 2, py = (s.y[i] - v.y) * k + H / 2;
      if (px < -8 || py < -8 || px > W + 8 || py > H + 8) continue;
      const crowd = crowdAlpha(field.around(px, py));
      let a = pa * crowd * (o.dim ? o.dim(s.base + i) : 1);
      if (giant) a = Math.max(a, ga * Math.max(0.6, crowd));
      if (a <= 0.03) continue;
      const lvl = Math.min(LEVELS - 1, Math.floor(a * LEVELS)), rr = Math.min(cap, r0 * lumScale(s.lum[i]));
      points[lvl].dot(pointCol(s.col[i]), px, py, giant ? Math.max(rr, 1.3) : Math.max(0.5, rr)); out.points++;
    }
    points.forEach((b, i) => b.fill(x, (i + 1) / LEVELS));
  }
  return out;
}

export interface OverviewOpts {
  alpha: number; me: number; day: number; diff: Record<string, string>; labels: LabelGrid; deadline: number; stars?: StarOpts;
  /** Faction territory tint under the stars (the map's Territory overlay); on when absent. Off, the stars and the galaxy image carry the picture. */
  terr?: boolean;
}
const secs: number[] = [], near: number[] = [];
/** The star layers of the last redraw (read by panels.ts and the tests). */
export let lastStars: StarFrame = { more: false, coverage: 0, field: 0, points: 0 };
/**
 * The map's background, at every zoom: the star layers (drawStars), and for scaled galaxies the overview between them (galaxy and
 * region bands, and the overview half of the cross-fade): territory tint and sector hairlines under the stars, region and sector
 * names over them where they fit. Returns whether cached data is still being filled in (redraw next frame).
 */
export function drawOverview(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, o: OverviewOpts): boolean {
  // the galaxy image is painted a few rows a redraw, so by the time the field hands over to it (the map opens on systems) it is mostly done
  const glowMore = isRealShape(galaxySize()) && glow.step();
  if (!isScaled(galaxySize()) || o.alpha <= 0.004) { lastStars = drawStars(x, W, H, v, o.stars); return glowMore || lastStars.more; }
  const k = v.k, w = CELL * k, tx = (wx: number) => (wx - v.x) * k + W / 2, ty = (wy: number) => (wy - v.y) * k + H / 2;
  const real = isRealShape(galaxySize()), far = real && w < OVERVIEW_CELL_PX;    // far: no per-sector work at all, the image and tint carry the picture
  let more = glowMore;
  // the sectors on screen, looked up only when something below uses them (a whole-galaxy view needs them for region names alone); the tint pass already has them
  let onScreen: number[] | null = null; const sectorsOnScreen = (): number[] => onScreen ??= visibleSectors(v, W, H, 2, secs);
  const mySector = sectorOf(o.me);
  lastStars = drawStars(x, W, H, v, o.stars, () => {
    if (o.terr === false) { /* no tint: a sector's dominant colour over its stars reads as a patchwork of squares (ISL-141) */ }
    else if (real && far) { more = farTint.update(o.deadline) || more; farTint.draw(x, v, W, H, o.alpha); }
    else if (real) { visibleSectors(v, W, H, 2, near); onScreen = near; more = sectorTint.update(near, o.day, o.diff, o.deadline) || more; sectorTint.draw(x, v, near, W, H, o.alpha); }
    else { visibleSectors(v, W, H, w, near); more = tint.update(near, o.day, o.diff, o.deadline, false) || more; tint.draw(x, v, W, H, o.alpha); }   // one cell of margin so the smoothed tint has its neighbours
    // sector borders: faint hairlines in one stroke (a shared edge is not drawn twice), the player's sector a little brighter
    if (!far) {
      x.beginPath(); for (const si of sectorsOnScreen()) x.rect(tx(sectorX0(si)), ty(sectorY0(si)), w, w);
      x.globalAlpha = o.alpha * lerp(0.06, 0.14, smooth(0.02, 0.2, k)); x.strokeStyle = 'rgb(130,160,215)'; x.lineWidth = 0.5; x.stroke();
    }
    x.globalAlpha = o.alpha * 0.45; x.strokeStyle = '#fff'; x.lineWidth = 1; x.strokeRect(tx(sectorX0(mySector)), ty(sectorY0(mySector)), Math.max(w, 3), Math.max(w, 3)); x.globalAlpha = 1;
  });
  if (lastStars.more) more = true;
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

// ---------------------------------------------------------------- dark stars in view (ISL-141)

/** From this zoom (stars about 14 px apart) the map shows every dark star on screen, not only those within interstellar range. A formed
 *  galaxy's grid (ISL-145) is about 20 times denser, so its stars reach that spacing about 4.5 times further in. */
export const DARK_K = 0.09, DARK_K_FORMED = 0.4;
const darkOut = { ids: [] as number[], more: false };
/** A dark cell may be generated this redraw when the layouts of the lane sectors around it are cached or within the layout budget. */
function darkCellReady(cx: number, cy: number): boolean {
  if (!isScaled(galaxySize())) return true;
  const { cell: c, minSeparation: m } = darkGrid();
  for (const [px, py] of [[cx * c - m, cy * c - m], [(cx + 1) * c + m, cy * c - m], [cx * c - m, (cy + 1) * c + m], [(cx + 1) * c + m, (cy + 1) * c + m]]) {
    const si = sectorAtPoint(px, py); if (si < 0) continue;
    if (!takeLayout(si)) return false;
    for (const n of neighbourSectors(si)) if (!takeLayout(n)) return false;
  }
  return true;
}
/** Dark systems to draw this redraw: none below DARK_K (the in-range ones are drawn by the caller at every zoom); from it, every one in
 *  the cells on screen, cells not generated yet a few per redraw (REDRAW_BUDGET.darkCells). Shared result: do not keep. */
export function darkInView(v: MapView, W: number, H: number): { ids: readonly number[]; more: boolean } {
  if (v.k < (darkGrid().formed ? DARK_K_FORMED : DARK_K)) { darkOut.ids.length = 0; darkOut.more = false; return darkOut; }
  const hw = (W / 2 + 12) / v.k, hh = (H / 2 + 12) / v.k;
  return darkSystemsInRect(v.x - hw, v.y - hh, v.x + hw, v.y + hh, REDRAW_BUDGET.darkCells, darkOut, darkCellReady);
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
