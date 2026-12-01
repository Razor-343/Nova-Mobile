// Galaxy scale (Addendum A1 + B4): galaxy sizes, the region / sector hierarchy, and sectors generated on demand from the seed.
//
// 180 systems is the original hand-tuned generator in galaxy.ts and is untouched, so existing seeds reproduce exactly. Every
// larger size (600, 2,000 and the ~10,000 "Galaxy") is built here from fixed-size sectors of SECTOR_SYSTEMS systems:
//   galaxy -> [arms, real-shaped galaxies only] -> regions (blocks of up to 10 sectors) -> sectors (100 systems) -> systems
// The 100,000 "Expanse" and 1,000,000 "Milky Way" (ISL-84) use the same generator with a real-shaped layout (galaxyShape.ts), unique
// names by construction (galaxyNames.ts), territory tiles that are generated per sector, and hierarchical routing. Nothing is
// proportional to the size of the galaxy: only to what has been visited or changed.
// System ids are `sector * 100 + local`, so an id alone says which sector to generate. A sector is a pure function of
// (GALAXY_SEED, size, sector index), laid out in "lattice" coordinates that are also the map coordinates. Lanes, owners and
// capitals only ever need the sector and its 8 neighbours, so far sectors cost nothing until the player looks at them.
// Nothing here is stored in a save: the galaxy diff (P.diff) stays the only record of what the player changed.
import { RNG, hashStr, makeName } from '../../core/util';
import { ARM_NAMES, LY_PER_UNIT, armIndexAt, densityAt, homePoint, shapeFor, type GalaxyShape } from './galaxyShape';
import { uniqueBaseName, uniqueSystemName } from './galaxyNames';
export { LY_PER_UNIT, unitsToLy } from './galaxyShape';
import { FACTION, GALAXY_SEED, registerMinors } from '../../content/tables';
import type { Sys } from './galaxy';
import { realSystem } from './systemGen';
import { STARS, weighted } from './galaxy';

export const LEGACY_SIZE = 180;
export const GALAXY_SIZES = [180, 600, 2000, 10000, 100000, 1000000] as const;
export type GalaxySize = typeof GALAXY_SIZES[number];
export const SIZE_LABEL: Record<GalaxySize, string> = { 180: 'Cluster', 600: 'Province', 2000: 'Sector arm', 10000: 'Galaxy', 100000: 'Expanse', 1000000: 'Milky Way' };
/** Sizes above this use the real-shaped layout (bulge, bar, spiral arms); the ones up to it keep the original disc so existing seeds reproduce exactly. */
export const REAL_SHAPE_ABOVE = 10000;
export const isRealShape = (n: number) => n > REAL_SHAPE_ABOVE;

export const SECTOR_SYSTEMS = 100;
export const CELL = 1600;            // side of a sector cell in map units (~160 u between neighbouring systems, as in the 180 galaxy)
const REGION_COLS = 5, REGION_ROWS = 2;
const EDGE = 32;                     // keeps systems of adjacent cells at least ~2*EDGE apart
const MIN_GAP = 64;
const LANE = 230;                    // legacy natural lane length
const CROSS_LANE = 110;              // natural lane across a sector border
/** Longest lane the generator can make (measured 377 at every size; a test sweeps every lane against it). Dividing straight-line distance by it never overestimates the jumps left, so A* stays exact. */
export const MAX_LANE = 400;
/** The same bound for real-shaped galaxies (the arms clump stars, so its longest lane is measured separately; a test sweeps the lanes of sampled sectors against it). */
export const MAX_LANE_REAL = 400;

export const isGalaxySize = (n: unknown): n is GalaxySize => GALAXY_SIZES.includes(n as GalaxySize);
/** Sizes above the legacy one use the sector generator. */
export const isScaled = (n: number) => n > LEGACY_SIZE;

// ---------------------------------------------------------------- active size

let size: GalaxySize = LEGACY_SIZE;
const resetHooks: (() => void)[] = [];
/** Registers a cache to clear whenever the galaxy size changes (galaxy.ts, war.ts and others hold derived caches). */
export function onGalaxyReset(f: () => void): void { resetHooks.push(f); }
export const galaxySize = (): GalaxySize => size;
export function setGalaxySize(n: unknown): boolean {
  const next: GalaxySize = isGalaxySize(n) ? n : LEGACY_SIZE;
  if (next === size) return false;
  size = next; resetScale(); for (const f of resetHooks) f();
  return true;
}

// ---------------------------------------------------------------- hierarchy

/**
 * Where the sectors are. Two layouts behind one set of lookups (cellX, cellY, cellAt):
 *  - the original disc (10,000 systems and below): a table of every sector, as before (at most 100 sectors);
 *  - real-shaped galaxies: no table of sectors at all. A small table of per-row sector counts (one entry per grid row, so it grows with
 *    the square root of the galaxy) fixes where each row's sectors start in the id order, and a row's own layout is computed the first
 *    time something looks at that row and kept in a bounded cache. Nothing is built for a row nobody visits.
 */
interface Grid {
  sectors: number; gw: number; gh: number; extent: number; shape: GalaxyShape | null; home: { x: number; y: number }; rmax: number;
  // legacy disc
  cells: [number, number][]; at: Int32Array; region: number[]; regions: number; members: number[][]; rcx: Float64Array; rcy: Float64Array;
  // real-shaped
  table: RowTable | null; bw: number; bh: number; arm: { x: Float64Array; y: Float64Array; n: Float64Array } | null;
}
let grid: Grid | null = null;

/** Sector cells of the legacy "closest to the centre" disc. */
function discCells(sectors: number, gw: number, gh: number): [number, number][] {
  const all: [number, number, number][] = [];
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) all.push([Math.hypot(gx - (gw - 1) / 2, gy - (gh - 1) / 2), gx, gy]);
  all.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  const pick = all.slice(0, sectors).sort((a, b) => a[2] - b[2] || a[1] - b[1]);   // row-major ids
  return pick.map(p => [p[1], p[2]] as [number, number]);
}

/** Nominal disc radius in map units: the disc a galaxy of this many sectors would fill, a little tightened because the arms reach beyond it. */
const discRadius = (sectors: number) => CELL * Math.sqrt(sectors / Math.PI) * DISC_FIT;
/** Calibrates the disc radius so that the cut yields about `sectors` sectors before the exact adjustment. */
const DISC_FIT = 0.8;
const REGION_CACHE = 2048;
const cellCentre = (g: Grid, gx: number, gy: number) => ({ x: (gx - g.gw / 2 + 0.5) * CELL, y: (gy - g.gh / 2 + 0.5) * CELL });

/** Density a position needs to be inside a real-shaped galaxy. The model is scale free (everything is a fraction of the disc radius), so one cut serves every size. */
export const SHAPE_CUT = 0.0006;
const ROW_SCAN = 96;            // points tested along a row to find where it crosses the cut: the arms are a fixed fraction of the galaxy, so this does not grow with it
const DILATE = 1;                // cells added each side of a run, so a thin arm never drops below one cell

/** The rows of a real-shaped galaxy: per row, the runs of grid columns it holds, and where each row's sectors start in the id order. */
export interface RowTable { runs: Int32Array[]; start: Int32Array; minCol: number; maxCol: number; natural: number }

/**
 * Builds the rows of a galaxy of `sectors` sectors in a gw x gh grid. Each row is scanned at ROW_SCAN points for where the density
 * crosses SHAPE_CUT, the crossings are refined by bisection, and the run of cells between them is the row's sectors (arms are separate
 * runs). Then the total is made exactly `sectors` by widening or trimming the outer ends of rows. The work is proportional to the number
 * of rows (the square root of the galaxy), and nothing is stored per sector.
 */
