// Dark systems (ISL-64, Addendum C3): stars that no jump lane reaches. Unclaimed, richer in ore and more dangerous than a
// lane system, they are the game's frontier. A pure function of (galaxy seed, galaxy size, cell, slot): nothing is stored in a save
// except the ids a pilot has visited or charted. Ids start at DARK.idBase, far above any lane system id, and name their own grid
// cell and slot, so `galaxy()[id]` can generate one without a registry (galaxy.ts routes ids >= idBase here).
//
// Two id ranges (ISL-141). Slot 0 of a cell within +-DARK.idOffset keeps its original id (idBase + cell), so the stars saves from
// before hold are the same stars. Slots 1+ everywhere, and every slot outside that window (the 1,000,000 galaxy reaches 176 cells
// out), use DARK.extBase + cell * perCell + slot. Each star has exactly one id.
//
// Multiplayer-readiness (D5): world content, deterministic from the seed; ids are stable and structural.
import { RNG, hashStr, makeName } from '../../core/util';
import { GALAXY_SEED } from '../../content/tables';
import { DARK, LY } from '../../content/data/interstellar';
import { STARS, weighted, galaxy } from './galaxy';
import type { Sys } from './galaxy';
import { SECTOR_SYSTEMS, galaxySize, isScaled, layoutOf, neighbourSectors, sectorAtPoint, sectorOf } from './galaxyScale';

export const isDarkId = (id: number): boolean => Number.isInteger(id) && id >= DARK.idBase;
const inLegacy = (cx: number, cy: number): boolean => Math.abs(cx) <= DARK.idOffset && Math.abs(cy) <= DARK.idOffset;
const inExt = (cx: number, cy: number): boolean => Math.abs(cx) <= DARK.extOffset && Math.abs(cy) <= DARK.extOffset;
/** The id of slot `slot` of cell (cx, cy), or -1 outside the id windows. */
export function darkId(cx: number, cy: number, slot = 0): number {
  if (slot === 0 && inLegacy(cx, cy)) return DARK.idBase + (cx + DARK.idOffset) * DARK.idStride + (cy + DARK.idOffset);
  if (!inExt(cx, cy) || slot < 0 || slot >= DARK.perCell) return -1;
  return DARK.extBase + ((cx + DARK.extOffset) * DARK.extStride + (cy + DARK.extOffset)) * DARK.perCell + slot;
}
/** Grid cell and slot of a dark system id, or null when the id names no cell (or names one by a second, non-canonical id). */
export function darkSlot(id: number): [number, number, number] | null {
  if (!isDarkId(id)) return null;
  if (id < DARK.extBase) {
    const n = id - DARK.idBase, cx = Math.floor(n / DARK.idStride) - DARK.idOffset, cy = (n % DARK.idStride) - DARK.idOffset;
    return inLegacy(cx, cy) ? [cx, cy, 0] : null;
  }
  const n = id - DARK.extBase, slot = n % DARK.perCell, c = (n - slot) / DARK.perCell;
  const cx = Math.floor(c / DARK.extStride) - DARK.extOffset, cy = (c % DARK.extStride) - DARK.extOffset;
  return inExt(cx, cy) && darkId(cx, cy, slot) === id ? [cx, cy, slot] : null;
}
/** Grid cell of a dark system id, or null when the id does not decode to a cell. */
export function darkCell(id: number): [number, number] | null { const s = darkSlot(id); return s ? [s[0], s[1]] : null; }

/** Whether a map point lies inside the galaxy of the current size. */
function inGalaxy(x: number, y: number): boolean {
  if (isScaled(galaxySize())) return sectorAtPoint(x, y) >= 0;
  return (x / 1250) ** 2 + (y / 1030) ** 2 <= 1;   // the 180 galaxy: a disc of radius ~1150 squashed by 0.82 (galaxy.ts)
}
/** Whether any lane system stands closer than DARK.minSeparation to (x, y). Scaled galaxies read the sector layouts (the systems'
 *  positions without building the sectors: names, owners and lanes are not needed for a distance). */
function laneTooClose(x: number, y: number): boolean {
  const m2 = DARK.minSeparation ** 2;
  if (!isScaled(galaxySize())) { const g = galaxy(); for (let i = 0; i < g.length; i++) if ((g[i].x - x) ** 2 + (g[i].y - y) ** 2 < m2) return true; return false; }
  const si = sectorAtPoint(x, y); if (si < 0) return false;
  for (const s of [si, ...neighbourSectors(si)]) { const l = layoutOf(s); for (let i = 0; i < SECTOR_SYSTEMS; i++) if ((l.x[i] - x) ** 2 + (l.y[i] - y) ** 2 < m2) return true; }
  return false;
}

const cache = new Map<number, Sys | null>();
let cacheKey = '';
const CACHE = 4096;
function reset(): void { const k = `${galaxySize()}`; if (k !== cacheKey) { cache.clear(); cacheKey = k; } }

