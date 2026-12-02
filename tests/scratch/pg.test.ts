import { it } from 'vitest';
import { primaryStar, realSystem } from '../../src/sim/game/systemGen';
import { populationAt, gateCount, giantFactor } from '../../src/sim/game/formation';
it('pg', () => {
  for (const w of [{ rKpc: 8.2, arm: 0.5, core: 0 }, { rKpc: 8.2, arm: 0, core: 0 }, { rKpc: 8.2, arm: 1, core: 0 }, { rKpc: 3, arm: 0.5, core: 0.5 }, { rKpc: 13, arm: 0.2, core: 0 }]) {
    let g = 0, n = 20000, gsum = 0, gs = 0, young = 0, feh = 0, bin = 0, giants = 0; const cls: Record<string, number> = {}; const gc: Record<number, number> = {}; const comp: Record<string, number> = {};
    for (let i = 1; i <= n; i++) { const seed = i * 7919; const pop = { ...populationAt(seed, w) }; delete pop.gated; const s = primaryStar(seed, '', pop); const c = gateCount(s, seed); if (c > 0) { g++; gsum += c; } gc[c] = (gc[c] ?? 0) + 1; const k = s.kind === 'main' ? s.spec : s.kind; cls[k] = (cls[k] ?? 0) + 1; comp[pop.comp] = (comp[pop.comp] ?? 0) + 1; if (pop.young) young++; feh += pop.feh;
      if (i <= 3000) { const rs = realSystem({ id: i, seed, name: 'x', pop }); if (rs.binary) bin++; if (rs.bodies.some(b => b.kind === 'planet' && (b as any).type?.includes?.('gas'))) giants++; } }
    const pct = (o: Record<string, number>) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +(100 * v / n).toFixed(2)])));
    console.log('PG', JSON.stringify(w), 'gated%', (100 * g / n).toFixed(1), 'meanGates', (gsum / g).toFixed(2), 'young%', (100 * young / n).toFixed(2), 'feh', (feh / n).toFixed(2), 'bin%(3k)', (100 * bin / 3000).toFixed(1), 'cls', pct(cls), 'gc', pct(gc), 'comp', pct(comp));
  }
  console.log('GF', [-1, -0.5, 0, 0.3].map(f => giantFactor(f).toFixed(2)).join(' '));
});
