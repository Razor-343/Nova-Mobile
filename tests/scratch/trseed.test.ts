import { it } from 'vitest';
import { runStrategy, wealthAt } from '../../scripts/balance-sim';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
it('trader seeds', () => {
  for (const seed of [1]) {
    const r = runStrategy('trader', 30, seed);
    console.log(seed, [2, 6, 15, 30].map(h => Math.round(wealthAt(r, h) / 1000) + 'k').join(' '), r.ships.join('>'));
  }
}, 600000);