export function buildRows(sectors: number, gw: number, gh: number, shape: GalaxyShape, home: { x: number; y: number }, cut = SHAPE_CUT): RowTable {
  // the exact fit only grows rows, so the natural count must not exceed the target: raise the cut until it does not (a constant number of rounds)
  for (let round = 0; ; round++) { const t = rowsAtCut(sectors, gw, gh, shape, home, cut); if (t.natural <= sectors || round >= 24) return t; cut *= 1.25; }
}
function rowsAtCut(sectors: number, gw: number, gh: number, shape: GalaxyShape, home: { x: number; y: number }, cut: number): RowTable {
  const half = gw / 2, runs: Int32Array[] = new Array(gh);
  const colOf = (x: number) => x / CELL + half - 0.5;      // fractional column whose centre is at map x
  const homeCol = Math.floor(home.x / CELL + half), homeRow = Math.floor(home.y / CELL + gh / 2);
  for (let gy = 0; gy < gh; gy++) {
    const y = (gy - gh / 2 + 0.5) * CELL; const f = (x: number) => densityAt(shape, x, y) >= cut;
    const xs = (i: number) => ((i + 0.5) / ROW_SCAN - 0.5) * gw * CELL;
    const list: [number, number][] = []; let open = -1, prev = f(xs(0)); if (prev) open = colOf(xs(0));
    for (let i = 1; i < ROW_SCAN; i++) {
      const cur = f(xs(i)); if (cur === prev) continue;
      let lo = xs(i - 1), hi = xs(i); for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (f(m) === prev) lo = m; else hi = m; }
      const edge = colOf((lo + hi) / 2);
      if (cur) open = edge; else { list.push([open, edge]); open = -1; }
      prev = cur;
    }
    if (prev && open >= 0) list.push([open, colOf(xs(ROW_SCAN - 1))]);
    const cols: [number, number][] = [];
    for (const [l, r] of list) { const a = Math.max(0, Math.ceil(l) - DILATE), b = Math.min(gw - 1, Math.floor(r) + DILATE); if (a <= b) cols.push([a, b]); }
    if (gy === homeRow) cols.push([homeCol, homeCol]);
    cols.sort((p, q) => p[0] - q[0]); const merged: [number, number][] = [];
    for (const c of cols) { const last = merged[merged.length - 1]; if (last && c[0] <= last[1] + 1) last[1] = Math.max(last[1], c[1]); else merged.push([c[0], c[1]]); }
    runs[gy] = Int32Array.from(merged.flat());
  }
  // keep only runs that touch a kept run in the row nearer the centre, so every sector is joined to the middle by a chain of 4-neighbours
  const mid = (gh - 1) >> 1, midCol = (gw - 1) >> 1, overlaps = (r: Int32Array, a: number, b: number) => { for (let k = 0; k < r.length; k += 2) if (r[k] <= b && r[k + 1] >= a) return true; return false; };
  { const r = runs[mid]; let keep: number[] = []; for (let k = 0; k < r.length; k += 2) if (r[k] <= midCol && r[k + 1] >= midCol) keep = [r[k], r[k + 1]]; runs[mid] = Int32Array.from(keep); }
  for (const dir of [-1, 1]) for (let gy = mid + dir; gy >= 0 && gy < gh; gy += dir) {
    const r = runs[gy], near = runs[gy - dir], keep: number[] = [];
    for (let k = 0; k < r.length; k += 2) if (overlaps(near, r[k], r[k + 1])) keep.push(r[k], r[k + 1]);
    runs[gy] = Int32Array.from(keep);
  }
  // make the total exactly `sectors`: the outer ends of rows grow by one cell per pass, in a seeded order, until it matches
  const total = () => { let t = 0; for (const r of runs) for (let k = 0; k < r.length; k += 2) t += r[k + 1] - r[k] + 1; return t; };
  let have = total(); const natural = have;
  const order = Array.from({ length: gh }, (_, i) => i).sort((p, q) => (hashStr(`${GALAXY_SEED}|${sectors}|rowadj|${p}`) - hashStr(`${GALAXY_SEED}|${sectors}|rowadj|${q}`)) || p - q);
  for (let pass = 0; have !== sectors && pass < 4000; pass++) {
    let changed = false;
    for (const gy of order) {
      if (have === sectors) break; const r = runs[gy]; if (!r.length) continue;
      const left = (pass + gy) % 2 === 0;
      if (have < sectors) {
        if (left && r[0] > 0) { r[0]--; have++; changed = true; } else if (!left && r[r.length - 1] < gw - 1) { r[r.length - 1]++; have++; changed = true; }
      }
    }
    if (!changed) break;
  }
  const start = new Int32Array(gh + 1); let minCol = gw, maxCol = -1;
  for (let gy = 0; gy < gh; gy++) {
    let n = 0; const r = runs[gy]; for (let k = 0; k < r.length; k += 2) n += r[k + 1] - r[k] + 1; start[gy + 1] = start[gy] + n;
    if (r.length) { minCol = Math.min(minCol, r[0]); maxCol = Math.max(maxCol, r[r.length - 1]); }
  }
  return { runs, start, minCol, maxCol, natural };
}

function theGrid(): Grid {
  if (grid) return grid;
  const sectors = size / SECTOR_SYSTEMS; const real = isRealShape(size);
  const gw = real ? 2 * (Math.ceil(Math.sqrt(sectors / Math.PI) * 1.9) + 2) + 1 : Math.max(2, Math.ceil(Math.sqrt(sectors * 4 / Math.PI)) + 1), gh = gw;
  const shape = real ? shapeFor(discRadius(sectors)) : null;
  const base: Grid = { sectors, gw, gh, extent: 0, shape, home: shape ? homePoint(shape) : { x: 0, y: 0 }, rmax: shape ? shape.rDisc : Math.max(gw, gh) * CELL / 2,
    cells: [], at: new Int32Array(0), region: [], regions: 0, members: [], rcx: new Float64Array(0), rcy: new Float64Array(0),
    table: null, bw: Math.ceil(gw / REGION_COLS), bh: Math.ceil(gh / REGION_ROWS), arm: null };
  if (shape) {
    const table = buildRows(sectors, gw, gh, shape, base.home); let y0 = 0, y1 = gh - 1; while (table.start[y0 + 1] === 0) y0++; while (table.start[y1 + 1] === table.start[y1]) y1--;
    // the outermost sectors set the square window the map fits, read off the row table (no scan of the sectors)
    const ext = Math.max(Math.abs((y0 - gh / 2) * CELL), Math.abs((y1 + 1 - gh / 2) * CELL), Math.abs((table.minCol - gw / 2) * CELL), Math.abs((table.maxCol + 1 - gw / 2) * CELL));
    return grid = Object.assign(base, { table, extent: ext });
  }
  const cells = discCells(sectors, gw, gh);
  const at = new Int32Array(gw * gh).fill(-1); cells.forEach(([gx, gy], i) => { at[gy * gw + gx] = i; });
  let extent = 0; for (const [gx, gy] of cells) extent = Math.max(extent, Math.abs((gx - gw / 2) * CELL), Math.abs((gx + 1 - gw / 2) * CELL), Math.abs((gy - gh / 2) * CELL), Math.abs((gy + 1 - gh / 2) * CELL));
  const rids = new Map<number, number>(); const region: number[] = []; const members: number[][] = [];
  cells.forEach(([gx, gy], si) => {
    const k = Math.floor(gy / REGION_ROWS) * 65536 + Math.floor(gx / REGION_COLS);
    if (!rids.has(k)) { rids.set(k, rids.size); members.push([]); }
    const ri = rids.get(k)!; region.push(ri); members[ri].push(si);
  });
  const rcx = new Float64Array(rids.size), rcy = new Float64Array(rids.size);
  members.forEach((m, ri) => { for (const si of m) { rcx[ri] += (cells[si][0] - gw / 2 + 0.5) * CELL; rcy[ri] += (cells[si][1] - gh / 2 + 0.5) * CELL; } rcx[ri] /= m.length; rcy[ri] /= m.length; });
  return grid = Object.assign(base, { cells, at, extent, region, regions: rids.size, members, rcx, rcy });
}

