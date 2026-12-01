// Galaxy-map levels of detail (Addendum B4, ISL-83). The 180 galaxy keeps the single system view it always had. Scaled galaxies
// read as a star map at every zoom: GALAXY and REGION draw soft territory tint, a density sample of each sector's real stars and
// hairline sector borders; SECTOR draws systems and lanes. Nothing switches at a band edge: system marks grow continuously from a
// dot to the full icon, lanes from a faint hairline, labels appear only where they fit, and the overview cross-fades into the
// systems between FADE_K0 and FADE_K1. The fourth level, the system itself, is the existing system screen.
// Cost follows the screen, not the galaxy: only the sectors in the viewport's grid cells are visited, star dots thin out as a
// sector shrinks, overview data (territory, region owners) is filled in incrementally and cached, and sectors are generated one
// per animation frame (`buildNext`) instead of inside a zoom or pan event.
import { FACTION } from '../content/tables';
import { hex } from '../core/util';
import { galaxy } from '../sim/game/galaxy';
import {
  CELL, SECTOR_SYSTEMS, galaxySize, isScaled, layoutOf, onGalaxyReset, regionCount, regionName, regionOfSector, regionSummary, sectorAtPoint, sectorBounds,
  sectorBuilt, sectorCount, sectorGrid, sectorName, sectorOf, sectorSummary, sectorSystems, sectorsInRect,
} from '../sim/game/galaxyScale';

export type Lod = 'galaxy' | 'region' | 'sector';
export interface MapView { x: number; y: number; k: number }
export const LOD_REGION_K = 0.045, LOD_SECTOR_K = 0.2;

/** Zoom limits: 180 keeps its original 0.25-3; scaled galaxies zoom out far enough to see the whole thing. */
export const zoomRange = (): [number, number] => isScaled(galaxySize()) ? [0.012, 3] : [0.25, 3];
/** The band a tap acts in: below SECTOR a tap zooms into the sector under it, from SECTOR on it selects a system. */
export const lodOf = (k: number): Lod => !isScaled(galaxySize()) || k >= LOD_SECTOR_K ? 'sector' : k >= LOD_REGION_K ? 'region' : 'galaxy';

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
export function posX(id: number): number { return isScaled(galaxySize()) ? layoutOf(sectorOf(id)).x[id % SECTOR_SYSTEMS] : galaxy()[id].x; }
export function posY(id: number): number { return isScaled(galaxySize()) ? layoutOf(sectorOf(id)).y[id % SECTOR_SYSTEMS] : galaxy()[id].y; }

/** Sectors overlapping the viewport grown by `marginPx`, into `out`. Visits only the grid cells on screen. */
export function visibleSectors(v: MapView, W: number, H: number, marginPx: number, out: number[]): number[] {
  const hw = (W / 2 + marginPx) / v.k, hh = (H / 2 + marginPx) / v.k;
  return sectorsInRect(v.x - hw, v.y - hh, v.x + hw, v.y + hh, out);
}

