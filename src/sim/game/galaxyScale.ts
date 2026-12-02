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
import { ARM_NAMES, LEGACY180, LY_PER_UNIT, armIndexAt, densityAt, galaxyLight, homePoint, legacy180Arm, shapeFor, shapeParts, type GalaxyLight, type GalaxyShape } from './galaxyShape';
import { idOfUniqueName, uniqueBaseName, uniqueSystemName } from './galaxyNames';
export { LY_PER_UNIT, unitsToLy } from './galaxyShape';
import { FACTION, GALAXY_SEED, forgetMinors, registerMinors } from '../../content/tables';
import type { Sys } from './galaxy';
import { primaryGateStar, realSystem } from './systemGen';
import { FORMATION } from '../../content/data/formation';
import { JUMPGATE } from '../../content/data/jumpgates';
import { type Population, type Where, coreHole, gateCount, globularClusters, isFormed, onFormedChange, populationAt } from './formation';
import { type Wants, hubOf, linksFrom, mstEdges, nearestLists, preference, rngEdges } from './gateNet';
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
/** Longest gate link that is not a trunk, map units (tests sweep every link against it). */
export const MAX_LANE = 600;
/** The same bound for real-shaped galaxies (their arms clump stars, so a sector's sparse corners have longer links). */
export const MAX_LANE_REAL = 900;
/** Longest trunk: between the hubs of two 4-adjacent sectors, at most two cells apart along the border and one across. */
export const MAX_TRUNK = Math.hypot(2 * CELL, CELL);

export const isGalaxySize = (n: unknown): n is GalaxySize => GALAXY_SIZES.includes(n as GalaxySize);
/** Sizes above the legacy one use the sector generator. */
export const isScaled = (n: number) => n > LEGACY_SIZE;

// ---------------------------------------------------------------- active size

let size: GalaxySize = LEGACY_SIZE;
const resetHooks: (() => void)[] = [];
/** Registers a cache to clear whenever the galaxy size changes (galaxy.ts, war.ts and others hold derived caches). */
export function onGalaxyReset(f: () => void): void { resetHooks.push(f); }
export const galaxySize = (): GalaxySize => size;
// The formation model changes every star (ISL-145), so everything built from them goes when it is switched.
onFormedChange(() => { resetScale(); for (const f of resetHooks) f(); });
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
 *  - real-shaped galaxies: no table of anything. A sector's index is its grid cell (`gy * gw + gx`), so the index says where the sector
 *    is, and whether a cell holds a sector at all is a pure function of the density model at that cell (`isMember`). Start-up is a
 *    fixed amount of work (the grid size, the home point, the map window), and storage grows only with the cells that have been looked
 *    at, in a bounded cache. The indexes are therefore sparse: ids run to `idLimit()` and some in the range belong to no sector.
 */
