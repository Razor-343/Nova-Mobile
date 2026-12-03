// ISL-149 (Addendum E7): container moves. Every drag and drop in the inventory windows is checked by moveItem/moveItems in the sim.
import { describe, it, expect } from 'vitest';
import './helpers';
import { docked } from './helpers';
import { P } from '../../src/sim/game/state';
import { buyLot, buyShipParked, parkedShipQuote, storageFree, storeAt } from '../../src/sim/game/assets';
import { SHIP } from '../../src/content/tables';
import { cargoKey, commodityM3, moduleKey } from '../../src/sim/game/volume';
import { containerCapacity, containerStacks, fitId, holdId, lotId, moveItem, moveItems, parseContainer, shipHoldId, storeId, wreckId, wreckLoot, resetWrecks } from '../../src/sim/game/containers';

const at = (site: ReturnType<typeof docked>) => ({ site });

describe('container ids', () => {
  it('round-trips and rejects junk', () => {
    expect(parseContainer(storeId('3:1'))).toEqual({ kind: 'store', site: '3:1' });
    expect(parseContainer(lotId('3:1', 'l2'))).toEqual({ kind: 'lot', site: '3:1', lot: 'l2' });
    expect(parseContainer('store|')).toBeNull(); expect(parseContainer('nope')).toBeNull();
  });
});

describe('hold <-> storage', () => {
  it('moves a whole stack and a split stack', () => {
    const site = docked(); P.cargo = { food: 20 };
    expect(moveItem(holdId, storeId(site.id), cargoKey('food'), at(site), 5).ok).toBe(true);
    expect(P.cargo.food).toBe(15); expect(storeAt(site.id).cargo.food).toBe(5);
    expect(moveItem(holdId, storeId(site.id), cargoKey('food'), at(site)).ok).toBe(true);
    expect(P.cargo.food).toBeUndefined(); expect(storeAt(site.id).cargo.food).toBe(20);
    expect(moveItem(storeId(site.id), holdId, cargoKey('food'), at(site), 7).ok).toBe(true);
    expect(P.cargo.food).toBe(7);
  });
  it('refuses an over-capacity drop and changes nothing', () => {
    const site = docked(); P.cargo = { helium: 100 };
    const room = Math.floor(storageFree(site.id) / commodityM3('helium')); expect(room).toBeLessThan(100);
    const r = moveItem(holdId, storeId(site.id), cargoKey('helium'), at(site)); expect(r.ok).toBe(false); expect(r.msg).toMatch(/full/i);
    expect(P.cargo.helium).toBe(100); expect(storeAt(site.id).cargo.helium).toBeUndefined();
  });
  it('refuses to overfill the hold', () => {
    const site = docked(); const cap = containerCapacity(holdId).cap!; P.cargo = {};
    storeAt(site.id).cargo = { food: cap + 50 };
    const r = moveItem(storeId(site.id), holdId, cargoKey('food'), at(site)); expect(r.ok).toBe(false); expect(r.msg).toMatch(/hold is full/i);
    expect(storeAt(site.id).cargo.food).toBe(cap + 50);
  });
  it('is refused when not docked there', () => {
    const site = docked(); P.cargo = { food: 5 };
    expect(moveItem(holdId, storeId(site.id), cargoKey('food'), { site: null }).ok).toBe(false);
    expect(moveItem(holdId, storeId('9:9'), cargoKey('food'), at(site)).ok).toBe(false);
    expect(P.cargo.food).toBe(5);
  });
  it('rejects bad amounts and unknown stacks', () => {
    const site = docked(); P.cargo = { food: 5 };
    for (const q of [0, -1, NaN, 6]) expect(moveItem(holdId, storeId(site.id), cargoKey('food'), at(site), q).ok).toBe(false);
    expect(moveItem(holdId, storeId(site.id), cargoKey('water'), at(site)).ok).toBe(false);
    expect(moveItem(holdId, holdId, cargoKey('food'), at(site)).ok).toBe(false);
  });
  it('multi-select moves each stack and reports partial success', () => {
    const site = docked(); P.cargo = { food: 3, water: 4, helium: 100 };
    const r = moveItems(holdId, storeId(site.id), [{ key: cargoKey('food') }, { key: cargoKey('water') }, { key: cargoKey('helium') }], at(site));
    expect(r.ok).toBe(true); expect(r.msg).toMatch(/2 of 3/); expect(P.cargo.helium).toBe(100); expect(P.cargo.food).toBeUndefined();
  });
});