/** The row a sector index falls in (binary search over the row table). */
function rowOfSector(t: RowTable, si: number): number {
  let lo = 0, hi = t.start.length - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (t.start[mid] <= si) lo = mid; else hi = mid - 1; }
  while (t.start[lo + 1] <= si) lo++;                                   // empty rows share a start
  return lo;
}
/** Grid column and row of a sector, and the sector at a grid cell (-1 where there is none). Real-shaped galaxies walk the row's few runs. */
export function cellX(si: number): number {
  const g = theGrid(); if (!g.table) return g.cells[si][0];
  const gy = rowOfSector(g.table, si); const r = g.table.runs[gy]; let off = si - g.table.start[gy];
  for (let k = 0; k < r.length; k += 2) { const n = r[k + 1] - r[k] + 1; if (off < n) return r[k] + off; off -= n; }
  return -1;
}
export function cellY(si: number): number { const g = theGrid(); return g.table ? rowOfSector(g.table, si) : g.cells[si][1]; }
export function cellAt(gx: number, gy: number): number {
  const g = theGrid(); if (gx < 0 || gy < 0 || gx >= g.gw || gy >= g.gh) return -1;
  if (!g.table) return g.at[gy * g.gw + gx];
  const r = g.table.runs[gy]; let acc = g.table.start[gy];
  for (let k = 0; k < r.length; k += 2) { if (gx < r[k]) return -1; if (gx <= r[k + 1]) return acc + gx - r[k]; acc += r[k + 1] - r[k] + 1; }
  return -1;
}

export const sectorCount = () => size / SECTOR_SYSTEMS;
/** Half-width of the smallest square around the galaxy centre that holds every sector, in map units (the zoomed-out map fits this). */
export const mapExtent = () => theGrid().extent;
/**
 * Number of region ids in use. Original sizes number their regions densely; real-shaped galaxies number them by position (a block of
 * 5 x 2 cells), so some ids in the range are empty: skip a region whose `sectorsOfRegion` is empty.
 */
export const regionCount = () => { const g = theGrid(); return g.shape ? g.bw * g.bh : g.regions; };
export const sectorOf = (sysId: number) => Math.floor(sysId / SECTOR_SYSTEMS);
const regionKeyOf = (g: Grid, gx: number, gy: number) => Math.floor(gy / REGION_ROWS) * g.bw + Math.floor(gx / REGION_COLS);
export const regionOfSector = (si: number) => { const g = theGrid(); return g.table ? regionKeyOf(g, cellX(si), cellY(si)) : g.region[si] ?? 0; };
const regionMembers = new Map<number, readonly number[]>();
/** Sector indexes of a region, ascending. Shared: do not mutate. */
export const sectorsOfRegion = (ri: number): readonly number[] => {
  const g = theGrid(); if (!g.shape) return g.members[ri] ?? [];
  const hit = regionMembers.get(ri); if (hit) return hit;
  const bx = ri % g.bw, by = Math.floor(ri / g.bw); const out: number[] = [];
  for (let gy = by * REGION_ROWS; gy < (by + 1) * REGION_ROWS; gy++) for (let gx = bx * REGION_COLS; gx < (bx + 1) * REGION_COLS; gx++) { const si = cellAt(gx, gy); if (si >= 0) out.push(si); }
  out.sort((a, b) => a - b);
  if (regionMembers.size > REGION_CACHE) regionMembers.clear();
  regionMembers.set(ri, out); return out;
};
/** Map centre of a region (the mean of its sectors' centres). */
function regionCentre(ri: number): { x: number; y: number } {
  const g = theGrid(); if (!g.shape) return { x: g.rcx[ri] ?? 0, y: g.rcy[ri] ?? 0 };
  const m = sectorsOfRegion(ri); if (!m.length) return { x: 0, y: 0 }; let x = 0, y = 0;
  for (const si of m) { x += (cellX(si) - g.gw / 2 + 0.5) * CELL; y += (cellY(si) - g.gh / 2 + 0.5) * CELL; }
  return { x: x / m.length, y: y / m.length };
}
export const regionCentreX = (ri: number) => regionCentre(ri).x;
export const regionCentreY = (ri: number) => regionCentre(ri).y;
/** Top-left corner of a sector in map units, without allocating (sectorBounds returns an object). */
export const sectorX0 = (si: number) => { const g = theGrid(); return (cellX(si) - g.gw / 2) * CELL; };
export const sectorY0 = (si: number) => { const g = theGrid(); return (cellY(si) - g.gh / 2) * CELL; };
/** Map rectangle of a sector. */
export function sectorBounds(si: number): { x0: number; y0: number; x1: number; y1: number } {
  const x0 = sectorX0(si), y0 = sectorY0(si); return { x0, y0, x1: x0 + CELL, y1: y0 + CELL };
}
/** The sector containing a map position, or -1 outside every sector. */
export function sectorAtPoint(x: number, y: number): number {
  const g = theGrid(); return cellAt(Math.floor(x / CELL + g.gw / 2), Math.floor(y / CELL + g.gh / 2));
}
/** Size of the sector grid in cells; cell (0, 0) starts at map (-gw/2, -gh/2) * CELL. */
export function sectorGrid(): { gw: number; gh: number } { const g = theGrid(); return { gw: g.gw, gh: g.gh }; }
/**
 * Sectors whose cells overlap a map rectangle, written into `out` (cleared first). Visits only the cells inside the rectangle; with
 * `maxCells` it visits at most about that many, evenly spread (a stride over the cells), so a whole-galaxy view costs the same as a small one.
 */
export function sectorsInRect(x0: number, y0: number, x1: number, y1: number, out: number[], maxCells = Infinity): number[] {
  const g = theGrid(); out.length = 0;
  const gx0 = Math.max(0, Math.floor(x0 / CELL + g.gw / 2)), gx1 = Math.min(g.gw - 1, Math.floor(x1 / CELL + g.gw / 2));
  const gy0 = Math.max(0, Math.floor(y0 / CELL + g.gh / 2)), gy1 = Math.min(g.gh - 1, Math.floor(y1 / CELL + g.gh / 2));
  const cells = Math.max(0, gx1 - gx0 + 1) * Math.max(0, gy1 - gy0 + 1); const step = cells > maxCells ? Math.ceil(Math.sqrt(cells / maxCells)) : 1;
  // a stride is anchored to multiples of itself, so the sample does not shift as the rectangle pans
  for (let gy = Math.ceil(gy0 / step) * step; gy <= gy1; gy += step) for (let gx = Math.ceil(gx0 / step) * step; gx <= gx1; gx += step) { const si = cellAt(gx, gy); if (si >= 0) out.push(si); }
  return out;
}
/** Existing sectors within `ring` cells of `si` (a square, not `si` itself; 4 orthogonal neighbours only when `diagonal` is false), ascending. */
function around(si: number, ring: number, diagonal = true): number[] {
  const gx = cellX(si), gy = cellY(si); const out: number[] = [];
  for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
    if ((!dx && !dy) || (!diagonal && dx && dy)) continue;
    const n = cellAt(gx + dx, gy + dy); if (n >= 0) out.push(n);
  }
  return out.sort((a, b) => a - b);
}
/** Existing sectors adjacent to `si` (8-neighbourhood), ascending. */
export const neighbourSectors = (si: number, diagonal = true): number[] => around(si, 1, diagonal);

const NAME_REGION = ['Reach', 'Expanse', 'Marches', 'Deep', 'Verge', 'Shoals', 'Cluster', 'Drift'];
const hierarchyNames = new Map<string, string>();
function named(key: string, make: () => string): string { let n = hierarchyNames.get(key); if (!n) { if (hierarchyNames.size > 20000) hierarchyNames.clear(); n = make(); hierarchyNames.set(key, n); } return n; }
export const regionName = (ri: number) => named('r' + ri, () => {
  const r = new RNG(`${GALAXY_SEED}|${size}|region|${ri}`);
  return isRealShape(size) ? `${uniqueBaseName(`${GALAXY_SEED}|${size}|regionname`, ri)} ${r.pick(NAME_REGION)}` : `${makeName(r)} ${r.pick(NAME_REGION)}`;
});
export const sectorName = (si: number) => named('s' + si, () => {
  if (isRealShape(size)) return `${uniqueBaseName(`${GALAXY_SEED}|${size}|sectorname`, si)} Sector`;
  const r = new RNG(`${GALAXY_SEED}|${size}|sector|${si}`); return `${makeName(r)} Sector`;
});