interface Grid {
  sectors: number; gw: number; gh: number; extent: number; shape: GalaxyShape | null; home: { x: number; y: number }; rmax: number;
  // legacy disc
  cells: [number, number][]; at: Int32Array; region: number[]; regions: number; members: number[][]; rcx: Float64Array; rcy: Float64Array;
  // real-shaped
  bw: number; bh: number; arm: { x: Float64Array; y: Float64Array; n: Float64Array } | null; member: Map<number, boolean>;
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

/**
 * Disc radius in map units for a galaxy of `sectors` sectors. The sectors are the cells where the density model reaches the cut, so their
 * number is about (2.16 R + 7.7)^2 for a disc radius of R cells (fitted to the model, measured at 100k and 1M and checked to 100M in the tests):
 * inverting that sizes the disc so the count lands within a few percent of the nominal one at every size. No count is ever taken at run time.
 */
const discRadius = (sectors: number) => CELL * Math.max(4, (Math.sqrt(sectors) - 7.7) / 2.16);
const REGION_CACHE = 2048;
const cellCentre = (g: Grid, gx: number, gy: number) => ({ x: (gx - g.gw / 2 + 0.5) * CELL, y: (gy - g.gh / 2 + 0.5) * CELL });

/** Density a position needs to be inside a real-shaped galaxy. The model is scale free (everything is a fraction of the disc radius), so one cut serves every size. */
export const SHAPE_CUT = 0.0006;
const DILATE = 1;                // cells added each side of the dense cells, so a thin arm never drops below a few cells wide (and stays 4-connected)
const MEMBER_CACHE = 1 << 16;

/** Whether the density model is at or above the cut anywhere in a cell (its centre and four points a third of the way to its corners). */
function denseCell(g: Grid, gx: number, gy: number): boolean {
  const c = cellCentre(g, gx, gy), o = CELL * 0.33, sh = g.shape!;
  return densityAt(sh, c.x, c.y) >= SHAPE_CUT || densityAt(sh, c.x - o, c.y - o) >= SHAPE_CUT || densityAt(sh, c.x + o, c.y - o) >= SHAPE_CUT
    || densityAt(sh, c.x - o, c.y + o) >= SHAPE_CUT || densityAt(sh, c.x + o, c.y + o) >= SHAPE_CUT;
}
/** Whether a grid cell of a real-shaped galaxy holds a sector: a dense cell within DILATE cells. A pure function of the cell, cached in a bounded map. */
function isMember(g: Grid, gx: number, gy: number): boolean {
  if (gx < 0 || gy < 0 || gx >= g.gw || gy >= g.gh) return false;
  const key = gy * g.gw + gx; const hit = g.member.get(key); if (hit !== undefined) return hit;
  let yes = false;
  for (let dy = -DILATE; dy <= DILATE && !yes; dy++) for (let dx = -DILATE; dx <= DILATE && !yes; dx++) yes = denseCell(g, gx + dx, gy + dy);
  if (g.member.size >= MEMBER_CACHE) g.member.clear();
  g.member.set(key, yes); return yes;
}
/** Half-width of the square window around the centre that holds every sector, found from a fixed number of rays (so it costs the same at any size). */
function windowExtent(g: Grid): number {
  const R = g.shape!.rDisc; let ext = 0;
  for (let i = 0; i < 180; i++) {
    const a = i / 180 * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    for (let r = g.gw / 2 * CELL; r > 0; r -= R / 40) { const x = ca * r, y = sa * r; if (densityAt(g.shape!, x, y) >= SHAPE_CUT) { ext = Math.max(ext, Math.abs(x), Math.abs(y)); break; } }
  }
  return Math.min(g.gw / 2 * CELL, ext + (DILATE + 1) * CELL);
}

/** A real-shaped galaxy's grid: closed-form sizes, the home point and the map window, and an empty cache. Fixed work whatever the size. */
function realGrid(sectors: number): Grid {
  const gw = 2 * (Math.ceil(Math.sqrt(sectors / Math.PI) * 1.9) + 2) + 1, gh = gw; const shape = shapeFor(discRadius(sectors));
  const g: Grid = { sectors, gw, gh, extent: 0, shape, home: homePoint(shape), rmax: shape.rDisc,
    cells: [], at: new Int32Array(0), region: [], regions: 0, members: [], rcx: new Float64Array(0), rcy: new Float64Array(0),
    bw: Math.ceil(gw / REGION_COLS), bh: Math.ceil(gh / REGION_ROWS), arm: null, member: new Map() };
  g.extent = windowExtent(g); return g;
}
/** Start-up of a real-shaped galaxy of any size, without making it the active one (tests measure that it is the same work at every size). */
export function probeRealGrid(systems: number): { gw: number; extent: number; stored: number; home: { x: number; y: number }; cellAt: (gx: number, gy: number) => boolean } {
  const g = realGrid(systems / SECTOR_SYSTEMS);
  return { gw: g.gw, extent: g.extent, stored: g.member.size, home: g.home, cellAt: (gx, gy) => isMember(g, gx, gy) };
}

function theGrid(): Grid {
  if (grid) return grid;
  if (isRealShape(size)) return grid = realGrid(size / SECTOR_SYSTEMS);
  const sectors = size / SECTOR_SYSTEMS;
  const gw = Math.max(2, Math.ceil(Math.sqrt(sectors * 4 / Math.PI)) + 1), gh = gw;
  const base: Grid = { sectors, gw, gh, extent: 0, shape: null, home: { x: 0, y: 0 }, rmax: Math.max(gw, gh) * CELL / 2,
    cells: [], at: new Int32Array(0), region: [], regions: 0, members: [], rcx: new Float64Array(0), rcy: new Float64Array(0),
    bw: 0, bh: 0, arm: null, member: new Map() };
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

/** Grid column and row of a sector, and the sector at a grid cell (-1 where there is none). A real-shaped galaxy's sector index is `gy * gw + gx`. */
export function cellX(si: number): number { const g = theGrid(); return g.shape ? si % g.gw : g.cells[si][0]; }
export function cellY(si: number): number { const g = theGrid(); return g.shape ? Math.floor(si / g.gw) : g.cells[si][1]; }
export function cellAt(gx: number, gy: number): number {
  const g = theGrid(); if (gx < 0 || gy < 0 || gx >= g.gw || gy >= g.gh) return -1;
  if (g.shape) return isMember(g, gx, gy) ? gy * g.gw + gx : -1;
  return g.at[gy * g.gw + gx];
}
/** Whether `si` is a sector of this galaxy (real-shaped galaxies number their cells, and only the dense ones are sectors). */
export const isSector = (si: number): boolean => Number.isInteger(si) && si >= 0 && (isRealShape(size) ? si < theGrid().gw * theGrid().gh && cellAt(si % theGrid().gw, Math.floor(si / theGrid().gw)) === si : si < sectorCount());
/** Exclusive upper bound of system ids. Equal to the size for the original galaxies; for real-shaped ones the ids of the (sparse) sector indexes run past it. */
export const idLimit = (): number => isRealShape(size) ? theGrid().gw * theGrid().gh * SECTOR_SYSTEMS : size;

/** Sectors in the original galaxies. For real-shaped ones, the nominal number (size / 100): the exact count follows the density cut and is never computed. */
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
export const regionOfSector = (si: number) => { const g = theGrid(); return g.shape ? regionKeyOf(g, cellX(si), cellY(si)) : g.region[si] ?? 0; };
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
/** The galaxy's light by population at a map position (real-shaped galaxies; null elsewhere). Drives the far map image (ISL-141). */
export const lightAtPoint = (x: number, y: number): GalaxyLight | null => { const sh = theGrid().shape; return sh ? galaxyLight(sh, x, y) : null; };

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

/** Id of the system called exactly `name` (any case), or null. At the real-shaped sizes the name is inverted from the id space; below them the name table is searched. Never generates a sector. */
export function systemIdOfName(name: string): number | null {
  const key = `${GALAXY_SEED}|${size}|name`, want = name.trim().toLowerCase();
  if (isRealShape(size)) { const id = idOfUniqueName(key, name); return id !== null && id < idLimit() ? id : null; }
  const i = sysNames().findIndex(n => n.toLowerCase() === want); return i >= 0 ? i : null;
}

// ---------------------------------------------------------------- layout (positions, stars)

export interface Layout { si: number; x: number[]; y: number[]; star: Sys['star'][]; seed: number[] }
const layouts = new Map<number, Layout>();
/** Counts of the expensive per-sector computations done so far (layouts generated, summaries computed): tests read the difference across one map redraw. */
export const scaleWork = { layouts: 0, summaries: 0 };
/** Whether a sector's layout is already generated (a redraw may draw it for free; generating it is the costly part). */
export const layoutCached = (si: number): boolean => layouts.has(si);
const layoutCap = () => isRealShape(size) ? 640 : 160;

/** The original disc's arm density: 1 in the core, ARM_FLOOR between the arms, 1 on an arm. */
const ARM_FLOOR = 0.35;
function armDensity(x: number, y: number): number {
  const rad = Math.hypot(x, y) / theGrid().rmax; if (rad < 0.12) return 1;
  return ARM_FLOOR + (1 - ARM_FLOOR) * (0.5 + 0.5 * Math.cos(3 * Math.atan2(y, x) - rad * 5.2));
}

export function layoutOf(si: number): Layout {
  const hit = layouts.get(si); if (hit) { layouts.delete(si); layouts.set(si, hit); return hit; }
  scaleWork.layouts++;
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
const hasPlanet = (id: number, seed: number, x: number, y: number) => realSystem({ id, seed, name: systemName(id), pop: populationOf(x, y, seed) }).bodies.some(b => b.kind === 'planet');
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
      if (d < bd && (!needsWorld || hasPlanet(si * SECTOR_SYSTEMS + i, l.seed[i], l.x[i], l.y[i]))) { bd = d; best = i; }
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

// ---------------------------------------------------------------- the gate network (ISL-145)

// Every lane is a pair of Antecedent gates. gateNet.ts holds the rules; this feeds it a sector's stars. A link joins two stars of
// one sector or of two 4-adjacent sectors (trunks included), so each hop changes the sector by at most one 4-step: route planning
// uses that as its heuristic (the sector Manhattan distance never overestimates the hops left).

/** Where a map position stands in the galaxy, as the formation model reads it (radius in kpc, arm strength, bar-and-bulge share). */
export function whereAt(x: number, y: number): Where {
  if (!isScaled(size)) {
    const L = LEGACY180, yy = y / L.squash, r = Math.hypot(x, yy);
    return { rKpc: r / L.radius * FORMATION.discRadiusKpc, arm: legacy180Arm(x, y), core: shapeParts(shapeFor(L.radius), x, yy, false).core };
  }
  const g = theGrid(), r = Math.hypot(x, y);
  if (g.shape) { const sp = shapeParts(g.shape, x, y); return { rKpc: r / g.shape.rDisc * FORMATION.discRadiusKpc, arm: sp.arm, core: sp.core }; }
  const R = Math.max(CELL, g.extent);
  return { rKpc: r / R * FORMATION.discRadiusKpc, arm: Math.max(0, (armDensity(x, y) - ARM_FLOOR) / (1 - ARM_FLOOR)), core: shapeParts(shapeFor(R), x, y, false).core };
}
/** The stellar population of a system at (x, y) with this seed in a formed galaxy (undefined in a galaxy made before ISL-145). `gated` false for a dark system. */
export function populationOf(x: number, y: number, seed: number, gated = true): Population | undefined {
  if (!isFormed()) return undefined;
  return { ...populationAt(seed, whereAt(x, y)), gated };
}

/** A galactic landmark on the map (ISL-145, formation.ts): a globular cluster in the halo or the central black hole. Map units. */
export interface MapLandmark { id: string; kind: 'cluster' | 'core'; name: string; x: number; y: number; massSun: number }
let landmarkCache: { key: string; list: MapLandmark[] } | null = null;
/** The landmarks of a formed galaxy of the running size (none before ISL-145): kpc scaled to the map by the disc radius. */
export function mapLandmarks(): MapLandmark[] {
  if (!isFormed()) return [];
  const key = `${size}`; if (landmarkCache?.key === key) return landmarkCache.list;
  let R: number, squash = 1;
  if (!isScaled(size)) { R = LEGACY180.radius; squash = LEGACY180.squash; }
  else { const g = theGrid(); R = g.shape ? g.shape.rDisc : Math.max(CELL, g.extent); }
  const per = R / FORMATION.discRadiusKpc, r = new RNG(`${GALAXY_SEED}|${size}|landmarks`);
  const list = [coreHole(), ...globularClusters(size, hashStr(`${GALAXY_SEED}|${size}|gc`))].map(l => ({
    id: l.id, kind: l.kind, massSun: l.massSun, x: l.xKpc * per, y: l.yKpc * per * squash,
    name: l.kind === 'core' ? 'The Heart (central black hole)' : `${makeName(r)} Cluster`,
  }));
  landmarkCache = { key, list }; return list;
}
onFormedChange(() => { landmarkCache = null; });

/** Gate count, mass and hub of every star in a sector (the primaries the system generator builds for the same seeds). */
interface SectorStars { cap: Int8Array; mass: Float64Array; hub: number }
// Stars and wants only feed the link layer (adjOf, cached on its own), so they keep just the working set round the sectors being linked.
const STAR_CAP = 256, WANT_CAP = 192;
const starCache = new Map<number, SectorStars>();
function starsOf(si: number): SectorStars {
  const hit = starCache.get(si); if (hit) return hit;
  const l = layoutOf(si), cap = new Int8Array(SECTOR_SYSTEMS), mass = new Float64Array(SECTOR_SYSTEMS);
  for (let i = 0; i < SECTOR_SYSTEMS; i++) {
    const st = primaryGateStar(l.seed[i], populationOf(l.x[i], l.y[i], l.seed[i]));
    cap[i] = Math.max(1, gateCount(st, l.seed[i])); mass[i] = st.mass;   // a lane system holds at least one gate
  }
  const out: SectorStars = { cap, mass, hub: hubOf(cap, mass) };
  starCache.set(si, out); if (starCache.size > STAR_CAP) starCache.delete(starCache.keys().next().value!);
  return out;
}
/** The hub of a sector: the system its trunks start from. */
export const sectorHub = (si: number): number => si * SECTOR_SYSTEMS + starsOf(si).hub;
/** Gate count of a lane system's star (what it can hold; `linksOf(id).length` is what it has). */
export const gateCapOf = (id: number): number => starsOf(sectorOf(id)).cap[id % SECTOR_SYSTEMS];

const dist = (l: Layout, a: number, m: Layout, b: number) => Math.hypot(l.x[a] - m.x[b], l.y[a] - m.y[b]);
/** 4-adjacent sectors of `si`, ascending. Links only ever cross these borders. */
const sides = (si: number): number[] => neighbourSectors(si, false);

/** Relative-neighbourhood links across the border of 4-adjacent sectors a < b, as local index pairs [i in a, j in b]. Witnesses come from both sectors. */
const borderCache = new Map<number, [number, number][]>();
function borderLinks(a: number, b: number): [number, number][] {
  const key = a * 2 ** 26 + b; const hit = borderCache.get(key); if (hit) return hit;
  const la = layoutOf(a), lb = layoutOf(b), n = SECTOR_SYSTEMS;
  const xs = [...la.x, ...lb.x], ys = [...la.y, ...lb.y];
  const out = rngEdges(xs, ys, nearestLists(xs, ys, JUMPGATE.rngNeighbours), (i, j) => (i < n) !== (j < n)).map(([i, j]) => [i, j - n] as [number, number]);
  if (borderCache.size > 2400) borderCache.clear();
  borderCache.set(key, out); return out;
}

/** Each star of a sector: the partners it must link (its spanning-tree neighbours, and trunks at the hub) and the others it would take, best first. */
const wantCache = new Map<number, Wants[]>();
function wantsIn(si: number): Wants[] {
  const hit = wantCache.get(si); if (hit) return hit;
  const l = layoutOf(si), st = starsOf(si), base = si * SECTOR_SYSTEMS, n = SECTOR_SYSTEMS;
  const forced = Array.from({ length: n }, () => new Set<number>()), opt = Array.from({ length: n }, () => new Set<number>());
  for (const [i, j] of mstEdges(l.x, l.y)) { forced[i].add(base + j); forced[j].add(base + i); }
  const near = nearestLists(l.x, l.y, Math.max(JUMPGATE.rngNeighbours, JUMPGATE.extraNeighbours));
  for (const [i, j] of rngEdges(l.x, l.y, near)) { opt[i].add(base + j); opt[j].add(base + i); }
  for (let i = 0; i < n; i++) for (let k = 0; k < JUMPGATE.extraNeighbours; k++) opt[i].add(base + near[i][k]);
  const massOf = new Map<number, number>(); for (let i = 0; i < n; i++) massOf.set(base + i, st.mass[i]);
  const posOf = new Map<number, [number, number]>(); for (let i = 0; i < n; i++) posOf.set(base + i, [l.x[i], l.y[i]]);
  for (const t of sides(si)) {
    const lo = Math.min(si, t), hi = Math.max(si, t), lt = layoutOf(t), stt = starsOf(t);
    for (const [i, j] of borderLinks(lo, hi)) {
      const mine = si === lo ? i : j, theirs = si === lo ? j : i, id = t * SECTOR_SYSTEMS + theirs;
      opt[mine].add(id); massOf.set(id, stt.mass[theirs]); posOf.set(id, [lt.x[theirs], lt.y[theirs]]);
    }
    forced[st.hub].add(t * SECTOR_SYSTEMS + stt.hub);   // the trunk to the neighbouring hub
  }
  const out: Wants[] = [];
  for (let i = 0; i < n; i++) {
    const ranked = [...opt[i]].filter(j => !forced[i].has(j)).map(j => { const [x, y] = posOf.get(j)!; return { j, c: preference(Math.hypot(l.x[i] - x, l.y[i] - y), st.mass[i], massOf.get(j)!) }; })
      .sort((p, q) => p.c - q.c || p.j - q.j).map(e => e.j);
    out.push({ forced: [...forced[i]].sort((a, b) => a - b), ranked, cap: st.cap[i] });
  }
  wantCache.set(si, out); if (wantCache.size > WANT_CAP) wantCache.delete(wantCache.keys().next().value!);
  return out;
}
const wantsOf = (id: number): Wants => wantsIn(sectorOf(id))[id % SECTOR_SYSTEMS];
/** Whether the link a - b is a trunk between two sectors' hubs. */
export const isTrunk = (a: number, b: number): boolean => sectorOf(a) !== sectorOf(b) && a === sectorHub(sectorOf(a)) && b === sectorHub(sectorOf(b));

// ---------------------------------------------------------------- sectors

const sectors = new Map<number, Sys[]>();
let cap = 100;
export function sectorCacheLimit(n: number): void { cap = n; }

/**
 * Every gate link of a sector's systems, as sorted system ids. Cheap (no owners, no bodies), cached, and the only thing route planning
 * needs, so a route across a thousand sectors never builds their systems.
 */
const adjCache = new Map<number, number[][]>();
const adjCap = () => isRealShape(size) ? 1200 : 400;
function adjOf(si: number): number[][] {
  const hit = adjCache.get(si); if (hit) return hit;
  const out = Array.from({ length: SECTOR_SYSTEMS }, (_, i) => linksFrom(si * SECTOR_SYSTEMS + i, wantsOf));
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
  if (sectors.size > cap) { const old = sectors.keys().next().value!; for (const q of sectors.get(old)!) forgetMinors(q.minors); sectors.delete(old); }
  return s;
}
export function systemAt(id: number): Sys | undefined {
  if (!validId(id)) return undefined;
  return sectorSystems(sectorOf(id))[id % SECTOR_SYSTEMS];
}
export const generatedSectors = () => sectors.size;
/** Whether a sector's systems are already generated (the map draws its layout dots until they are). */
export const sectorBuilt = (si: number) => sectors.has(si);

function resetScale(): void {
  grid = null; regionMembers.clear(); layouts.clear(); sectors.clear(); summaryCache.clear(); ownerCache.clear(); borderCache.clear(); seatsBySector.clear(); seatsDone.clear(); copies.clear(); adjCache.clear();
  starCache.clear(); wantCache.clear();
  allNames = null; hierarchyNames.clear(); proxy = null; planned.clear();
}

// ---------------------------------------------------------------- the lazy systems array

let proxy: Sys[] | null = null;
/**
 * An array-shaped view of every system: `g[id]` and `g.length` are cheap and generate only the sector asked for; anything that
 * iterates (filter, for-of, find) generates every sector, so scale-aware code should use `activeSystems()` instead.
 */
/** Ids from `extraFrom` up belong to a second id space (dark systems, ISL-64); galaxy.ts installs the resolver. */
let extraFrom = Infinity, extra: (id: number) => Sys | undefined = () => undefined;
export function setExtraSystems(from: number, f: (id: number) => Sys | undefined): void { extraFrom = from; extra = f; }
export function lazyGalaxy(): Sys[] {
  if (proxy) return proxy;
  const n = idLimit();
  return proxy = new Proxy([] as Sys[], {
    get(t, k, r) {
      if (k === 'length') return n;
      if (typeof k === 'string' && k !== '' && k.charCodeAt(0) <= 57 && k.charCodeAt(0) >= 48) return +k >= extraFrom ? extra(+k) : systemAt(+k);
      return Reflect.get(t, k, r);
    },
    has(t, k) { return typeof k === 'string' && /^\d+$/.test(k) ? (+k >= extraFrom ? !!extra(+k) : validId(+k)) : Reflect.has(t, k); },
  });
}

/** Systems that matter for per-day simulation: the whole galaxy up to 2,000 systems, the player's sector and its neighbours at Galaxy size. */
export function activeSectors(centreSys: number): number[] {
  if (size <= 2000) return Array.from({ length: sectorCount() }, (_, i) => i);
  // a dark system (second id space) is simulated around the sector it lies in; real-shaped ids can leave holes, so a position with no sector falls back to the last id
  const dark = centreSys >= extraFrom ? extra(centreSys) : undefined, at = dark ? sectorAtPoint(dark.x, dark.y) : -1;
  const si = at >= 0 ? at : sectorOf(Math.max(0, Math.min(idLimit() - 1, centreSys)));
  return [si, ...neighbourSectors(si)].sort((a, b) => a - b);
}
export function activeSystems(centreSys: number): Sys[] {
  return activeSectors(centreSys).flatMap(sectorSystems);
}

// ---------------------------------------------------------------- routing

/** A binary min-heap of [priority, id] pairs, ties to the lower id (so routes never depend on insertion order). */
let heapPopCount = 0;
/** Heap pops so far, duplicates included (tests compare it with the work a call reports). */
export const heapPops = () => heapPopCount;
class MinHeap {
  private h: [number, number][] = [];
  get size() { return this.h.length; }
  /** Id of the entry `pop` would return next (the heap must not be empty). */
  peekId(): number { return this.h[0][1]; }
  private less(a: [number, number], b: [number, number]) { return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); }
  push(e: [number, number]): void { const h = this.h; let i = h.length; h.push(e); while (i > 0) { const p = (i - 1) >> 1; if (!this.less(e, h[p])) break; h[i] = h[p]; i = p; } h[i] = e; }
  pop(): [number, number] {
    heapPopCount++;
    const h = this.h, top = h[0], last = h.pop()!;
    if (h.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && this.less(h[c + 1], h[c])) c++; if (!this.less(h[c], last)) break; h[i] = h[c]; i = c; } h[i] = last; }
    return top;
  }
}

