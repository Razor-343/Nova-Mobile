// ISL-193: an orbit station with no finished core has no market. Every buy, sell, refit and hire path refuses with the same reason.
import { describe, it, expect } from 'vitest';
import { advance, buildNow, claimOrbit, newGame } from './helpers';
import { P } from '../../src/sim/game/state';
import { constructionBlock, holdingSiteId } from '../../src/sim/game/bases';
import { findSite } from '../../src/sim/game/galaxy';
import { buyCommodityToStorage, buyLot, buyModuleToStorage, buyShipParked, crewCandidates, fitFromStorage, hireCrew, repairOwnedShip, sellOwnedShip, sellStoredModule, storeAt, unfitToStorage } from '../../src/sim/game/assets';
import { buyCommodity, sellCommodity } from '../../src/sim/game/economy';
import { sellItem } from '../../src/sim/game/jobs';
import { MODULE } from '../../src/content/tables';
import { storageCapOf, stashCargo, lotBlock, OWN_STATION_LOTS } from '../../src/sim/game/assets';
import { migrateSave } from '../../src/save/migrate';
import { orderModule } from '../../src/sim/game/bases';
import { BASE_MODULE } from '../../src/content/data/bases';
import { PROPERTY } from '../../src/content/data/volumes';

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
      buyCommodityToStorage(site, 'food', 1), buyShipParked(site, P.ship, { mods: [], price: 1 }), sellStoredModule(site, 0),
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
  it('has no storage until the core is built, but still takes construction materials', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = findSite(holdingSiteId(h))!.site;
    expect(storageCapOf(site.id)).toBe(0);
    P.cargo.food = 5; const r = stashCargo(site, 'food', 5);
    expect(r.ok).toBe(false); expect(r.msg).toMatch(REASON); expect(P.cargo.food).toBe(5); expect(storeAt(site.id).cargo.food).toBeUndefined();
    expect(orderModule(h, 'core').ok).toBe(true);
    for (const k in BASE_MODULE.core.materials) {
      P.cargo[k] = 1e6; const d = stashCargo(site, k, 1e6); // over-delivering is capped at what the build needs
      expect(d.ok).toBe(true); expect(storeAt(site.id).cargo[k]).toBe(BASE_MODULE.core.materials[k]);
    }
    advance(BASE_MODULE.core.days + 1); // the delivered materials finish the ordered core
    expect(storageCapOf(site.id)).toBeGreaterThan(1000);
  });
  it('never sells property at an owned station, even after the core is built', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = findSite(holdingSiteId(h))!.site;
    buildNow(h, 'core');
    expect(lotBlock(site, 'hangar' as never)).toBe(OWN_STATION_LOTS);
    const before = P.credits, r = buyLot(site, 'hangar' as never);
    expect(r.ok).toBe(false); expect(r.msg).toBe(OWN_STATION_LOTS); expect(P.credits).toBe(before); expect(storeAt(site.id).lots).toEqual([]);
  });
  it('removes lots bought at an owned station on load and refunds the price paid once', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = findSite(holdingSiteId(h))!.site;
    const kinds = Object.keys(PROPERTY);
    storeAt(site.id).lots.push({ id: 'l1', kind: kinds[0] as never, m3: 100, paid: 15000 }, { id: 'l2', kind: kinds[1] as never, m3: 100, paid: 75000 });
    P.credits = 1000;
    const saved = JSON.parse(JSON.stringify(P));
    const p = migrateSave(saved)!;
    expect(p.assets.storage[site.id].lots).toEqual([]); expect(p.credits).toBe(91000);
    const again = migrateSave(JSON.parse(JSON.stringify(p)))!; expect(again.credits).toBe(91000);
  });
});
