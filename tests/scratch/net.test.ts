import { it } from 'vitest';
import { galaxy, isTrunkLink as isTrunk } from "../../src/sim/game/galaxy";
import { setGalaxySize, sectorSystems, homeSystemId, sectorOf, neighbourSectors, idLimit, isSector, SECTOR_SYSTEMS } from '../../src/sim/game/galaxyScale';
import { setFormed } from '../../src/sim/game/formation';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
function stats(label: string, ids: number[]) {
  const g = galaxy(); const deg: Record<number, number> = {}; let maxL = 0, maxT = 0, sym = true;
  for (const i of ids) { const s = g[i]; deg[s.links.length] = (deg[s.links.length] ?? 0) + 1; for (const l of s.links) { const d = Math.hypot(s.x - g[l].x, s.y - g[l].y); if (isTrunk(i, l)) maxT = Math.max(maxT, d); else maxL = Math.max(maxL, d); if (!g[l].links.includes(i)) sym = false; } }
  console.log(label, JSON.stringify(deg), 'maxLocal', maxL.toFixed(0), 'maxTrunk', maxT.toFixed(0), 'sym', sym);
}
for (const formed of [false, true]) it('net ' + formed, () => {
  setFormed(formed);
  setGalaxySize(180); let t = performance.now(); const g = galaxy(); console.log('180 gen ms', (performance.now() - t).toFixed(0));
  const ids = Array.from({ length: 180 }, (_, i) => i); stats('180', ids);
  const seen = new Set([0]); const q = [0]; while (q.length) { const c = q.pop()!; for (const l of g[c].links) if (!seen.has(l)) { seen.add(l); q.push(l); } } console.log('180 connected', seen.size);
  setGalaxySize(10000); t = performance.now(); void galaxy()[0]; console.log('10k sector0 ms', (performance.now() - t).toFixed(0));
  stats('10k', Array.from({ length: 10000 }, (_, i) => i));
  const g2 = galaxy(); const s2 = new Set([0]); const q2 = [0]; while (q2.length) { const c = q2.pop()!; for (const l of g2[c].links) if (!s2.has(l)) { s2.add(l); q2.push(l); } } console.log('10k connected', s2.size);
  setGalaxySize(1000000); t = performance.now(); const h = homeSystemId(); void galaxy()[h]; console.log('1M home ms', (performance.now() - t).toFixed(0));
  const si = sectorOf(h); const secs = [si, ...neighbourSectors(si)]; stats('1M near home', secs.flatMap(x => Array.from({ length: SECTOR_SYSTEMS }, (_, i) => x * SECTOR_SYSTEMS + i)));
  setGalaxySize(180);
});
