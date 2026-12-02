// ISL-64: a ship that has arrived at a dark system can do everything it can anywhere else: the arena runs, sites list, missions board,
// the world ticks, saves round-trip. Both in-system layouts, every galaxy size.
import { afterEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { newPlayer, P } from '../../src/sim/game/state';
import { LEGACY_SIZE, setGalaxySize, GALAXY_SIZES, homeSystemId } from '../../src/sim/game/galaxyScale';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { allSites, galaxy, systemDetail, route } from '../../src/sim/game/galaxy';
import { darkSystemsNear } from '../../src/sim/game/darkSystems';
import { offers } from '../../src/sim/game/missions';
import { syncWorld } from '../../src/sim/game/worldTick';
import { advanceGameDays } from '../../src/sim/clock';
import { migrateSave } from '../../src/save/migrate';
import { setLayout } from '../../src/sim/game/layout';
import { securityOf } from '../../src/sim/game/security';
import { systemOwner } from '../../src/sim/game/war';
import { undisturbedPrice, stock } from '../../src/sim/game/galaxy';
import { campaignArrive, campaignExpedition } from '../../src/sim/game/campaign';

afterEach(() => { setGalaxySize(LEGACY_SIZE); setLayout('legacy'); });

for (const size of GALAXY_SIZES) for (const layout of ['legacy', 'real'] as const) {
  describe(`dark system at ${size} systems, ${layout} layout`, () => {
    it('loads, simulates, lists sites, offers and prices, ticks days and saves', () => {
      setGalaxySize(size); newPlayer('Dark', 0, layout);
      const at = galaxy()[homeSystemId()], id = darkSystemsNear(at.x, at.y, 80)[0]; expect(id).toBeGreaterThan(0);
      P.sys = id; P.pos = null; delete P.frame; P.visited.push(id);
      const det = systemDetail(id); expect(det.bodies.length).toBeGreaterThan(0);
      const a = new Arena(DEFAULT_BUDGETS); a.load(id, homeSystemId());
      for (let i = 0; i < 120; i++) a.step(1 / 60);
      expect(a.det.sys.id).toBe(id); expect(a.jumpLimit()).toBeGreaterThan(0);
      expect(a.nextHop()).toBe(-1); // no lanes: the lane jump drive has nowhere to go
      for (const s of allSites(id)) { for (const c of stock(s)) expect(undisturbedPrice(s, c, 5)).toBeGreaterThan(0); if (s.services.includes('missions')) void offers(s); }
      expect(securityOf(id)).toBeLessThan(0.5); expect(systemOwner(id)).toBe('none');
      expect(route(id, 0)).toEqual([]);
      campaignArrive; campaignExpedition(id);
      advanceGameDays(20); syncWorld();
      const back = migrateSave(JSON.parse(JSON.stringify(P)))!; expect(back.sys).toBe(id);
    });
  });
}
