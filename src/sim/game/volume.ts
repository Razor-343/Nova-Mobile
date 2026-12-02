// Real volumes (ISL-148, Addendum E7). Everything stored takes cubic metres; the figures and their sources are content/data/volumes.ts
// and docs/research/storage-volumes.md. Pure functions of content, so a server can compute the same numbers (Addendum D).
import { COMMODITY, MODULE, SHIP } from '../../content/tables';
import { COMMODITY_DENSITY, JOB_ITEM_M3, FAMILY_DENSITY, MIN_ITEM_M3, SHIP_BERTH_M3, SLOT_DENSITY } from '../../content/data/volumes';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** m3 taken by one tonne of a commodity. */
export function commodityM3(id: string): number {
  const d = COMMODITY_DENSITY[id]; return d ? round2(1000 / d) : 1;
}
/** m3 taken by one installed or stored module: its mass over its slot's (or family's) density. */
export function moduleM3(id: string): number {
  const m = MODULE[id]; if (!m) return MIN_ITEM_M3;
  const d = FAMILY_DENSITY[m.fam] ?? SLOT_DENSITY[m.slot] ?? 600;
  return Math.max(MIN_ITEM_M3, round2((m.mass * 1000) / d));
}
/** m3 taken by one fabricated job item (repair parts, kits, packs). */
export function jobItemM3(id: string): number { return JOB_ITEM_M3[id] ?? MIN_ITEM_M3; }
/** m3 of hangar floor a parked ship takes. */
export function shipM3(id: string): number { const s = SHIP[id]; return s ? SHIP_BERTH_M3[s.sizeClass] ?? SHIP_BERTH_M3[6] : SHIP_BERTH_M3[1]; }

/** Volume of `qty` tonnes of a commodity. */
export const cargoM3 = (cargo: Record<string, number>): number => { let n = 0; for (const k in cargo) if (COMMODITY[k]) n += cargo[k] * commodityM3(k); return n; };
export const modulesM3 = (mods: readonly string[]): number => mods.reduce((n, m) => n + moduleM3(m), 0);

// ------------------------------------------------------------------ item keys (for stack placements, E-D1 / E8)

export type ItemKey = `c:${string}` | `m:${string}` | `s:${string}` | `j:${string}`;
export const cargoKey = (id: string): ItemKey => `c:${id}`;
export const moduleKey = (id: string): ItemKey => `m:${id}`;
export const shipKey = (id: string): ItemKey => `s:${id}`;
export const jobItemKey = (id: string): ItemKey => `j:${id}`;
