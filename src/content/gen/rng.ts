// Generator framework (ISL-144, Addendum E5): seeded streams keyed by hierarchy path. Pure: no sim or UI imports.
// A stream is derived from (galaxy seed, a key made of path parts), so adding or removing another generator's draws
// never shifts this one's, and the same inputs give the same output on every machine.

import { RNG, hashStr } from '../../core/util';

/** Where in the galaxy a generator runs: galaxy -> sector -> system -> body -> site (each level optional below the galaxy). */
export interface GenPath { sector?: number; system?: number; body?: string; site?: string; }

/** Stable text key of a path, e.g. `s12/y1234/b1234:3/t1234:3:1`. Used for stream keys and cache keys. */
export function pathKey(p: GenPath): string {
  return [p.sector !== undefined ? `s${p.sector}` : '', p.system !== undefined ? `y${p.system}` : '', p.body ? `b${p.body}` : '', p.site ? `t${p.site}` : ''].filter(Boolean).join('/') || 'galaxy';
}

/** The seeded stream for (galaxy seed, parts...). Parts may be strings or numbers; order matters. */
export function genStream(seed: number, ...parts: (string | number)[]): RNG {
  return new RNG(hashStr(`${seed >>> 0}|${parts.join('|')}`));
}

/** 32-bit hash of the parts, for ids and signatures (not for secrets). */
export function hashParts(...parts: (string | number)[]): number { return hashStr(parts.join('|')); }
/** Short base-36 id of the parts. */
export function idOf(...parts: (string | number)[]): string { return hashParts(...parts).toString(36); }