const validId = (id: number) => Number.isInteger(id) && id >= 0 && id < idLimit() && (!isRealShape(size) || isSector(sectorOf(id)));
const px = (id: number) => layoutOf(sectorOf(id)).x[id % SECTOR_SYSTEMS], py = (id: number) => layoutOf(sectorOf(id)).y[id % SECTOR_SYSTEMS];
/** Chebyshev distance in sector cells. */
function sectorGap(a: number, b: number): number { return Math.max(Math.abs(cellX(a) - cellX(b)), Math.abs(cellY(a) - cellY(b))); }
/** Beyond this many sectors apart, real-shaped galaxies plan a coarse route over sectors first and search for the exact one only inside its corridor. */
export const HIERARCHICAL_GAP = 4;

/**
 * Route contract (Technical Director ruling, ISL-117, which is the authority for this; docs/galaxy-scale.md):
 *  - every hop is a lane, and a route is always found when one exists (the galaxy is connected);
 *  - routes whose ends are within HIERARCHICAL_GAP (4) sectors of each other, and every route up to the 10,000-system galaxy, are exactly
 *    shortest (A* over the lazy lane graph with an admissible straight-line heuristic);
 *  - between far sectors of a real-shaped galaxy the route is near-shortest: on sampled far pairs at least 90% are exactly shortest and
 *    the worst is at most 1.05 times the breadth-first length. The corridor is a ring of 3 sectors around the coarse chain.
 *
 * Planning is time-sliced so that no single call does work that depends on the length of the route. `plotRoute` finds the coarse sector
 * chain (a few hundred sector pops at most) and starts the exact search; `extendRoute` runs the next slice of it, at most SLICE_NODES
 * system expansions (one that builds its sector's gate links counts COLD_SECTOR_UNITS), the same at every galaxy size. The plan says
 * `plotting` until the search ends. Until then anything that shows a jump count uses `routeEstimate`, which needs only the coarse level.
 */
