// Galaxy route finding and jump rules.
import { galaxy } from './galaxy';

/** First system to jump to on the way from `from` to `to`, or -1 when there is no route or nothing to do. */
export function nextHop(from: number, to: number | null): number {
  if (to === null || to === from) return -1;
  const g = galaxy();
  if (g[from].links.includes(to)) return to;
  const prev = new Map<number, number>([[from, -1]]); const q = [from];
  while (q.length) { const c = q.shift()!; if (c === to) break; for (const l of g[c].links) if (!prev.has(l)) { prev.set(l, c); q.push(l); } }
  let c = to; if (!prev.has(c)) return -1;
  while (prev.get(c) !== from) c = prev.get(c)!;
  return c;
}

/** Distance from the star beyond which the jump drive can spool. */
export const jumpLimitFor = (starRadius: number) => starRadius * 2 + 3200;