describe('modules and fitting', () => {
  it('moves a fitted module to storage and back; modules never go in a hold', () => {
    const site = docked(); const id = P.mods.find(m => m === 'scanner1') ?? P.mods[P.mods.length - 1]; const before = P.mods.length;
    expect(moveItem(fitId, holdId, moduleKey(id), at(site)).ok).toBe(false);
    expect(moveItem(fitId, storeId(site.id), moduleKey(id), at(site), 1).ok).toBe(true);
    expect(P.mods.length).toBe(before - 1); expect(storeAt(site.id).mods).toContain(id);
    expect(moveItem(storeId(site.id), holdId, moduleKey(id), at(site)).ok).toBe(false);
    expect(moveItem(storeId(site.id), fitId, moduleKey(id), at(site)).ok).toBe(true);
    expect(P.mods.length).toBe(before);
  });
});

describe('lots and parked ships', () => {
  it('a stack goes into a lot whole, respects the lot size, and comes back', () => {
    const site = docked(); const lotRes = buyLot(site, 'hangar' as any); void lotRes;
    const lot = storeAt(site.id).lots[0]; expect(lot).toBeTruthy();
    const L = lotId(site.id, lot.id);
    P.cargo = { food: 10 }; storeAt(site.id).cargo = { food: 0 }; delete storeAt(site.id).cargo.food;
    expect(moveItem(holdId, L, cargoKey('food'), at(site)).ok).toBe(true);
    expect(containerStacks(L).map(s => s.id)).toEqual(['food']); expect(containerStacks(storeId(site.id)).map(s => s.id)).not.toContain('food');
    expect(moveItem(L, holdId, cargoKey('food'), at(site)).ok).toBe(true);
    expect(containerStacks(L)).toEqual([]);
  });
  it('a lot over its own size refuses', () => {
    const site = docked(); buyLot(site, 'hangar' as any); const lot = storeAt(site.id).lots[0]; const L = lotId(site.id, lot.id);
    storeAt(site.id).cargo = { helium: Math.ceil(lot.m3 / commodityM3('helium')) + 5 };
    const r = moveItem(storeId(site.id), L, cargoKey('helium'), at(site)); expect(r.ok).toBe(false); expect(r.msg).toMatch(/lot is full/i);
  });
  it('fleet ship holds need the ship parked here', () => {
    const site = docked(); const def = Object.values(SHIP).find(s => s.cost < 1e6)!;
    expect(buyShipParked(site, def.id, parkedShipQuote(def, site.tech)).ok).toBe(true);
    const ship = P.assets.ships[0], H = shipHoldId(ship.id); P.cargo = { food: 2 };
    expect(moveItem(holdId, H, cargoKey('food'), at(site)).ok).toBe(true); expect(ship.cargo.food).toBe(2);
    expect(moveItem(H, holdId, cargoKey('food'), { site: null }).ok).toBe(false);
  });
});

describe('wrecks', () => {
  it('loot is deterministic, taken once, only in reach and only into the hold', () => {
    resetWrecks(); const id = wreckId('w:1:0'); const loot = wreckLoot('w:1:0'); expect(Object.keys(loot).length).toBeGreaterThan(0);
    expect(wreckLoot('w:1:0')).toEqual(loot);
    P.cargo = {}; const k = Object.keys(loot)[0];
    expect(moveItem(id, holdId, cargoKey(k), { site: null }).ok).toBe(false); // out of reach
    const near = { site: null, nearWreck: (w: string) => w === 'w:1:0' };
    expect(moveItem(id, holdId, cargoKey(k), near).ok).toBe(true); expect(P.cargo[k]).toBe(loot[k]);
    expect(containerStacks(id).find(s => s.id === k)).toBeUndefined();
    expect(moveItem(holdId, id, cargoKey(k), near).ok).toBe(false);
  });
});

describe('cargo onto the fitting', () => {
  it('is refused from hold, storage and a parked ship, and changes nothing', () => {
    const site = docked(); P.cargo = { food: 5 }; storeAt(site.id).cargo = { food: 3 };
    const r1 = moveItem(holdId, fitId, cargoKey('food'), at(site)); expect(r1.ok).toBe(false);
    expect(P.cargo.food).toBe(5);
    const r2 = moveItem(storeId(site.id), fitId, cargoKey('food'), at(site)); expect(r2.ok).toBe(false);
    expect(storeAt(site.id).cargo.food).toBe(3);
    expect(Object.keys(P.assets.storage)).not.toContain('undefined');
  });
});