export interface RoutePlan {
  from: number; to: number;
  /** Coarse level: the chain of 4-adjacent sectors from the start's sector to the target's (empty for near routes). */
  chain: number[];
  /** Exact level: the route, excluding `from`, every hop a lane. Empty while `plotting` and when no route exists. */
  path: number[];
  /** True until the exact search has ended. */
  plotting: boolean;
  /** Nodes expanded by the most recent call, and by all calls; `chainExpanded` is the sectors popped finding the coarse chain (once, in `plotRoute`). */
  lastExpanded: number; expanded: number; chainExpanded: number;
  /** The search in progress (the coarse chain first, then the exact A*); gone when done. */
  search: Search | null; coarse: Coarse | null;
  /** Work in progress between slices: the corridor being built from the chain, and the path being read back from the finished search. */
  build: { corridor: Set<number>; at: number } | null; trace: { path: number[]; at: number; x: number } | null;
}
interface Search { g: Map<number, number>; prev: Map<number, number>; heap: MinHeap; done: Set<number>; corridor: ReadonlySet<number> | undefined; best: number }
/** Every planning call expands at most this many systems (the coarse chain: sectors, as many as the chain is long), at every galaxy size. */
export const SLICE_NODES = 800;
/**
 * Units a search expansion counts when its sector's gate links are not cached yet (ISL-145): building them draws the sector's stars and
 * its neighbours' border links, far more work than an expansion, and a gate trunk carries the search into fresh sectors several at a time.
 */
