// The star of a galaxy system as the map, codex, lighting and heat read it, on either layout (ISL-63). The legacy layout
// keeps galaxy.ts's `Sys.star` untouched (its digest pins it); the real layout reads the physical primary systemGen.ts
// builds for the same seed, so the map label, the light and the heat all agree with the star you actually fly to.
import { Sys } from './galaxy';
import { isReal } from './layout';
import { Star, primaryStar } from './systemGen';
import { onFormedChange } from './formation';
import { populationOf } from './galaxyScale';

export interface StarView {
  /** Class shown on the map and the system panel. */
  cls: string;
  /** Light colour. */
  color: number;
  /** Heat on the legacy scale (yellow star 1.0): scales the sun light, the heat glow and hull heat damage. */
  heat: number;
  /** Codex key of the star's entry (content/campaign/codex.ts unlocks by the legacy class names). */
  codex: string;
}

/** Codex entry for a generated star: the nearest legacy class. */
function codexClass(s: Star): string {
  if (s.kind === 'giant') return 'Red giant';
  if (s.kind === 'whitedwarf') return 'White dwarf';
  if (s.kind === 'neutron') return 'Neutron star';
  if (s.kind === 'blackhole') return 'Black hole';
  switch (s.spec) {
    case 'M': return 'Red dwarf';
    case 'K': return 'Orange star';
    case 'G': case 'F': return 'Yellow star';
    case 'A': return 'White star';
    default: return 'Blue giant';
  }
}

/** Heat from luminosity on the legacy scale: the Sun reads 1.0, a red dwarf 0.6, an O star 1.9 (the legacy range). */
export const heatOf = (lumSun: number): number => Math.min(1.9, Math.max(0.6, 1 + 0.2 * Math.log10(Math.max(lumSun, 1e-9))));

const cache = new Map<string, StarView>();
/** Map browsing at 1,000,000 systems reads many stars: the cache is bounded (each entry is rebuilt from its seed on demand). */
const CACHE = 50_000;
onFormedChange(() => cache.clear());

/** The star of `sys` on the running layout. */
export function starOf(sys: Sys): StarView {
  if (!isReal()) return { cls: sys.star.cls, color: sys.star.color, heat: sys.star.heat, codex: sys.star.cls };
  const key = `${sys.seed}|${sys.dark ? 1 : 0}`;
  let v = cache.get(key);
  if (!v) {
    const s = primaryStar(sys.seed, sys.name, populationOf(sys.x, sys.y, sys.seed, !sys.dark));
    v = { cls: s.label, color: s.color, heat: heatOf(s.lum), codex: codexClass(s) };
    if (cache.size >= CACHE) cache.clear();
    cache.set(key, v);
  }
  return v;
}

/** Luminosity (Sun = 1) a legacy star's heat stands for: the inverse of heatOf. */
const lumOfHeat = (heat: number): number => 10 ** ((heat - 1) / 0.2);
/**
 * What the galaxy map draws for a star (ISL-141): its light colour and luminosity, from the system's seed and the legacy star the
 * sector layout rolled and its map position (a formed galaxy's population, ISL-145), without building the system. The same star `starOf`
 * reports for the lane system, on either layout.
 */
export function starLight(seed: number, legacy: Sys['star'], x: number, y: number): { color: number; lum: number } {
  if (!isReal()) return { color: legacy.color, lum: lumOfHeat(legacy.heat) };
  const s = primaryStar(seed, '', populationOf(x, y, seed)); return { color: s.color, lum: s.lum };
}