// The level above regions in real-shaped galaxies: the core and bar, and the four spiral arms. Absent (count 0) in the others.
/** Number of arm-level groups: 0 for galaxies without a real shape. */
export const armCount = () => isRealShape(size) ? ARM_NAMES.length : 0;
export const armName = (ai: number): string => ARM_NAMES[ai] ?? '';
export const armOfRegion = (ri: number): number => { const g = theGrid(); if (!g.shape) return 0; const c = regionCentre(ri); return armIndexAt(g.shape, c.x, c.y); };
export const armOfSector = (si: number): number => { const g = theGrid(); if (!g.shape) return 0; const c = cellCentre(g, cellX(si), cellY(si)); return armIndexAt(g.shape, c.x, c.y); };
const ARM_GRID = 64;
/** Arm centres and sector shares, estimated once from a fixed ARM_GRID x ARM_GRID sample of the window (a constant cost, whatever the galaxy's size). */
function armStats(): { x: Float64Array; y: Float64Array; n: Float64Array } {
  const g = theGrid(); if (g.arm) return g.arm;
  const x = new Float64Array(ARM_NAMES.length), y = new Float64Array(ARM_NAMES.length), n = new Float64Array(ARM_NAMES.length);
  if (g.shape) {
    let hits = 0; const e = g.extent;
    for (let j = 0; j < ARM_GRID; j++) for (let i = 0; i < ARM_GRID; i++) {
      const wx = ((i + 0.5) / ARM_GRID * 2 - 1) * e, wy = ((j + 0.5) / ARM_GRID * 2 - 1) * e; if (sectorAtPoint(wx, wy) < 0) continue;
      const a = armIndexAt(g.shape, wx, wy); x[a] += wx; y[a] += wy; n[a]++; hits++;
    }
    let given = 0, big = 0;
    for (let a = 0; a < n.length; a++) { if (n[a]) { x[a] /= n[a]; y[a] /= n[a]; } n[a] = hits ? Math.round(g.sectors * n[a] / hits) : 0; given += n[a]; if (n[a] > n[big]) big = a; }
    n[big] += g.sectors - given;               // rounding never changes the total
  }
  return g.arm = { x, y, n };
}
/** Map centre of an arm group (the mean of sampled sector positions) and roughly how many sectors it holds. */
export const armCentreX = (ai: number) => armStats().x[ai] ?? 0;
export const armCentreY = (ai: number) => armStats().y[ai] ?? 0;
export const armSectorCount = (ai: number) => armStats().n[ai] ?? 0;
/** Radius of the nominal galactic disc in map units (0 when the galaxy has no real shape). */
export const discRadiusUnits = () => theGrid().shape?.rDisc ?? 0;
/** Relative stellar density at a map position (real-shaped galaxies; 0 elsewhere). Drives the map's overview glow. */
export const densityAtPoint = (x: number, y: number) => { const sh = theGrid().shape; return sh ? densityAt(sh, x, y) : 0; };

// ---------------------------------------------------------------- system names (global, unique)

let allNames: string[] | null = null;
/** Unique name of every system, derived per id (a collision redraws with the id's own stream), so ids never depend on visit order. */
function sysNames(): string[] {
  if (allNames) return allNames;
  if (isRealShape(size)) throw new Error('real-shaped galaxies derive each name from its id');
  const seen = new Set<string>(); const out = new Array<string>(size);
  for (let id = 0; id < size; id++) {
    const r = new RNG(`${GALAXY_SEED}|${size}|name|${id}`); let n = makeName(r), tries = 0;
    while (seen.has(n)) n = tries++ < 12 ? makeName(r) : `${makeName(r)}-${id}`;
    seen.add(n); out[id] = n;
  }
  return allNames = out;
}

/** Unique name of a system. Legacy sizes read the table above; real-shaped sizes compute it from the id alone (galaxyNames.ts). */
export const systemName = (id: number): string => isRealShape(size) ? uniqueSystemName(`${GALAXY_SEED}|${size}|name`, id) : sysNames()[id];

// ---------------------------------------------------------------- layout (positions, stars)

interface Layout { si: number; x: number[]; y: number[]; star: Sys['star'][]; seed: number[] }
const layouts = new Map<number, Layout>();
const layoutCap = () => isRealShape(size) ? 640 : 160;

function armDensity(x: number, y: number): number {
  const rad = Math.hypot(x, y) / theGrid().rmax; if (rad < 0.12) return 1;
  return 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(3 * Math.atan2(y, x) - rad * 5.2));
}

export function layoutOf(si: number): Layout {
  const hit = layouts.get(si); if (hit) { layouts.delete(si); layouts.set(si, hit); return hit; }
  const b = sectorBounds(si); const r = new RNG(`${GALAXY_SEED}|${size}|layout|${si}`);
  const x: number[] = [], y: number[] = [];
  // real-shaped galaxies place stars by the density model, relative to the densest point of this cell, so arms show as clumps and lanes of stars
  const shape = theGrid().shape; let dmax = 1;
  if (shape) { dmax = 0; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) dmax = Math.max(dmax, densityAt(shape, b.x0 + i * CELL / 4, b.y0 + j * CELL / 4)); }
  const dens = shape ? (px: number, py: number) => Math.max(0.4, (densityAt(shape, px, py) / dmax) ** 0.7) : armDensity;
  const ok = (px: number, py: number) => { for (let i = 0; i < x.length; i++) if ((x[i] - px) ** 2 + (y[i] - py) ** 2 < MIN_GAP * MIN_GAP) return false; return true; };
  for (let n = 0; n < SECTOR_SYSTEMS; n++) {
    for (let tries = 0; ; tries++) {
      const px = b.x0 + EDGE + r.next() * (CELL - 2 * EDGE), py = b.y0 + EDGE + r.next() * (CELL - 2 * EDGE);
      if (!ok(px, py) && tries < 4000) continue;
      if (tries < 500 && dens(px, py) < r.next()) continue;
      x.push(px); y.push(py); break;
    }
  }
  const star: Sys['star'][] = [], seed: number[] = [];
  for (let n = 0; n < SECTOR_SYSTEMS; n++) {
    const st = weighted(r, STARS);
    star.push({ cls: st.cls, color: st.color, radius: st.radius * r.range(0.85, 1.15), heat: st.heat });
    seed.push(r.int(1, 2 ** 30));
  }
  const l: Layout = { si, x, y, star, seed };
  layouts.set(si, l); if (layouts.size > layoutCap()) layouts.delete(layouts.keys().next().value!);
  return l;
}

// ---------------------------------------------------------------- territory

/** The legacy faction seats (angle, radius, reach), tiled across the galaxy so every region has its own powers. */
const SEATS: [string, number, number, number][] = [
  ['concord', 0, 0, 430], ['hegemony', 0.2, 640, 340], ['combine', 2.2, 560, 300], ['freehold', 1.0, 860, 250],
  ['covenant', 3.6, 620, 250], ['drift', 4.7, 760, 230], ['redwake', 5.5, 520, 150], ['redwake', 2.9, 930, 140], ['ashen', 4.1, 1050, 190],
  ['korvane', 0.9, 330, 130], ['helix', 1.6, 250, 120], ['ironvein', 2.6, 760, 120], ['aurelian', 0.5, 480, 120], ['thalassa', 3.2, 360, 120],
  ['orison', 4.0, 330, 110], ['vesper', 5.1, 280, 110], ['kestrel', 5.9, 400, 120], ['brandt', 1.3, 960, 110], ['quorum', 2.0, 440, 110],
  ['stellan', 0.0, 980, 120], ['tessera', 3.9, 820, 110], ['longhaul', 4.4, 480, 110], ['rimward', 5.0, 980, 120],
  ['sable', 1.9, 1000, 100], ['cinder', 3.0, 700, 100], ['gravewind', 5.7, 800, 100],
];
const PITCH_X = 2300, PITCH_Y = 1900;
const SEAT_RADIUS = 1050, MAX_REACH = 430;   // largest seat radius and reach in SEATS
/**
 * Linear scale of the faction tile. The original tile (2,300 x 1,900 units, about 170 systems) is repeated across the galaxy; at 1,000,000
 * systems that would be thousands of copies of Concord. Real-shaped galaxies enlarge the tile (seat positions and reaches together) so a
 * tile holds ~6,000 systems and a galaxy has tens to a couple of hundred tile copies, each with its own permutation of the powers.
 */
