// Seeded station generator (ISL-53, addendum B2): a recipe per station type built from reusable parts (parts/stationParts.ts), shaped
// by the owning faction's design language and a seed. The mesh is deterministic in (type, faction, seed).
import { PartBuilder } from './hull';
import { RNG, hashStr } from '../core/util';
import { resolveStyle } from './factionStyle';
import * as S from './parts/stationParts';
import type { StationCtx } from './parts/stationParts';
import type * as THREE from 'three';

/** Station types the generator knows (the galaxy's station ids). The six B2 headline types come first. */
export const STATION_KINDS = ['tradehub', 'shipyard', 'refinery', 'military', 'pirate', 'research', 'habitat', 'fueldepot', 'miningstation'] as const;
export type StationKind = typeof STATION_KINDS[number];

export interface StationGeom { body: THREE.BufferGeometry; lights: THREE.BufferGeometry | null; /** Part tags in build order: the station's structural signature. */ tags: string[] }

export function stationGeometry(type: string, faction: string, radius: number, seed = 0): StationGeom {
  const { style } = resolveStyle(faction), r = new RNG(hashStr(`${type}|${faction}`) ^ (seed >>> 0));
  const pb = new PartBuilder(), c: StationCtx = { pb, R: radius, r, style, tags: [] };
  const arms = (lo: number, hi: number) => r.int(lo, hi);
  switch (type) {
    case 'tradehub': case 'trade':
      S.core(c); S.habRing(c, 0.85, 0, 0.09, 4); if (r.chance(0.5)) S.habRing(c, 0.55, 0.2, 0.07, 4, 2); S.dockArms(c, arms(3, 5), 1.15, -0.1); S.tower(c, 0.35); S.crest(c); break;
    case 'shipyard':
      S.core(c, 0.6); S.drydock(c); S.dockArms(c, arms(2, 4), 1.1, 0.35); S.tower(c, 0.4); if (r.chance(0.6)) S.solarWings(c); S.crest(c); break;
    case 'refinery':
      S.core(c, 0.5, 0.18); S.tankFarm(c, arms(5, 7), 0.6); S.smelterStacks(c, arms(2, 4)); S.dockArms(c, 2, 1.1, -0.3); S.crest(c); break;
    case 'military':
      S.core(c, 0.8, 0.26, 1); S.habRing(c, 0.8, 0, 0.12, 4, 1); S.turretNests(c, arms(4, 6)); S.dockArms(c, arms(2, 4), 1.2, 0, 1); S.crest(c); break;
    case 'pirate':
      S.rockCore(c, 0.7); S.scrapPlates(c, arms(4, 7)); S.habModules(c, arms(2, 4), 0.55); break;
    case 'research':
      S.core(c, 0.7); S.habRing(c, 0.5, -0.1, 0.06, 4); S.dishArray(c, arms(2, 3)); S.solarWings(c, 1.2); S.dockArms(c, 2, 0.95, -0.2); S.crest(c); break;
    case 'habitat':
      S.core(c, 0.7); S.habRing(c, 0.85, 0, 0.12, 6); S.habRing(c, 0.55, 0.2, 0.09, 6, 2); S.solarWings(c); S.dockArms(c, 2, 1, -0.3); S.crest(c); break;
    case 'fueldepot':
      S.core(c, 0.4, 0.14); S.tankFarm(c, arms(5, 8), 0.55, true); S.dockArms(c, arms(1, 2), 1, -0.25); S.crest(c); break;
    default: // miningstation and anything unknown: a rock with a refinery strapped on
      S.rockCore(c, 0.55); S.tankFarm(c, arms(3, 4), 0.8); S.smelterStacks(c, 2); S.dockArms(c, 2, 1, 0); break;
  }
  const { body, lights } = pb.build(1 / (radius * 0.9));
  return { body, lights, tags: c.tags };
}