export const COLD_SECTOR_UNITS = 100;

const isFar = (from: number, to: number) => isRealShape(size) && sectorGap(sectorOf(from), sectorOf(to)) > HIERARCHICAL_GAP;

/** Starts a plan: the coarse chain for far routes, then the first slice of the exact search. */
export function plotRoute(from: number, to: number): RoutePlan {
  const plan: RoutePlan = { from, to, chain: [], path: [], plotting: false, lastExpanded: 0, expanded: 0, chainExpanded: 0, search: null, coarse: null, build: null, trace: null };
  if (from === to || !validId(from) || !validId(to)) return plan;
  plan.plotting = true;
  if (isFar(from, to)) plan.coarse = coarseSearch(sectorOf(from), sectorOf(to)); else beginExact(plan, undefined);
  extendRoute(plan); return plan;
}
function beginExact(plan: RoutePlan, corridor: ReadonlySet<number> | undefined): void {
  plan.search = { g: new Map([[plan.from, 0]]), prev: new Map([[plan.from, -1]]), heap: new MinHeap(), done: new Set(), corridor, best: plan.from };
  plan.search.heap.push([hOf(plan.from, plan.to), plan.from]);
}

/**
 * Runs the next slice of plotting (the coarse chain, the corridor, the exact search, then reading the path back; a no-op once plotting has ended).
 * Every phase counts its units (sector pops, corridor sectors added, system expansions, path hops written) toward one budget, so a call does at
 * most SLICE_NODES units of work whatever the route length. Returns the units done by the call.
 */