const tileScale = () => isRealShape(size) ? 6 : 1;
/** Where the home tile is centred: the galactic centre for the original shapes, the solar neighbourhood for real-shaped galaxies. */
const tileOrigin = () => theGrid().home;
/** How many sectors out a seat can reach into (its reach in cells, rounded up). */
const seatRing = () => Math.ceil(MAX_REACH * tileScale() / CELL);
interface Seat { f: string; px: number; py: number; reach: number; si: number; sys: number; x: number; y: number; home?: boolean }
const seatsBySector = new Map<number, Seat[]>();
interface Copy { map: Map<string, string>; rot: number }
const copies = new Map<string, Copy>();
const allSeatPools = (): { lawful: string[]; pirates: string[] } => ({
  pirates: [...new Set(SEATS.filter(s => FACTION[s[0]]?.pirate).map(s => s[0]))], lawful: [...new Set(SEATS.filter(s => !FACTION[s[0]]?.pirate).map(s => s[0]))] });
function copyOf(i: number, j: number): Copy {
  const key = i + '|' + j; let c = copies.get(key); if (c) return c;
  const centre = i === 0 && j === 0; const map = new Map<string, string>(); let rot = 0;
  if (!centre) {
    const rr = new RNG(`${GALAXY_SEED}|${size}|copy|${i}|${j}`); const { lawful, pirates } = allSeatPools();
    const lp = rr.shuffle(lawful), pp = rr.shuffle(pirates); lawful.forEach((f, k) => map.set(f, lp[k])); pirates.forEach((f, k) => map.set(f, pp[k]));
    rot = rr.range(0, Math.PI * 2);
  }
  c = { map, rot }; if (copies.size > 4000) copies.clear(); copies.set(key, c); return c;
}

/** Seats whose point lies in a sector, generated from just the tile copies that can reach it (never from a table of the whole galaxy). */
function rawSeatsOf(si: number): Seat[] {
  const hit = seatsBySector.get(si); if (hit) return hit;
  const S = tileScale(), { x: ox, y: oy } = tileOrigin(), b = sectorBounds(si), ext = SEAT_RADIUS * S;
  const i0 = Math.ceil((b.x0 - ox - ext) / (PITCH_X * S)), i1 = Math.floor((b.x1 - ox + ext) / (PITCH_X * S));
  const j0 = Math.ceil((b.y0 - oy - ext) / (PITCH_Y * S)), j1 = Math.floor((b.y1 - oy + ext) / (PITCH_Y * S));
  const out: Seat[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const cx = ox + i * PITCH_X * S, cy = oy + j * PITCH_Y * S; const centre = i === 0 && j === 0; const c = copyOf(i, j);
    for (const [f, a, rad, reach] of SEATS) {
      const ang = a + c.rot, px = cx + Math.cos(ang) * rad * S, py = cy + Math.sin(ang) * rad * 0.82 * S;
      if (sectorAtPoint(px, py) !== si) continue;
      const seat: Seat = { f: c.map.get(f) ?? f, px, py, reach: reach * S, si, sys: -1, x: px, y: py };
      if (centre && f === 'concord') seat.home = true;
      out.push(seat);
    }
  }
  if (seatsBySector.size > 4000) { seatsBySector.clear(); seatsDone.clear(); }
  seatsBySector.set(si, out); return out;
}
const hasPlanet = (id: number, seed: number) => realSystem({ id, seed, name: systemName(id) }).bodies.some(b => b.kind === 'planet');
/** Seats of a sector with their capital systems chosen (the nearest free system to the seat's point). */
const seatsDone = new Set<number>();
function seatsIn(si: number): Seat[] {
  const list = rawSeatsOf(si); if (!list.length) return list;
  if (seatsDone.has(si)) return list;
  const l = layoutOf(si); const taken = new Set<number>();
  for (const s of list) {
    let best = -1, bd = Infinity;
    // The home capital needs a world to land on and a hub to dock at, and a real star may have no planets: take the nearest that has one.
    const needsWorld = !!s.home && isRealShape(size);
    for (let i = 0; i < SECTOR_SYSTEMS; i++) {
      if (taken.has(i)) continue; const d = (l.x[i] - s.px) ** 2 + (l.y[i] - s.py) ** 2;
      if (d < bd && (!needsWorld || hasPlanet(si * SECTOR_SYSTEMS + i, l.seed[i]))) { bd = d; best = i; }
    }
    taken.add(best); s.sys = si * SECTOR_SYSTEMS + best; s.x = l.x[best]; s.y = l.y[best];
  }
  seatsDone.add(si); return list;
}
const sectorsInRing = (si: number, ring: number): number[] => around(si, ring);

/**
 * Who a sector belongs to at a glance, from the seats' points and reaches alone (no layouts, no systems): the strongest claim on the
 * sector's centre, or 'independent'. The map's whole-galaxy tint uses it, so a million-system overview costs microseconds per sector.
 */
export function coarseOwner(si: number): string {
  const b = sectorBounds(si), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; let best = 'independent', bs = 1;
  for (const s of [si, ...sectorsInRing(si, seatRing())].flatMap(rawSeatsOf)) { const sc = Math.hypot(cx - s.px, cy - s.py) / s.reach; if (sc < bs) { bs = sc; best = s.f; } }
  return best;
}

interface Owners { faction: string[]; tech: number[]; danger: number[]; capital: boolean[] }
const ownerCache = new Map<number, Owners>();
const ownerCap = () => isRealShape(size) ? 800 : 200;
function ownersOf(si: number): Owners {
  const hit = ownerCache.get(si); if (hit) return hit;
  const l = layoutOf(si);
  const seats: Seat[] = [...seatsIn(si), ...sectorsInRing(si, seatRing()).flatMap(seatsIn)];
  const capSys = new Map<number, Seat>(); for (const s of seats) capSys.set(s.sys, s);
  const o: Owners = { faction: [], tech: [], danger: [], capital: [] };
  for (let i = 0; i < SECTOR_SYSTEMS; i++) {
    const id = si * SECTOR_SYSTEMS + i; const cap = capSys.get(id); const r = new RNG(`${GALAXY_SEED}|${size}|own|${id}`);
    if (cap) { o.faction.push(cap.f); o.tech.push(5); o.danger.push(FACTION[cap.f].pirate ? 0.9 : 0.05); o.capital.push(true); continue; }
    let best = '', bs = Infinity;
    for (const s of seats) { const sc = Math.hypot(l.x[i] - s.x, l.y[i] - s.y) / s.reach; if (sc < bs) { bs = sc; best = s.f; } }
    let f: string, tech: number, danger: number;
    if (bs < 1) {
      f = best; tech = Math.max(1, Math.round(5 - bs * 3.2 + r.range(-0.5, 0.5))); danger = FACTION[best].pirate ? 0.85 : 0.08 + bs * 0.3;
    } else {
      const roll = r.next();
      f = roll < 0.42 ? 'independent' : roll < 0.52 ? 'redwake' : roll < 0.56 ? 'drift' : 'none';
      tech = f === 'none' ? 0 : r.int(1, 3);
      danger = f === 'none' ? r.range(0.4, 0.8) : f === 'redwake' ? 0.8 : r.range(0.25, 0.55);
    }
    o.faction.push(f); o.tech.push(tech); o.danger.push(danger); o.capital.push(false);
  }
  ownerCache.set(si, o); if (ownerCache.size > ownerCap()) ownerCache.delete(ownerCache.keys().next().value!);
  return o;
}
/** Seeded owner of a system without generating its sector's lanes (summary levels use this). */
export const seededOwner = (id: number): string => ownersOf(sectorOf(id)).faction[id % SECTOR_SYSTEMS];

/** The home system (Concord's capital at the centre of the galaxy). Never needs a scan. */
export function homeSystemId(): number {
  const { x, y } = tileOrigin(); const si = sectorAtPoint(x, y); return seatsIn(si).find(s => s.home)!.sys;
}
/** Centre of the story: the galactic centre for the original shapes, the home tile for real-shaped galaxies. */
export const storyCentre = (): { x: number; y: number } => tileOrigin();

