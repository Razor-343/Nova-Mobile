import { it } from 'vitest';
import { runStrategy, wealthAt } from '../../scripts/balance-sim';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
it('avg', () => {
  const s = process.env.S as any;
  for (const seed of [1, 2, 3, 4]) { const r = runStrategy(s, 30, seed); console.log('RES', s, seed, [2, 6, 15, 30].map(h => Math.round(wealthAt(r, h) / 1000)).join(' ')); }
}, 900000);