export function extendRoute(plan: RoutePlan): number {
  plan.lastExpanded = 0;
  let n = 0;
  if (plan.coarse) { // level one: the chain of sectors
    const c = plan.coarse, chain = coarseStep(c, SLICE_NODES); n = c.work; plan.chainExpanded += n;
    if (chain) { plan.coarse = null; plan.chain = chain; if (chain.length) plan.build = { corridor: new Set<number>(), at: 0 }; else beginExact(plan, undefined); }
    plan.lastExpanded = n; plan.expanded += n; return n;
  }
  if (plan.build) { // the corridor: the ring around each chain sector, a few chain sectors per call
    const b = plan.build, chain = plan.chain;
    while (b.at < chain.length) {
      const ring = sectorsInRing(chain[b.at], CORRIDOR_RING); if (n && n + ring.length + 1 > SLICE_NODES) break;
      b.corridor.add(chain[b.at]); for (const m of ring) b.corridor.add(m); n += ring.length + 1; b.at++;
    }
    if (b.at >= chain.length) { plan.build = null; beginExact(plan, b.corridor); }
    plan.lastExpanded = n; plan.expanded += n; return n;
  }
  if (plan.trace) { // the path, read back from the target one slice of hops at a time (written in place, so nothing is shifted or reversed)
    const t = plan.trace, s = plan.search!;
    while (t.at >= 0 && n < SLICE_NODES) { t.path[t.at--] = t.x; t.x = s.prev.get(t.x)!; n++; }
    if (t.at < 0) { plan.path = t.path; plan.trace = null; plan.plotting = false; plan.search = null; }
    plan.lastExpanded = n; plan.expanded += n; return n;
  }
  const s = plan.search;
  if (!s) return 0;
  const to = plan.to;
  while (s.heap.size && n < SLICE_NODES) {
    const top = s.heap.peekId(), cold = !s.done.has(top) && !adjCache.has(sectorOf(top)) ? COLD_SECTOR_UNITS : 0;
    if (cold && n && n + 1 + cold > SLICE_NODES) break;   // the next slice starts with it
    const [, c] = s.heap.pop(); n += 1 + cold; if (s.done.has(c)) continue; s.done.add(c);
    if (c === to) { const len = s.g.get(to)!; plan.trace = { path: new Array<number>(len), at: len - 1, x: to }; break; }
    if (hOf(c, to) < hOf(s.best, to)) s.best = c;
    const gc = s.g.get(c)!;
    for (const m of linksOf(c)) {
      if (s.corridor && !s.corridor.has(sectorOf(m))) continue;
      const gn = gc + 1; if (gn >= (s.g.get(m) ?? Infinity)) continue;
      s.g.set(m, gn); s.prev.set(m, c); s.heap.push([gn + hOf(m, to), m]);
    }
  }
  if (plan.search && !plan.trace && !s.heap.size) { // the corridor held no route (never expected: the chain is made of gate lanes): search the whole graph, still in slices
    if (s.corridor) { s.corridor = undefined; s.g = new Map([[plan.from, 0]]); s.prev = new Map([[plan.from, -1]]); s.heap = new MinHeap(); s.done = new Set(); s.heap.push([hOf(plan.from, to), plan.from]); }
    else { plan.plotting = false; plan.search = null; }
  }
  plan.lastExpanded = n; plan.expanded += n; return n;
}
/**
 * The search heuristic: the Manhattan distance between the two sectors. Every gate link joins the same or 4-adjacent sectors, so a hop
 * lowers it by at most one: it never overestimates the hops left and never drops by more than a hop's cost (consistent), so A* is exact.
 */