// ---------------------------------------------------------------- lanes

const dist = (l: Layout, a: number, m: Layout, b: number) => Math.hypot(l.x[a] - m.x[b], l.y[a] - m.y[b]);

/** Lanes inside one sector: each system to its 2-3 nearest, then islands joined by their closest pair. Local indexes. */
function intraLinks(si: number): Set<number>[] {
  const l = layoutOf(si); const adj = Array.from({ length: SECTOR_SYSTEMS }, () => new Set<number>());
  const link = (a: number, b: number) => { if (a !== b) { adj[a].add(b); adj[b].add(a); } };
  for (let a = 0; a < SECTOR_SYSTEMS; a++) {
    // the three nearest, by (distance, index): the same three a full sort would put first, without sorting the other 96
    const near: [number, number][] = [];
    for (let b = 0; b < SECTOR_SYSTEMS; b++) {
      if (b === a) continue;
      if (near.length === 3) { const dx = l.x[a] - l.x[b], dy = l.y[a] - l.y[b], t = near[2][0] * 1.000001; if (dx * dx + dy * dy > t * t) continue; }   // clearly farther than the third nearest: no hypot
      const d = dist(l, a, l, b);
      if (near.length === 3 && d >= near[2][0]) continue;
      let i = near.length < 3 ? near.length : 2; near[i] = [d, b];
      while (i > 0 && near[i][0] < near[i - 1][0]) { const t = near[i]; near[i] = near[i - 1]; near[i - 1] = t; i--; }
    }
    const n = 2 + (hashStr(`${GALAXY_SEED}|${size}|deg|${si * SECTOR_SYSTEMS + a}`) & 1);
    for (let i = 0; i < n; i++) if (near[i][0] < LANE) link(a, near[i][1]);
    if (!adj[a].size) link(a, near[0][1]);
  }
  for (;;) {
    const seen = new Set<number>([0]); const q = [0];
    while (q.length) { const c = q.pop()!; for (const m of adj[c]) if (!seen.has(m)) { seen.add(m); q.push(m); } }
    if (seen.size === SECTOR_SYSTEMS) break;
    let ba = -1, bb = -1, bd = Infinity;
    for (const a of seen) for (let b = 0; b < SECTOR_SYSTEMS; b++) if (!seen.has(b)) { const d = dist(l, a, l, b); if (d < bd) { bd = d; ba = a; bb = b; } }
    link(ba, bb);
  }
  return adj;
}

/** Border lanes between two adjacent sectors a < b: natural short ones, plus (for 4-neighbours) two gate lanes so every pair stays connected. */
const borderCache = new Map<number, [number, number][]>();
function borderLinks(a: number, b: number): [number, number][] {
  const key = a * 2 ** 26 + b; const hit = borderCache.get(key); if (hit) return hit;
  const la = layoutOf(a), lb = layoutOf(b); const ax = cellX(a), ay = cellY(a), bx = cellX(b), by = cellY(b);
  const orth = ax === bx || ay === by; const pd: number[] = [], pi: number[] = [], pj: number[] = [];
  const out: [number, number][] = [];
  const reach = orth ? 4 * LANE : CROSS_LANE;
  for (let i = 0; i < SECTOR_SYSTEMS; i++) for (let j = 0; j < SECTOR_SYSTEMS; j++) {
    if (Math.abs(la.x[i] - lb.x[j]) >= reach || Math.abs(la.y[i] - lb.y[j]) >= reach) continue;   // cannot be within `reach`: skip the hypot
    const d = dist(la, i, lb, j); if (d < CROSS_LANE) out.push([i, j]); else if (orth && d < 4 * LANE) { pd.push(d); pi.push(i); pj.push(j); }
  }
  if (orth) {
    // two gate lanes: the shortest candidates, in (distance, i, j) order, that do not reuse a system already linked across this border.
    // Picking the minimum twice gives what sorting every candidate would, without sorting thousands of them.
    const have = (i: number, j: number) => out.some(p => p[0] === i || p[1] === j);
    for (let gates = 0; gates < 2; gates++) {
      let best = -1;
      for (let k = 0; k < pd.length; k++) {
        if (best >= 0 && (pd[k] > pd[best] || (pd[k] === pd[best] && (pi[k] > pi[best] || (pi[k] === pi[best] && pj[k] >= pj[best]))))) continue;
        if (!have(pi[k], pj[k])) best = k;
      }
      if (best < 0) break; out.push([pi[best], pj[best]]);
    }
    if (!out.length) {   // clumped arms can leave a whole border empty of nearby pairs: the closest pair at any distance still joins the two sectors
      let bd = Infinity, bi = 0, bj = 0;
      for (let i = 0; i < SECTOR_SYSTEMS; i++) for (let j = 0; j < SECTOR_SYSTEMS; j++) { const d = dist(la, i, lb, j); if (d < bd) { bd = d; bi = i; bj = j; } }
      out.push([bi, bj]);
    }
  }
  if (borderCache.size > 2400) borderCache.clear();
  borderCache.set(key, out); return out;
}

// ---------------------------------------------------------------- sectors

const sectors = new Map<number, Sys[]>();
let cap = 100;
export function sectorCacheLimit(n: number): void { cap = n; }

/**
 * Every lane of a sector as system ids, sorted: its own lanes plus the border lanes to its neighbours. Cheap (no owners, no bodies), cached,
 * and the only thing route planning needs, so a route across a thousand sectors never builds their systems.
 */
const adjCache = new Map<number, number[][]>();
const adjCap = () => isRealShape(size) ? 1200 : 400;
function adjOf(si: number): number[][] {
  const hit = adjCache.get(si); if (hit) return hit;
  const adj = intraLinks(si).map(s => new Set<number>([...s].map(x => si * SECTOR_SYSTEMS + x)));
  for (const ni of neighbourSectors(si)) {
    const lo = Math.min(si, ni), hi = Math.max(si, ni);
    for (const [i, j] of borderLinks(lo, hi)) {
      if (si === lo) adj[i].add(hi * SECTOR_SYSTEMS + j); else adj[j].add(lo * SECTOR_SYSTEMS + i);
    }
  }
  const out = adj.map(a => [...a].sort((p, q) => p - q));
  adjCache.set(si, out); if (adjCache.size > adjCap()) adjCache.delete(adjCache.keys().next().value!);
  return out;
}
/** Lanes of one system without building its sector. */
export const linksOf = (id: number): number[] => adjOf(sectorOf(id))[id % SECTOR_SYSTEMS];

function buildSector(si: number): Sys[] {
  const l = layoutOf(si); const o = ownersOf(si); const adj = adjOf(si);
  const out: Sys[] = [];
  for (let i = 0; i < SECTOR_SYSTEMS; i++) {
    const id = si * SECTOR_SYSTEMS + i; const f = o.faction[i];
    const sys: Sys = { id, name: systemName(id), x: l.x[i], y: l.y[i], faction: f, links: adj[i].slice(), minors: [], seed: l.seed[i],
      danger: o.danger[i], tech: o.tech[i], star: l.star[i] };
    if (o.capital[i]) sys.capital = true;
    out.push(sys);
  }
  // Border friction: systems next to an enemy are more dangerous (neighbour owners come from the cheap owner layer, not their lanes).
  for (const s of out) {
    const fe = FACTION[s.faction];
    if (fe && s.links.some(n => fe.enemies.includes(seededOwner(n)))) s.danger = Math.min(1, s.danger + 0.25);
    s.minors = registerMinors(s.id, FACTION[s.faction]).map(g => g.id);
  }
  return out;
}

export function sectorSystems(si: number): Sys[] {
  const hit = sectors.get(si); if (hit) { if (cap < sectorCount()) { sectors.delete(si); sectors.set(si, hit); } return hit; }
  const s = buildSector(si); sectors.set(si, s);
  if (sectors.size > cap) sectors.delete(sectors.keys().next().value!);
  return s;
}
export function systemAt(id: number): Sys | undefined {
  if (!Number.isInteger(id) || id < 0 || id >= size) return undefined;
  return sectorSystems(sectorOf(id))[id % SECTOR_SYSTEMS];
}
export const generatedSectors = () => sectors.size;
/** Whether a sector's systems are already generated (the map draws its layout dots until they are). */
export const sectorBuilt = (si: number) => sectors.has(si);

