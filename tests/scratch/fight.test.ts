import { it } from 'vitest';
import { runStrategy } from '../../scripts/balance-sim';
import '../world/helpers';
for (const f of [false, true]) it('fighter ' + f, () => {
  (globalThis as any).FORM = f;
  const r = runStrategy('fighter', 15);
  console.log('FORM', f, 'kills', r.kills, JSON.stringify(Object.fromEntries(Object.entries(r.ledger).map(([k, v]) => [k, Math.round(v / 1000)]))), 'w15', Math.round(r.samples[r.samples.length - 1].wealth / 1000));
}, 200000);