const hOf = (id: number, to: number) => { const a = sectorOf(id), b = sectorOf(to); return Math.abs(cellX(a) - cellX(b)) + Math.abs(cellY(a) - cellY(b)); };

/** Progress of plotting, 0..1: how far the best system reached is along the way to the target (for a "plotting" display). */
export function plotProgress(plan: RoutePlan): number {
  if (!plan.plotting) return 1;
  if (!plan.search) return 0;
  const d0 = hOf(plan.from, plan.to) || 1; return Math.max(0, Math.min(0.99, 1 - hOf(plan.search.best, plan.to) / d0));
}

/** The whole exact route, resolved slice by slice (tests and non-interactive callers; interactive code uses `plotRoute` and `extendRoute`). */
export function resolveRoute(plan: RoutePlan): number[] { while (plan.plotting) extendRoute(plan); return plan.path; }

/** The complete route, resolved synchronously: bounded work for near routes, but a far crossing takes as long as it takes. Not for interactive code. */
export function routeScaled(from: number, to: number): number[] { return resolveRoute(plotRoute(from, to)); }
/**
 * A bounded stand-in for a far route's systems, for callers that only need what the route passes through (danger, not the hops): the two ends
 * and one system in each of up to `count` sectors spread evenly along the coarse chain. Needs only the coarse level (a few hundred sector pops).
 */
export function sampleRoute(from: number, to: number, count = 8): number[] {
  const chain = sectorChain(sectorOf(from), sectorOf(to)).chain; const out = new Set<number>([from, to]);
  for (let k = 1; k <= count && chain.length > 2; k++) {
    const si = chain[Math.floor(k * (chain.length - 1) / (count + 1))]; out.add(si * SECTOR_SYSTEMS + (from % SECTOR_SYSTEMS));
  }
  return [...out].filter(validId);
}
/** Whether a route between these two systems is planned hierarchically (far apart in a real-shaped galaxy) and so is a plot, not a lookup. */
export const isFarRoute = (from: number, to: number): boolean => validId(from) && validId(to) && isFar(from, to);

/**
 * Jump count of a plan: exact when plotting has ended, otherwise a coarse estimate from the straight-line distance (the coarse chain
 * is a staircase of sectors, so it is not used for length). Near routes finish in their first call, so this is only ever an estimate for far routes.
 */
