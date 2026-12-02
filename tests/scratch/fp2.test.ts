import { it } from 'vitest';
import { hashStr } from '../../src/core/util';
import { galaxy, route } from '../../src/sim/game/galaxy';
import { setGalaxySize, sectorCount, sectorSummary, sectorName, regionCount, regionSummary, regionName, homeSystemId } from '../../src/sim/game/galaxyScale';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
function fp(links: boolean): string { const g = galaxy(); const rows: unknown[] = []; for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push(links ? [x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.links, x.minors, x.seed, x.danger, x.tech, x.capital ?? 0, x.star] : [x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.minors, x.seed, x.tech, x.capital ?? 0, x.star]); } return String(hashStr(JSON.stringify(rows))); }
it('fp2', () => {
  for (const size of [600, 2000, 10000]) {
    setGalaxySize(size); const sums: unknown[] = [];
    for (let s = 0; s < sectorCount(); s++) sums.push(sectorSummary(s, 40), sectorName(s));
    for (let r = 0; r < regionCount(); r++) sums.push(regionSummary(r, 40), regionName(r));
    const routes = [[0, size - 1], [homeSystemId(), size / 2], [5, size - 7]].map(([a, b]) => route(a, b));
    console.log('FP2', size, JSON.stringify([fp(false), fp(true), String(hashStr(JSON.stringify(sums))), homeSystemId(), String(hashStr(JSON.stringify(routes)))]));
  }
});
