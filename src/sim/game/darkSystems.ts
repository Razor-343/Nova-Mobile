// Dark systems (ISL-64, Addendum C3): stars that no jump lane reaches. Unclaimed, richer in ore and more dangerous than a
// lane system, they are the game's frontier. A pure function of (galaxy seed, galaxy size, cell): nothing is stored in a save
// except the ids a pilot has visited or charted. Ids start at DARK.idBase, far above any lane system id, and name their
// own grid cell, so `galaxy()[id]` can generate one without a registry (galaxy.ts routes ids >= idBase here).
//
// Multiplayer-readiness (D5): world content, deterministic from the seed; ids are stable and structural.
import { RNG, hashStr, makeName } from '../../core/util';
import { GALAXY_SEED } from '../../content/tables';
import { DARK, LY } from '../../content/data/interstellar';
import { STARS, weighted, galaxy } from './galaxy';
import type { Sys } from './galaxy';
import { galaxySize, isScaled, neighbourSectors, sectorAtPoint, sectorOf, sectorSystems } from './galaxyScale';

export const isDarkId = (id: number): boolean => Number.isInteger(id) && id >= DARK.idBase;
const cellId = (cx: number, cy: number): number => DARK.idBase + (cx + DARK.idOffset) * DARK.idStride + (cy + DARK.idOffset);
/** Grid cell of a dark system id, or null when the id does not decode to a cell. */
export function darkCell(id: number): [number, number] | null {
  if (!isDarkId(id)) return null;
  const n = id - DARK.idBase, cx = Math.floor(n / DARK.idStride) - DARK.idOffset, cy = (n % DARK.idStride) - DARK.idOffset;
  return Math.abs(cx) <= DARK.idOffset && Math.abs(cy) <= DARK.idOffset ? [cx, cy] : null;
}

/** Whether a map point lies inside the galaxy of the current size. */
function inGalaxy(x: number, y: number): boolean {
  if (isScaled(galaxySize())) return sectorAtPoint(x, y) >= 0;
  return (x / 1250) ** 2 + (y / 1030) ** 2 <= 1;   // the 180 galaxy: a disc of radius ~1150 squashed by 0.82 (galaxy.ts)
}
/** Lane systems that could stand within `r` map units of (x, y). */
function laneNear(x: number, y: number): Sys[] {
  if (!isScaled(galaxySize())) { const g = galaxy(), out: Sys[] = []; for (let i = 0; i < g.length; i++) out.push(g[i]); return out; }
  const si = sectorAtPoint(x, y); if (si < 0) return [];
  return [si, ...neighbourSectors(si)].flatMap(sectorSystems);
}

const cache = new Map<number, Sys | null>();
let cacheKey = '';
function reset(): void { const k = `${galaxySize()}`; if (k !== cacheKey) { cache.clear(); cacheKey = k; } }

/** The dark system in a cell, or undefined when the cell is empty or outside the galaxy. */
export function darkSystem(id: number): Sys | undefined {
  const c = darkCell(id); if (!c) return undefined;
  reset();
  const hit = cache.get(id); if (hit !== undefined) return hit ?? undefined;
  const made = build(id, c[0], c[1]); cache.set(id, made); if (cache.size > 400) cache.delete(cache.keys().next().value!);
  return made ?? undefined;
}

function build(id: number, cx: number, cy: number): Sys | null {
  const r = new RNG(`${GALAXY_SEED}|${galaxySize()}|dark|${cx}|${cy}`);
  if (!r.chance(DARK.chance)) return null;
  const x = (cx + r.range(0.12, 0.88)) * DARK.cell, y = (cy + r.range(0.12, 0.88)) * DARK.cell;
  if (!inGalaxy(x, y)) return null;
  for (const s of laneNear(x, y)) if ((s.x - x) ** 2 + (s.y - y) ** 2 < DARK.minSeparation ** 2) return null;
  const st = weighted(r, STARS);
  const name = `${makeName(r)} ${r.pick(DARK.suffix)}`;
  return {
    id, name, x, y, faction: 'none', links: [], minors: [], seed: r.int(1, 2 ** 30), danger: r.range(DARK.danger[0], DARK.danger[1]), tech: 0, dark: true,
    star: { cls: st.cls, color: st.color, radius: st.radius * r.range(0.85, 1.15), heat: st.heat },
  };
}

/** Ids of dark systems whose cells lie within `radiusLy` of a map point, nearest first. */
export function darkSystemsNear(x: number, y: number, radiusLy: number): number[] {
  const ru = radiusLy / LY.perUnit, c0 = Math.floor((x - ru) / DARK.cell), c1 = Math.floor((x + ru) / DARK.cell);
  const d0 = Math.floor((y - ru) / DARK.cell), d1 = Math.floor((y + ru) / DARK.cell);
  const out: { id: number; d: number }[] = [];
  for (let cx = c0; cx <= c1; cx++) for (let cy = d0; cy <= d1; cy++) {
    if (Math.abs(cx) > DARK.idOffset || Math.abs(cy) > DARK.idOffset) continue;
    const id = cellId(cx, cy), s = darkSystem(id); if (!s) continue;
    const d = Math.hypot(s.x - x, s.y - y); if (d <= ru) out.push({ id, d });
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
