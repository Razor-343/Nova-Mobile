import { it } from 'vitest';
import { hashStr } from '../../src/core/util';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setGalaxySize } from '../../src/sim/game/galaxyScale';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
function fp(): string { const g = galaxy(); const rows: unknown[] = []; for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.minors, x.seed, x.tech, x.capital ?? 0, x.star]); } return String(hashStr(JSON.stringify(rows))); }
const dd = (ids: number[]) => String(hashStr(ids.map(i => JSON.stringify(systemDetail(i).bodies.map(b => [b.id, b.name, b.sites.map(q => q.name + q.services.join())]))).join('|')));
it('fp', async () => {
  let sf: any = null; try { sf = (await import('../../src/sim/game/formation')).setFormed; } catch { }
  for (const f of [false, true]) { sf?.(f); setGalaxySize(180); console.log('FP', f, fp(), dd([0, 7, 99, 179])); for (const n of [600, 10000]) { setGalaxySize(n); console.log('FP', n, f, fp()); } setGalaxySize(180); }
});