export function routeEstimate(plan: RoutePlan): number {
  if (!plan.plotting) return plan.path.length;
  return estimateJumps(plan.from, plan.to);
}
/** Hops from a system to its sector's hub and from the far hub to the target, together, on a typical far route (median of sampled pairs). */
const HUB_HOPS = 6;
/** Jumps per map unit of straight-line distance inside one sector (local links run at about 150 units). */
const JUMPS_PER_UNIT = 1 / 150;

/** `routeEstimate` for a pair of systems, without a search: a trunk per sector crossed plus the hops to and from the hubs. Exact for 0 and 1 jumps only. */
export function estimateJumps(from: number, to: number): number {
  if (from === to || !validId(from) || !validId(to)) return 0;
  if (linksOf(from).includes(to)) return 1;
  const sec = hOf(from, to);
  return Math.max(1, sec ? sec + HUB_HOPS : Math.ceil(Math.hypot(px(from) - px(to), py(from) - py(to)) * JUMPS_PER_UNIT));
}

const planned = new Map<number, RoutePlan>();
const PLANNED_CAP = 6;
/**
 * The plan for getting from `from` to `to`, for callers that ask again every frame (autopilot, HUD, map). Reuses the plan in progress and
 * runs one more slice of it each time it is asked while it is still plotting; once done, `from` moving along the path drops what was flown.
 * A few plans are kept (by target), so the map and the autopilot do not restart each other's.
 */
export function planFor(from: number, to: number): RoutePlan {
  const p = planned.get(to);
  if (p) {
    if (p.plotting && p.from === from) { extendRoute(p); return p; }
    if (!p.plotting) {
      if (from === p.from) return p;
      const at = p.path.indexOf(from); if (at >= 0) { p.path = p.path.slice(at + 1); p.from = from; return p; }
    }
    planned.delete(to);
  }
  const q = plotRoute(from, to); planned.set(to, q);
  if (planned.size > PLANNED_CAP) planned.delete(planned.keys().next().value!);
  return q;
}
/** Whether the plan for this trip is still being plotted (false when there is none or it is done). */
export const isPlotting = (from: number, to: number): boolean => { const p = planned.get(to); return !!p && p.plotting && p.from === from; };

function coarseSearch(a: number, b: number): Coarse {
  const ax = cellX(a), ay = cellY(a), bx = cellX(b), by = cellY(b), len = Math.hypot(bx - ax, by - ay) || 1;
  const stray = (si: number) => Math.abs((bx - ax) * (cellY(si) - ay) - (by - ay) * (cellX(si) - ax)) / len;
  const h = (si: number) => COARSE_WEIGHT * (Math.abs(cellX(si) - bx) + Math.abs(cellY(si) - by));
  const c: Coarse = { work: 0, out: null, x: -1, flip: -1, cost: new Map([[a, 0]]), prev: new Map([[a, -1]]), heap: new MinHeap(), done: new Set(), goal: b, stray, h };
  c.heap.push([h(a), a]); return c;
}
/**
 * Runs up to `budget` units of coarse work and records them in `c.work`: every heap pop (duplicates included), every step of reading the chain
 * back from the goal, and every swap of reversing it. Returns the chain when it is complete, [] when the sectors run out, null when it needs another slice.
 */
function coarseStep(c: Coarse, budget: number): number[] | null {
  let n = 0; c.work = 0;
  const done = (r: number[] | null) => { c.work = n; return r; };
  while (!c.out) {
    if (!c.heap.size) return done([]);
    if (n >= budget) return done(null);
    const [, s] = c.heap.pop(); n++; if (c.done.has(s)) continue; c.done.add(s);
    if (s === c.goal) { c.out = []; c.x = s; break; }
    for (const m of neighbourSectors(s, false)) { const gn = c.cost.get(s)! + 1 + 0.02 * c.stray(m); if (gn >= (c.cost.get(m) ?? Infinity)) continue; c.cost.set(m, gn); c.prev.set(m, s); c.heap.push([gn + c.h(m), m]); }
  }
  const out = c.out!;
  while (c.x !== -1) { if (n >= budget) return done(null); out.push(c.x); c.x = c.prev.get(c.x)!; n++; }
  if (c.flip < 0) c.flip = 0;
  while (c.flip < out.length >> 1) { if (n >= budget) return done(null); const i = c.flip++, j = out.length - 1 - i, t = out[i]; out[i] = out[j]; out[j] = t; n++; }
  return done(out);
}
interface Coarse { work: number; out: number[] | null; x: number; flip: number; cost: Map<number, number>; prev: Map<number, number>; heap: MinHeap; done: Set<number>; goal: number; stray: (si: number) => number; h: (si: number) => number }
/** A slight weight on the sector heuristic keeps the coarse search to the line between the ends instead of the whole rectangle of equal staircases. */
const COARSE_WEIGHT = 1.02;
function sectorChain(a: number, b: number): { chain: number[]; expanded: number } {
  const c = coarseSearch(a, b); const chain = coarseStep(c, Infinity) ?? []; return { chain, expanded: c.done.size };
}
export const sectorRoute = (a: number, b: number): number[] => sectorChain(a, b).chain;

const CORRIDOR_RING = 3;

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
/** Whether a sector's summary is already computed. */
export const summaryCached = (si: number): boolean => summaryCache.has(si);
export function sectorSummary(si: number, day: number, diffOwner: Record<string, string> = {}): SectorSummary {
  let base = summaryCache.get(si);
  if (!base) {
    scaleWork.summaries++;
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
