import { it } from 'vitest';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setGalaxySize, homeSystemId, sectorOf, SECTOR_SYSTEMS, linksOf, sectorSystems, neighbourSectors, layoutOf } from '../../src/sim/game/galaxyScale';
import { primaryStar } from '../../src/sim/game/systemGen';
import { populationOf } from '../../src/sim/game/galaxyScale';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
const T = (l: string, f: () => void) => { const t = performance.now(); f(); console.log('PROF', l, (performance.now() - t).toFixed(1), 'ms'); };
it('prof', () => {
  setGalaxySize(1_000_000); const h = homeSystemId(); const si = sectorOf(h);
  const far = neighbourSectors(si, false)[0] + 7; // nearby
  const ns = neighbourSectors(neighbourSectors(si, false)[0], false);
  const s2 = ns.find(x => x !== si)!;
  T('layout', () => layoutOf(s2));
  T('100 primaries', () => { const l = layoutOf(s2); for (let i = 0; i < 100; i++) primaryStar(l.seed[i], '', populationOf(l.x[i], l.y[i], l.seed[i])); });
  T('100 primaries again', () => { const l = layoutOf(s2); for (let i = 0; i < 100; i++) primaryStar(l.seed[i], '', populationOf(l.x[i], l.y[i], l.seed[i])); });
  T('linksOf one', () => linksOf(s2 * SECTOR_SYSTEMS + 3));
  T('sectorSystems', () => sectorSystems(s2));
  T('systemDetail', () => systemDetail(s2 * SECTOR_SYSTEMS + 3));
  T('systemDetail 2', () => systemDetail(s2 * SECTOR_SYSTEMS + 4));
  const s3 = neighbourSectors(s2, false).find(x => x !== si && !neighbourSectors(si).includes(x))!;
  T('linksOf fresh', () => linksOf(s3 * SECTOR_SYSTEMS + 3));
  T('sectorSystems fresh', () => sectorSystems(s3));
  T('systemDetail fresh', () => systemDetail(s3 * SECTOR_SYSTEMS + 3));
  void far; void galaxy;
}, 200000);
