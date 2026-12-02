import { it } from 'vitest';
import { systemDetail } from '../../src/sim/game/galaxy';
import { setGalaxySize, homeSystemId, SECTOR_SYSTEMS, routeScaled, sectorRoute, sectorOf, cellAt, sectorGrid } from '../../src/sim/game/galaxyScale';
import { newPlayer, P } from '../../src/sim/game/state';
import { advanceGameDays } from '../../src/sim/clock';
import { syncWorld } from '../../src/sim/game/worldTick';
import { claimants, applyWarEffort } from '../../src/sim/game/war';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
it('soak', () => {
  setGalaxySize(1_000_000); const home = homeSystemId(); newPlayer('Long', home); P.lastTick = 1;
  const { gw, gh } = sectorGrid(); let far = -1; for (let k = 0; far < 0; k++) far = cellAt(Math.floor(gw * 0.5) + k, Math.floor(gh / 2));
  const path = routeScaled(home, far * SECTOR_SYSTEMS + 5).slice(0, 80); let j = 0; const t0 = performance.now(); let tr = 0, tw = 0, td = 0;
  for (const hop of path) { P.sys = hop; let t = performance.now(); systemDetail(hop); td += performance.now() - t; j++; t = performance.now(); if (j % 4 === 0) { advanceGameDays(1); syncWorld(); } tw += performance.now() - t; t = performance.now(); const cl = claimants(hop); if (cl && cl.length > 1) applyWarEffort(hop, cl[1], 10); tr += performance.now() - t; }
  console.log('SOAK', path.length, 'total', (performance.now() - t0).toFixed(0), 'detail', td.toFixed(0), 'sync', tw.toFixed(0), 'war', tr.toFixed(0));
  void sectorRoute; void sectorOf;
}, 600000);
