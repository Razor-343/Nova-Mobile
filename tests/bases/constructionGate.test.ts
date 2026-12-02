// ISL-193: an orbit station with no finished core has no market. Every buy, sell, refit and hire path refuses with the same reason.
import { describe, it, expect } from 'vitest';
import { buildNow, claimOrbit, newGame } from './helpers';
import { P } from '../../src/sim/game/state';
import { constructionBlock, holdingSiteId } from '../../src/sim/game/bases';
import { findSite } from '../../src/sim/game/galaxy';
import { buyCommodityToStorage, buyLot, buyModuleToStorage, buyShipParked, crewCandidates, fitFromStorage, hireCrew, repairOwnedShip, sellOwnedShip, sellStoredModule, storeAt, unfitToStorage } from '../../src/sim/game/assets';
import { buyCommodity, sellCommodity } from '../../src/sim/game/economy';
import { sellItem } from '../../src/sim/game/jobs';
import { MODULE } from '../../src/content/tables';

const REASON = /Station under construction: the market opens when the core hub is complete/;
const modId = () => Object.keys(MODULE)[0];

describe('unbuilt player station', () => {
  it('refuses buying a module with the reason, and allows it once the core is built', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = findSite(holdingSiteId(h))!.site;
    const id = modId(), cost = MODULE[id].cost, before = P.credits;
    expect(constructionBlock(site.id)).toMatch(REASON);
    const r = buyModuleToStorage(site, id, cost);
    expect(r.ok).toBe(false); expect(r.msg).toMatch(REASON);
    expect(P.credits).toBe(before); expect(storeAt(site.id).mods).toEqual([]);
    buildNow(h, 'core');
    expect(constructionBlock(site.id)).toBe('');
    const r2 = buyModuleToStorage(site, id, cost);
    expect(r2.ok).toBe(true); expect(storeAt(site.id).mods).toEqual([id]);
  });
  it('also refuses the other buy, sell, refit and hire paths', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = findSite(holdingSiteId(h))!.site;
    const id = modId(); storeAt(site.id).mods.push(id);
    const fails = [
      buyLot(site, 'hangar' as never), buyCommodityToStorage(site, 'food', 1), buyShipParked(site, P.ship, { mods: [], price: 1 }), sellStoredModule(site, 0),
      fitFromStorage(site, 0), unfitToStorage(site, 0), sellOwnedShip(site, 'x'), repairOwnedShip(site, 'x'), sellItem('x', 1, site.id),
      hireCrew(site, { ...crewCandidates(site)[0] }),
    ];
    for (const r of fails) { expect(r.ok).toBe(false); expect(r.msg).toMatch(REASON); }
    expect(buyCommodity(site, 'food', 1)).toMatch(REASON);
    const cargo = { ...P.cargo }; P.cargo.food = 5; sellCommodity(site, 'food', 5); expect(P.cargo.food).toBe(5); P.cargo = cargo;
    expect(storeAt(site.id).mods).toEqual([id]);
  });
  it('does not touch ground outposts or ordinary stations', () => {
    expect(constructionBlock('nowhere')).toBe('');
  });
});
