// Weighted tables and distinct sampling for generators.
import type { RNG } from '../../core/util';

export interface Weighted { w: number; }

/** One entry drawn with probability proportional to `weight(entry)` (default `.w`). Entries with weight <= 0 are never drawn. */
export function pickWeighted<T>(r: RNG, items: readonly T[], weight: (t: T) => number = t => (t as unknown as Weighted).w): T {
  let total = 0;
  for (const t of items) total += Math.max(0, weight(t));
  if (!(total > 0)) throw new Error('pickWeighted: no entry has a positive weight');
  let x = r.next() * total;
  for (const t of items) { const w = Math.max(0, weight(t)); if (w <= 0) continue; if ((x -= w) < 0) return t; }
  return items[items.length - 1];
}

/** `n` distinct entries drawn without replacement, weighted. Returns fewer when the table runs out of positive weights. */
export function sampleDistinct<T>(r: RNG, items: readonly T[], n: number, weight: (t: T) => number = t => (t as unknown as Weighted).w): T[] {
  const pool = items.filter(t => weight(t) > 0); const out: T[] = [];
  while (out.length < n && pool.length) { const t = pickWeighted(r, pool, weight); out.push(t); pool.splice(pool.indexOf(t), 1); }
  return out;
}