function resetScale(): void {
  grid = null; regionMembers.clear(); layouts.clear(); sectors.clear(); summaryCache.clear(); ownerCache.clear(); borderCache.clear(); seatsBySector.clear(); seatsDone.clear(); copies.clear(); adjCache.clear();
  allNames = null; hierarchyNames.clear(); proxy = null;
}

// ---------------------------------------------------------------- the lazy systems array

let proxy: Sys[] | null = null;
/**
 * An array-shaped view of every system: `g[id]` and `g.length` are cheap and generate only the sector asked for; anything that
 * iterates (filter, for-of, find) generates every sector, so scale-aware code should use `activeSystems()` instead.
 */
export function lazyGalaxy(): Sys[] {
  if (proxy) return proxy;
  const n = size;
  return proxy = new Proxy([] as Sys[], {
    get(t, k, r) {
      if (k === 'length') return n;
      if (typeof k === 'string' && k !== '' && k.charCodeAt(0) <= 57 && k.charCodeAt(0) >= 48) return systemAt(+k);
      return Reflect.get(t, k, r);
    },
    has(t, k) { return typeof k === 'string' && /^\d+$/.test(k) ? +k < n : Reflect.has(t, k); },
  });
}

/** Systems that matter for per-day simulation: the whole galaxy up to 2,000 systems, the player's sector and its neighbours at Galaxy size. */
export function activeSectors(centreSys: number): number[] {
  if (size <= 2000) return Array.from({ length: sectorCount() }, (_, i) => i);
  const si = sectorOf(Math.max(0, Math.min(size - 1, centreSys)));
  return [si, ...neighbourSectors(si)].sort((a, b) => a - b);
}
export function activeSystems(centreSys: number): Sys[] {
  return activeSectors(centreSys).flatMap(sectorSystems);
}

// ---------------------------------------------------------------- routing

/** A binary min-heap of [priority, id] pairs, ties to the lower id (so routes never depend on insertion order). */
class MinHeap {
  private h: [number, number][] = [];
  get size() { return this.h.length; }
  private less(a: [number, number], b: [number, number]) { return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); }
  push(e: [number, number]): void { const h = this.h; let i = h.length; h.push(e); while (i > 0) { const p = (i - 1) >> 1; if (!this.less(e, h[p])) break; h[i] = h[p]; i = p; } h[i] = e; }
  pop(): [number, number] {
    const h = this.h, top = h[0], last = h.pop()!;
    if (h.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && this.less(h[c + 1], h[c])) c++; if (!this.less(h[c], last)) break; h[i] = h[c]; i = c; } h[i] = last; }
    return top;
  }
}

const validId = (id: number) => Number.isInteger(id) && id >= 0 && id < size;
const px = (id: number) => layoutOf(sectorOf(id)).x[id % SECTOR_SYSTEMS], py = (id: number) => layoutOf(sectorOf(id)).y[id % SECTOR_SYSTEMS];
const maxLane = () => isRealShape(size) ? MAX_LANE_REAL : MAX_LANE;
/** Chebyshev distance in sector cells. */
function sectorGap(a: number, b: number): number { return Math.max(Math.abs(cellX(a) - cellX(b)), Math.abs(cellY(a) - cellY(b))); }
/** Beyond this many sectors apart, real-shaped galaxies plan a coarse route over sectors first and search for the exact one only inside its corridor. */
export const HIERARCHICAL_GAP = 4;

/**
 * Shortest route in jumps across sectors. Up to the 10,000-system galaxy, and for nearby pairs at any size, this is A* over the lazy lane
 * graph with an admissible straight-line heuristic, so the result is exactly a shortest route. Between far sectors of a real-shaped
 * galaxy the search is hierarchical (`routeHierarchical`): an A* over the sector grid picks a chain of sectors, then the same exact A*
 * runs inside that chain and its neighbours, so a 800-jump crossing of the Milky Way touches a few hundred sectors, not thousands.
 */
export function routeScaled(from: number, to: number): number[] {
  if (from === to || !validId(from) || !validId(to)) return [];
  if (isRealShape(size) && sectorGap(sectorOf(from), sectorOf(to)) > HIERARCHICAL_GAP) return routeHierarchical(from, to);
  return aStar(from, to) ?? [];
}

/**
 * Coarse level: a chain of existing sectors between two sectors, A* over the sector grid with 4-neighbour steps only (the generator
 * guarantees gate lanes between 4-adjacent sectors, so every chain is a real route; a diagonal step may have no lane). A small cost for
 * straying from the straight line keeps the chain straight instead of an arbitrary staircase.
 */
export function sectorRoute(a: number, b: number): number[] {
  const ax = cellX(a), ay = cellY(a), bx = cellX(b), by = cellY(b); const len = Math.hypot(bx - ax, by - ay) || 1;
  const stray = (si: number) => Math.abs((bx - ax) * (cellY(si) - ay) - (by - ay) * (cellX(si) - ax)) / len;
  const h = (si: number) => Math.abs(cellX(si) - bx) + Math.abs(cellY(si) - by);
  const cost = new Map<number, number>([[a, 0]]); const prev = new Map<number, number>([[a, -1]]); const heap = new MinHeap(); heap.push([h(a), a]); const done = new Set<number>();
  while (heap.size) {
    const [, c] = heap.pop(); if (done.has(c)) continue; done.add(c);
    if (c === b) { const path: number[] = []; for (let x = b; x !== -1; x = prev.get(x)!) path.unshift(x); return path; }
    for (const n of neighbourSectors(c, false)) { const gn = cost.get(c)! + 1 + 0.02 * stray(n); if (gn >= (cost.get(n) ?? Infinity)) continue; cost.set(n, gn); prev.set(n, c); heap.push([gn + h(n), n]); }
  }
  return [];
}

/**
 * Fine level: the exact A* inside the corridor of the coarse chain (the chain and the sectors around it). The route found may bend into
 * sectors the chain only touched, so the corridor is widened to everything the route passes and the search repeated until the route
 * stops improving (at most a few rounds). Falls back to the unrestricted search if the corridor holds no route at all.
 */
function routeHierarchical(from: number, to: number): number[] {
  const chain = sectorRoute(sectorOf(from), sectorOf(to)); const corridor = new Set<number>(chain);
  for (const si of chain) for (const n of sectorsInRing(si, CORRIDOR_RING)) corridor.add(n);
  let best = aStar(from, to, corridor);
  for (let round = 0; best && round < CORRIDOR_ROUNDS; round++) {
    let grew = false;
    for (const id of best) for (const n of sectorsInRing(sectorOf(id), 1)) if (!corridor.has(n)) { corridor.add(n); grew = true; }
    if (!grew) break;
    const next = aStar(from, to, corridor); if (next && next.length < best.length) best = next;
  }
  return best ?? aStar(from, to) ?? [];
}
const CORRIDOR_RING = 2, CORRIDOR_ROUNDS = 6;

function aStar(from: number, to: number, corridor?: ReadonlySet<number>): number[] | null {
  const gx = px(to), gy = py(to), lane = maxLane(); const h = (id: number) => Math.hypot(px(id) - gx, py(id) - gy) / lane;
  const g = new Map<number, number>([[from, 0]]); const prev = new Map<number, number>([[from, -1]]);
  const heap = new MinHeap(); heap.push([h(from), from]);
  const done = new Set<number>();
  while (heap.size) {
    const [, c] = heap.pop(); if (done.has(c)) continue; done.add(c);
    if (c === to) { const path: number[] = []; for (let x = to; x !== from; x = prev.get(x)!) path.unshift(x); return path; }
    const gc = g.get(c)!;
    for (const n of linksOf(c)) {
      if (corridor && !corridor.has(sectorOf(n))) continue;
      const gn = gc + 1; if (gn >= (g.get(n) ?? Infinity)) continue;
      g.set(n, gn); prev.set(n, c); heap.push([gn + h(n), n]);
    }
  }
  return null;
}

// ---------------------------------------------------------------- summary-level simulation (far regions)