// Per-galaxy caches: sector origins (sectorBounds allocates), region centres, and the overview's day-dependent data.
let ox = new Float64Array(0), oy = new Float64Array(0), rcx = new Float64Array(0), rcy = new Float64Array(0), rstamp = new Int32Array(0), stamp = 0;
function sectorOrigins(): void {
  if (ox.length === sectorCount()) return;
  const n = sectorCount(), rn = regionCount(); ox = new Float64Array(n); oy = new Float64Array(n);
  rcx = new Float64Array(rn); rcy = new Float64Array(rn); rstamp = new Int32Array(rn); const rc = new Int32Array(rn);
  for (let si = 0; si < n; si++) {
    const b = sectorBounds(si), r = regionOfSector(si); ox[si] = b.x0; oy[si] = b.y0;
    rcx[r] += b.x0 + CELL / 2; rcy[r] += b.y0 + CELL / 2; rc[r]++;
  }
  for (let r = 0; r < rn; r++) if (rc[r]) { rcx[r] /= rc[r]; rcy[r] /= rc[r]; }
}
onGalaxyReset(() => { ox = new Float64Array(0); tint.clear(); regionOwner.clear(); pending.length = 0; });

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
  update(sectors: number[], day: number, diff: Record<string, string>, deadline: number): boolean {
    const { gw, gh } = sectorGrid(); const key = dataKey(day, diff);
    if (key !== this.key || !this.cv) {
      if (!this.cv) this.cv = document.createElement('canvas');
      if (this.cv.width !== gw + 2 || this.cv.height !== gh + 2) { this.cv.width = gw + 2; this.cv.height = gh + 2; this.img = null; }
      if (!this.img) this.img = new ImageData(gw + 2, gh + 2); else this.img.data.fill(0);
      if (this.filled.length !== sectorCount()) this.filled = new Uint8Array(sectorCount()); else this.filled.fill(0);
      this.key = key; this.dirty = true;
    }
    let more = false; const d = this.img!.data;
    for (const si of sectors) {
      if (this.filled[si]) continue;
      if (performance.now() > deadline) { more = true; break; }
      const s = sectorSummary(si, day, diff), f = FACTION[s.dominant];
      const gx = Math.round(ox[si] / CELL + gw / 2) + 1, gy = Math.round(oy[si] / CELL + gh / 2) + 1, i = (gy * (gw + 2) + gx) * 4;
      if (f) { d[i] = (f.color >> 16) & 255; d[i + 1] = (f.color >> 8) & 255; d[i + 2] = f.color & 255; d[i + 3] = Math.round(255 * tintAlpha((s.byFaction[s.dominant] ?? 0) / s.systems, s.dominant === 'independent')); }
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
const regionOwner = new Map<number, string>(); let regionKey = '';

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
export function drawStarDots(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, sectors: readonly number[], alpha: number, size = starDotSize(v.k)): void {
  if (alpha <= 0.004) return;
  const n = starDotCount(CELL * v.k), h = size / 2;
  for (const si of sectors) {
    const l = layoutOf(si);
    for (let i = 0; i < n; i++) {
      const px = (l.x[i] - v.x) * v.k + W / 2, py = (l.y[i] - v.y) * v.k + H / 2;
      if (px < -2 || py < -2 || px > W + 2 || py > H + 2) continue;
      dots.path(starCol(l.star[i].color)).rect(px - h, py - h, size, size);
    }
  }
  dots.fill(x, alpha * 0.85);
}

export interface OverviewOpts { alpha: number; me: number; day: number; diff: Record<string, string>; labels: LabelGrid; deadline: number }
const secs: number[] = [], near: number[] = [];
/**
 * The overview layer (galaxy and region bands, and the overview half of the cross-fade): territory tint, sector hairlines, star
 * dots, then region and sector names where they fit. Returns whether cached data is still being filled in (redraw next frame).
 */
export function drawOverview(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, o: OverviewOpts): boolean {
  if (o.alpha <= 0.004) return false;
  sectorOrigins();
  const k = v.k, w = CELL * k, tx = (wx: number) => (wx - v.x) * k + W / 2, ty = (wy: number) => (wy - v.y) * k + H / 2;
  visibleSectors(v, W, H, w, near);                          // one cell of margin so the smoothed tint has its neighbours
  let more = tint.update(near, o.day, o.diff, o.deadline);
  tint.draw(x, v, W, H, o.alpha);
  visibleSectors(v, W, H, 2, secs);
  // sector borders: faint hairlines in one stroke (a shared edge is not drawn twice), the player's sector a little brighter
  const mySector = sectorOf(o.me);
  x.beginPath(); for (const si of secs) x.rect(tx(ox[si]), ty(oy[si]), w, w);
  x.globalAlpha = o.alpha * lerp(0.06, 0.14, smooth(0.02, 0.2, k)); x.strokeStyle = 'rgb(130,160,215)'; x.lineWidth = 0.5; x.stroke();
  x.globalAlpha = o.alpha * 0.45; x.strokeStyle = '#fff'; x.lineWidth = 1; x.strokeRect(tx(ox[mySector]), ty(oy[mySector]), w, w); x.globalAlpha = 1;
  drawStarDots(x, W, H, v, secs, o.alpha);
  // names: regions first (they win at galaxy zoom), then sectors where there is room
  const key = dataKey(o.day, o.diff); if (key !== regionKey) { regionOwner.clear(); regionKey = key; }
  const ra = regionLabelAlpha(k) * o.alpha, rf = regionOwnerAlpha(k) * o.alpha; stamp++;
  x.textAlign = 'center';
  if (ra > 0.02) for (const si of secs) {
    const ri = regionOfSector(si); if (rstamp[ri] === stamp) continue; rstamp[ri] = stamp;
    const px = tx(rcx[ri]), py = ty(rcy[ri]), name = regionName(ri), big = rf > 0.05;
    if (!o.labels.place(px, py + (big ? 16 : 4), textWidth(name, 13), big ? 30 : 15)) continue;
    x.font = '13px system-ui'; x.globalAlpha = ra; x.fillStyle = '#dfe8fa'; haloText(x, name, px, py);
    if (big) {
      let f = regionOwner.get(ri);
      if (f === undefined && performance.now() < o.deadline) regionOwner.set(ri, f = regionSummary(ri, o.day, o.diff).dominant);
      if (f === undefined) more = true;                     // over this frame's budget: the owner line follows on the next frame
      else { x.font = '11px system-ui'; x.globalAlpha = rf; x.fillStyle = facCol(f); haloText(x, FACTION[f]?.short ?? 'Unclaimed', px, py + 14); }
    }
  }
  const sa = sectorLabelAlpha(w) * o.alpha, st = sectorStatsAlpha(w) * o.alpha;
  if (sa > 0.02) for (const si of secs) {
    const px = tx(ox[si] + CELL / 2), py = ty(oy[si]) + 18, name = sectorName(si);   // a title along the top of the cell
    if (!o.labels.place(px, py + (st > 0.02 ? 14 : 2), Math.max(textWidth(name, 12), st > 0.02 ? 150 : 0), st > 0.02 ? 30 : 15)) continue;
    x.font = '12px system-ui'; x.globalAlpha = sa; x.fillStyle = '#d2e1fa'; haloText(x, name, px, py - 2);
    if (st > 0.02) {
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
  v.k = lodOf(v.k) === 'galaxy' ? LOD_REGION_K * 2.2 : LOD_SECTOR_K * 1.5;
}