/** The dark system with this id, or undefined when its slot is empty or outside the galaxy. */
export function darkSystem(id: number): Sys | undefined {
  const c = darkSlot(id); if (!c) return undefined;
  reset();
  const hit = cache.get(id); if (hit !== undefined) return hit ?? undefined;
  const made = build(id, c[0], c[1], c[2]); cache.set(id, made); if (cache.size > CACHE) cache.delete(cache.keys().next().value!);
  return made ?? undefined;
}
/** Whether a cell's slots are already generated (a map redraw draws those for free; generating a cell is the costly part). */
export function darkCellCached(cx: number, cy: number): boolean {
  reset();
  for (let s = 0; s < DARK.perCell; s++) { const id = darkId(cx, cy, s); if (id >= 0 && !cache.has(id)) return false; }
  return true;
}

/** Where slot `slot` of a cell would put its star (before the galaxy and separation checks), from the slot's own stream. */
function draw(cx: number, cy: number, slot: number): { r: RNG; x: number; y: number } | null {
  // slot 0 is the original stream, so a save's dark systems keep their place, name and star
  const r = new RNG(`${GALAXY_SEED}|${galaxySize()}|dark|${cx}|${cy}${slot ? `|${slot}` : ''}`);
  if (!r.chance(DARK.chance)) return null;
  return { r, x: (cx + r.range(0.12, 0.88)) * DARK.cell, y: (cy + r.range(0.12, 0.88)) * DARK.cell };
}

function build(id: number, cx: number, cy: number, slot: number): Sys | null {
  const d = draw(cx, cy, slot); if (!d) return null;
  const { r, x, y } = d;
  if (!inGalaxy(x, y)) return null;
  // two stars of a cell keep the same distance from each other as from a lane system (stars of neighbouring cells are at least 0.24 cells apart)
  for (let s = 0; s < slot; s++) { const o = darkSystem(darkId(cx, cy, s)); if (o && (o.x - x) ** 2 + (o.y - y) ** 2 < DARK.minSeparation ** 2) return null; }
  if (laneTooClose(x, y)) return null;
  const st = weighted(r, STARS);
  const name = `${makeName(r)} ${r.pick(DARK.suffix)}`;
  return {
    id, name, x, y, faction: 'none', links: [], minors: [], seed: r.int(1, 2 ** 30), danger: r.range(DARK.danger[0], DARK.danger[1]), tech: 0, dark: true,
    star: { cls: st.cls, color: st.color, radius: st.radius * r.range(0.85, 1.15), heat: st.heat },
  };
}

/** Ids of dark systems in the cells overlapping a map rectangle, in cell order. With `budget`, at most that many cells not generated
 *  yet are generated, and only those `canBuild` allows (the rest are skipped and `out.more` is set), so a map redraw does bounded work. */
export function darkSystemsInRect(x0: number, y0: number, x1: number, y1: number, budget = Infinity, out: { ids: number[]; more: boolean } = { ids: [], more: false }, canBuild?: (cx: number, cy: number) => boolean): { ids: number[]; more: boolean } {
  out.ids.length = 0; out.more = false; let fresh = 0;
  const c0 = Math.floor(x0 / DARK.cell), c1 = Math.floor(x1 / DARK.cell), d0 = Math.floor(y0 / DARK.cell), d1 = Math.floor(y1 / DARK.cell);
  for (let cx = c0; cx <= c1; cx++) for (let cy = d0; cy <= d1; cy++) {
    if (!inExt(cx, cy)) continue;
    if (!darkCellCached(cx, cy)) {
      if (fresh >= budget || (canBuild && !canBuild(cx, cy))) { out.more = true; continue; }
      fresh++;
    }
    for (let s = 0; s < DARK.perCell; s++) { const id = darkId(cx, cy, s); if (id >= 0 && darkSystem(id)) out.ids.push(id); }
  }
  return out;
}

/** Ids of dark systems within `radiusLy` of a map point, nearest first. */
export function darkSystemsNear(x: number, y: number, radiusLy: number): number[] {
  const ru = radiusLy / LY.perUnit, out: { id: number; d: number }[] = [];
  for (const id of darkSystemsInRect(x - ru, y - ru, x + ru, y + ru).ids) {
    const s = darkSystem(id)!, d = Math.hypot(s.x - x, s.y - y); if (d <= ru) out.push({ id, d });
  }
  return out.sort((a, b) => a.d - b.d || a.id - b.id).map(o => o.id);
}

/** True for any id that names a system in the current galaxy: a lane system, or a dark one that exists. */
export function systemExists(id: number): boolean {
  if (!Number.isInteger(id) || id < 0) return false;
  return isDarkId(id) ? !!darkSystem(id) : id < galaxy().length;
}
/** A seed for anything about a dark system that should not move when the galaxy size changes elsewhere. */
export const darkSeed = (id: number): number => hashStr(`dark|${GALAXY_SEED}|${id}`);
/** The sector whose summary mood (prices, traffic, front) a system follows: a lane system's own, or for a dark system the sector it lies in. */
export function moodSector(id: number): number {
  if (!isDarkId(id)) return sectorOf(id);
  const s = darkSystem(id); return s ? Math.max(0, sectorAtPoint(s.x, s.y)) : 0;
}
