import { it } from 'vitest';
import { runStrategy, wealthAt } from '../../scripts/balance-sim';
import { BALANCE, DEPTH } from '../../src/content/data/world';
import { ECON_SPREAD } from '../../src/content/data/commodities';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
it('sweep', () => {
  if (process.env.DOCK) BALANCE.dockDays = Number(process.env.DOCK);
  if (process.env.SO) ECON_SPREAD.out = Number(process.env.SO);
  if (process.env.SI) ECON_SPREAD.in = Number(process.env.SI);
  if (process.env.HL) (DEPTH as any).halfLife = Number(process.env.HL);
  for (const s of (process.env.STRATS ?? 'trader').split(',') as any[]) {
    const r = runStrategy(s, 30, 1);
    console.log('RES', process.env.JD, process.env.DOCK ?? '-', process.env.HL ?? '-', process.env.SO ?? '-', process.env.SI ?? '-', process.env.WT ?? '-', s, [1, 2, 3, 6, 15, 30].map(h => Math.round(wealthAt(r, h) / 1000) + 'k').join(' '), r.ships.join('>'));
  }
}, 900000);