/**
 * The slow mood of a sector on `day`, a pure function of (seed, size, sector, day): front pressure -1..1 (positive favours the
 * challengers), a price index and traffic 0..1. This is the single source for both the summary the map shows and the real sim
 * (`war.frontBias` shifts challenger control by it, `galaxy.undisturbedPrice` multiplies prices by it), so a far sector and the
 * detailed sector it becomes agree on the day the player arrives.
 */
export function sectorMood(si: number, day: number): { front: number; price: number; traffic: number } {
  const h = (n: string) => (hashStr(`${GALAXY_SEED}|${size}|sum|${si}|${n}`) % 10000) / 10000;
  const wave = (n: string, period: number) => Math.sin(day / period + h(n) * 6.283);
  return { front: wave('war', 23), price: 1 + 0.12 * wave('price', 17) + 0.06 * wave('price2', 5),
    traffic: Math.max(0, Math.min(1, 0.5 + 0.35 * wave('traffic', 11) + (h('t') - 0.5) * 0.3)) };
}

/**
 * Free-running summary war for one sector (Addendum B4): a pure function of (seed, size, sector, day), so an untouched far sector
 * keeps evolving without storing anything. The sector's front tide (-1..1, the slow swing of `sectorMood.front`) pushes
 * on its border systems (danger > 0.5, never capitals): each has a flip threshold, and while the tide stands beyond it the system
 * belongs to its strongest rival present in the sector at war with the seeded owner. Returns the systems held by someone else
 * today and how many sit within a hair of a flip (the contested count the map shows).
 */
export interface FarFront { flips: Map<number, string>; hot: number; border: number }
const warsWith = (a: string, b: string) => a !== b && !!FACTION[a] && !!FACTION[b] && (FACTION[a].enemies.includes(b) || FACTION[b].enemies.includes(a));
export function farFront(si: number, day: number): FarFront {
  const o = ownersOf(si); const tide = sectorMood(si, day).front; const flips = new Map<number, string>(); let hot = 0, border = 0;
  const count: Record<string, number> = {}; for (const f of o.faction) count[f] = (count[f] ?? 0) + 1;
  const present = Object.keys(count).filter(f => f !== 'none' && f !== 'independent').sort((a, b) => count[b] - count[a] || (a < b ? -1 : 1));
  for (let i = 0; i < SECTOR_SYSTEMS; i++) {
    if (o.danger[i] <= 0.5 || o.capital[i] || o.faction[i] === 'none') continue;
    border++;
    const id = si * SECTOR_SYSTEMS + i; const th = 0.15 + 0.8 * ((hashStr(`${GALAXY_SEED}|${size}|farflip|${id}`) % 1000) / 1000);
    if (Math.abs(Math.abs(tide) - th) < 0.08) hot++;
    // the tide runs one way for the challengers: while it stands beyond the threshold the system is theirs
    if (tide < th) continue;
    const rival = present.find(f => warsWith(o.faction[i], f)); if (rival) flips.set(id, rival);
  }
  return { flips, hot, border };
}
/** Traffic 0..1 of a sector on `day`: its slow market mood, thinned where the front is violent. Read by the arena when it fills a system with ships. */
export function sectorTraffic(si: number, day: number): number {
  const m = sectorMood(si, day); return Math.max(0, Math.min(1, m.traffic * (1 - 0.35 * Math.max(0, m.front))));
}

export interface SectorSummary {
  sector: number; region: number; systems: number; byFaction: Record<string, number>; dominant: string; contested: number;
  /** `sectorMood` for `day`: price index around 1, traffic 0..1 */
  priceIndex: number; traffic: number; tech: number; danger: number;
}
const summaryCache = new Map<number, Omit<SectorSummary, 'priceIndex' | 'traffic' | 'contested'> & { border: number }>();
/** How many sectors have a cached base summary (tests check that summaries stay local). */
export const summarisedSectors = () => summaryCache.size;

/**
 * One line per sector of the galaxy, from the cheap owner layer (no lanes, no bodies) with the player's galaxy diff laid over it
 * and, for systems the player never touched, the sector's free-running summary war (`farFront`). Nothing is stored.
 */
export function sectorSummary(si: number, day: number, diffOwner: Record<string, string> = {}): SectorSummary {
  let base = summaryCache.get(si);
  if (!base) {
    const o = ownersOf(si); const by: Record<string, number> = {}; let tech = 0, danger = 0, border = 0;
    for (let i = 0; i < SECTOR_SYSTEMS; i++) { by[o.faction[i]] = (by[o.faction[i]] ?? 0) + 1; tech += o.tech[i]; danger += o.danger[i]; if (o.danger[i] > 0.5) border++; }
    base = { sector: si, region: regionOfSector(si), systems: SECTOR_SYSTEMS, byFaction: by, dominant: '', tech: tech / SECTOR_SYSTEMS, danger: danger / SECTOR_SYSTEMS, border };
    summaryCache.set(si, base);
  }
  const by = { ...base.byFaction };
  const ff = farFront(si, day);
  for (const [id, f] of ff.flips) { if (diffOwner[String(id)] !== undefined) continue; const was = seededOwner(id); by[was] = (by[was] ?? 1) - 1; by[f] = (by[f] ?? 0) + 1; }
  for (const k in diffOwner) { const id = +k; if (sectorOf(id) !== si) continue; const was = seededOwner(id); by[was] = (by[was] ?? 1) - 1; by[diffOwner[k]] = (by[diffOwner[k]] ?? 0) + 1; }
  let dominant = 'none', top = -1;
  for (const f of Object.keys(by).sort()) if (f !== 'none' && by[f] > top) { top = by[f]; dominant = f; }
  const m = sectorMood(si, day);
  return { ...base, byFaction: by, dominant, contested: ff.hot, priceIndex: m.price, traffic: sectorTraffic(si, day), tech: base.tech, danger: base.danger };
}

export interface RegionSummary { region: number; name: string; sectors: readonly number[]; systems: number; byFaction: Record<string, number>; dominant: string }
export function regionSummary(ri: number, day: number, diffOwner: Record<string, string> = {}): RegionSummary {
  const secs = sectorsOfRegion(ri); const by: Record<string, number> = {};
  for (const si of secs) { const s = sectorSummary(si, day, diffOwner); for (const f in s.byFaction) by[f] = (by[f] ?? 0) + s.byFaction[f]; }
  let dominant = 'none', top = -1; for (const f of Object.keys(by).sort()) if (f !== 'none' && by[f] > top) { top = by[f]; dominant = f; }
  return { region: ri, name: regionName(ri), sectors: secs, systems: secs.length * SECTOR_SYSTEMS, byFaction: by, dominant };
}

// ---------------------------------------------------------------- bounded neighbourhoods

/** Systems within `maxJumps` of `from` (breadth first, ids ascending within a ring), at most `limit` of them, `from` first. Never scans the galaxy. */
export function neighbourhood(from: number, maxJumps: number, limit = 400): Sys[] {
  const first = systemAt(from); if (!first) return [];
  const seen = new Map<number, number>([[from, 0]]); const out: Sys[] = [first]; const q = [from];
  while (q.length && out.length < limit) {
    const c = q.shift()!; const d = seen.get(c)!; if (d >= maxJumps) continue;
    for (const l of systemAt(c)!.links) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); out.push(systemAt(l)!); if (out.length >= limit) break; }
  }
  return out;
}

/** Radius around the story centre that story placement (the gate, rivals' homes) draws from at scaled sizes: the same ~180-system core as the original galaxy. */
export const STORY_RADIUS = 1250;
/** Systems the story may use: the whole galaxy at 180, otherwise those inside STORY_RADIUS of the story centre. Visits only the sectors that overlap that circle. */
export function storyPool(): Sys[] {
  const out: Sys[] = []; const c = storyCentre(); const near: number[] = [];
  for (const si of sectorsInRect(c.x - STORY_RADIUS, c.y - STORY_RADIUS, c.x + STORY_RADIUS, c.y + STORY_RADIUS, near)) {
    for (const s of sectorSystems(si)) if (Math.hypot(s.x - c.x, s.y - c.y) <= STORY_RADIUS) out.push(s);
  }
  return out;
}
