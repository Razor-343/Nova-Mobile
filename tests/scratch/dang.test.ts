import { it } from 'vitest';
import { galaxy } from '../../src/sim/game/galaxy';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
it('dang', () => {
  const g = galaxy().slice(0, 180); let m = 0, hi = 0; for (const s of g) { m += s.danger; if (s.danger >= 0.8) hi++; }
  console.log('DANG mean', (m / 180).toFixed(3), 'hi', hi);
});
