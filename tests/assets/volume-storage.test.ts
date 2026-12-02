// ISL-148 (Addendum E7): storage by volume, no time fees, property bought once and sold back, a v12 save that loses nothing.
import { describe, it, expect } from 'vitest';
import './helpers';
import { docked, fullStations } from './helpers';
import { P } from '../../src/sim/game/state';
import { migrateSave, MIGRATIONS } from '../../src/save/migrate';
import { advanceGameDays } from '../../src/sim/clock';
import { syncWorld } from '../../src/sim/game/worldTick';
import { ECON_FACTOR, PROPERTY, PROPERTY_KINDS, STORAGE_RULES } from '../../src/content/data/volumes';
import { cargoKey, commodityM3, moduleKey, moduleM3 } from '../../src/sim/game/volume';
import {
  buyCommodityToStorage, buyLot, lotPrice, lotSellValue, placementOf, sellLot, setPlacement, stashCargo, storageCapOf, storageFree, storageUsed, storeAt, unfitToStorage,
} from '../../src/sim/game/assets';
import { buildAssets } from '../../src/ui/assetsModel';
import { storageView } from '../../src/ui/storagePanel';

describe('free storage and capacity in m³', () => {
  it('every station gives 1,000 m³ free', () => {
    expect(STORAGE_RULES.freeM3).toBe(1000);
    for (const s of fullStations().slice(0, 25)) { docked(0); expect(storageCapOf(s.id)).toBe(1000); }
  });
  it('goods take their real volume', () => {
    const site = docked(); P.cargo = { food: 100 }; expect(stashCargo(site, 'food', 100).ok).toBe(true);
    expect(storageUsed(site.id)).toBeCloseTo(100 * commodityM3('food'), 1); expect(storageFree(site.id)).toBeCloseTo(1000 - 100 * commodityM3('food'), 1);
    unfitToStorage(site, P.mods.indexOf('scanner1')); expect(storageUsed(site.id)).toBeCloseTo(100 * commodityM3('food') + moduleM3('scanner1'), 1);
  });
  it('stashing stops at what fits and says why; nothing is lost', () => {
    const site = docked(); P.cargo = { helium: 100 }; // 100 t of helium-3 is far more than 1,000 m³
    const r = stashCargo(site, 'helium', 100); expect(r.ok).toBe(true);
    const room = Math.floor(1000 / commodityM3('helium')); expect(storeAt(site.id).cargo.helium).toBe(room); expect(P.cargo.helium).toBe(100 - room);
    const again = stashCargo(site, 'helium', 100); expect(again.ok).toBe(false); expect(again.msg).toMatch(/full.*hangar lot/i); expect(P.cargo.helium).toBe(100 - room);
  });
  it('buying to storage past the free limit is refused until a lot is bought', () => {
    const site = docked(); storeAt(site.id).cargo.ferrous = 3000; // about 1,250 m³: the free storage is full
    expect(buyCommodityToStorage(site, 'food', 5).ok).toBe(false);
    expect(buyLot(site, 'hangar').ok).toBe(true); expect(storageCapOf(site.id)).toBe(1000 + PROPERTY.hangar.m3);
    expect(buyCommodityToStorage(site, 'food', 5).ok).toBe(true);
  });
  it('time charges nothing, however long goods sit over the old limit', () => {
    const site = docked(); storeAt(site.id).cargo.ferrous = 20000; const c = P.credits;
    for (let i = 0; i < 30; i++) { advanceGameDays(1); syncWorld(); }
    expect(P.credits).toBe(c); expect(storeAt(site.id).cargo.ferrous).toBe(20000);
  });
});

describe('property: one-time purchase, priced by size and economy, sold back', () => {
  it('buying charges the price once and adds the lot volume; the assets window lists it', () => {
    const site = docked(); const c = P.credits, price = lotPrice(site, 'warehouse');
    expect(buyLot(site, 'warehouse').ok).toBe(true); expect(P.credits).toBe(c - price);
    expect(storageCapOf(site.id)).toBe(1000 + PROPERTY.warehouse.m3);
    advanceGameDays(10); syncWorld(); expect(P.credits).toBe(c - price); // no rent
    const rows = JSON.stringify(buildAssets()); expect(rows).toContain('Warehouse'); expect(rows).toContain(String(PROPERTY.warehouse.m3.toLocaleString()));
    expect(storageView(site)).toContain('Warehouse');
  });
  it('price grows with size and follows the station economy and site kind', () => {
    const base = { kind: 'station', econ: 'industrial' };
    expect(lotPrice(base, 'hangar')).toBe(PROPERTY.hangar.m3 * PROPERTY.hangar.perM3);
    expect(lotPrice(base, 'warehouse')).toBeGreaterThan(lotPrice(base, 'hangar')); expect(lotPrice(base, 'berth')).toBeGreaterThan(lotPrice(base, 'warehouse'));
    expect(lotPrice({ kind: 'station', econ: 'trade' }, 'hangar')).toBeGreaterThan(lotPrice({ kind: 'station', econ: 'colony' }, 'hangar'));
    expect(lotPrice({ kind: 'city', econ: 'industrial' }, 'hangar')).toBeGreaterThan(lotPrice({ kind: 'outpost', econ: 'industrial' }, 'hangar'));
    expect(Object.keys(ECON_FACTOR).length).toBeGreaterThan(8);
  });
  it('sells back at the documented fraction, never more than paid, and not while the goods would no longer fit', () => {
    const site = docked(); const c0 = P.credits; buyLot(site, 'hangar'); const lot = storeAt(site.id).lots[0];
    expect(lotSellValue(lot)).toBe(Math.round(lot.paid * STORAGE_RULES.sellFraction)); expect(lotSellValue(lot)).toBeLessThan(lot.paid);
    storeAt(site.id).cargo.ferrous = 3000; // 1,250 m³: fits only with the lot
    expect(sellLot(site, lot.id).ok).toBe(false); expect(storeAt(site.id).lots).toHaveLength(1);
    storeAt(site.id).cargo.ferrous = 10; expect(sellLot(site, lot.id).ok).toBe(true);
    expect(P.credits).toBe(c0 - lot.paid + lotSellValue(lot)); expect(storeAt(site.id).lots).toHaveLength(0);
  });
  it('limits lots per station and checks credits', () => {
    const site = docked(); for (let i = 0; i < PROPERTY.berth.maxPerSite; i++) expect(buyLot(site, 'berth').ok).toBe(true);
    expect(buyLot(site, 'berth').ok).toBe(false);
    P.credits = 1; expect(buyLot(site, 'hangar').ok).toBe(false); for (const k of PROPERTY_KINDS) expect(PROPERTY[k].m3).toBeGreaterThan(0);
  });
  it('lots survive a save round trip and cannot be forged larger', () => {
    const site = docked(); buyLot(site, 'hangar'); const o = JSON.parse(JSON.stringify(P));
    expect(migrateSave(o)!.assets).toEqual(P.assets);
    o.assets.storage[site.id].lots[0].m3 = 1e9; expect(migrateSave(o)!.assets.storage[site.id].lots[0].m3).toBe(PROPERTY.hangar.m3);
  });
});

describe('placement (data model for E-D1 windows and E8 warehouses)', () => {
  it('a stored stack can be placed in a lot or the free storage, and the placement never changes capacity', () => {
    const site = docked(); storeAt(site.id).cargo.food = 10; buyLot(site, 'hangar'); const lot = storeAt(site.id).lots[0];
    const used = storageUsed(site.id), cap = storageCapOf(site.id);
    expect(setPlacement(site.id, cargoKey('food'), { lot: lot.id, x: 3, y: 0, z: 4, rot: 90 }).ok).toBe(true);
    expect(placementOf(site.id, cargoKey('food'))).toEqual({ lot: lot.id, x: 3, y: 0, z: 4, rot: 90 });
    expect(storageUsed(site.id)).toBe(used); expect(storageCapOf(site.id)).toBe(cap);
    expect(setPlacement(site.id, cargoKey('ferrous'), { lot: null, x: 0, y: 0, z: 0, rot: 0 }).ok).toBe(false); // not stored here
    expect(setPlacement(site.id, cargoKey('food'), { lot: 'l999', x: 0, y: 0, z: 0, rot: 0 }).ok).toBe(false);
    expect(setPlacement(site.id, cargoKey('food'), { lot: null, x: NaN, y: 0, z: 0, rot: 0 }).ok).toBe(false);
    expect(migrateSave(JSON.parse(JSON.stringify(P)))!.assets.storage[site.id].place).toEqual(P.assets.storage[site.id].place);
  });
  it('selling the lot moves what was placed in it back to the free storage; an emptied stack has no placement', () => {
    const site = docked(); buyLot(site, 'hangar'); const lot = storeAt(site.id).lots[0]; storeAt(site.id).mods.push('shield1');
    setPlacement(site.id, moduleKey('shield1'), { lot: lot.id, x: 1, y: 1, z: 1, rot: 0 }); expect(sellLot(site, lot.id).ok).toBe(true);
    expect(placementOf(site.id, moduleKey('shield1'))!.lot).toBeNull();
    storeAt(site.id).mods = []; expect(placementOf(site.id, moduleKey('shield1'))).toBeUndefined();
  });
});

describe('v12 -> v13 migration', () => {
  const v12 = (site: string) => {
    const o = JSON.parse(JSON.stringify(P)); o.v = 12;
    o.assets.storage = { [site]: { mods: ['pulse1'], cargo: { ferrous: 4 }, owed: 120, unpaid: 3, impound: { mods: ['shield1', 'shield1'], cargo: { ferrous: 6, food: 2 }, ships: ['s1'] } } };
    o.assets.ships = [{ id: 's1', ship: 'skiff', mods: ['pulse1', 'reactor1'], hull: 10, fuel: 1, cargo: {}, sys: P.sys, site, insured: false, captain: null, role: null, job: null, impounded: true }];
    return o;
  };
  it('has one migration per version', () => { expect(MIGRATIONS.length).toBe(P.v - 1); });
  it('keeps every item, returns impounded goods and ships, and drops the rent', () => {
    const site = docked(); const p = migrateSave(v12(site.id))!; const st = p.assets.storage[site.id];
    expect(p.v).toBe(P.v); expect(st.mods.slice().sort()).toEqual(['pulse1', 'shield1', 'shield1']); expect(st.cargo).toEqual({ ferrous: 10, food: 2 });
    expect(st).not.toHaveProperty('owed'); expect(st).not.toHaveProperty('unpaid'); expect(st).not.toHaveProperty('impound');
    expect(st.lots).toEqual([]); expect(st.place).toEqual({}); expect(p.assets.ships).toHaveLength(1); expect(p.assets.ships[0].impounded).toBe(false);
    expect(p.credits).toBe(P.credits);
  });
  it('a store over the new capacity keeps everything and is simply full', () => {
    const site = docked(); const o = v12(site.id); o.assets.storage[site.id].cargo.helium = 500; const p = migrateSave(o)!; P.assets = p.assets;
    expect(p.assets.storage[site.id].cargo.helium).toBe(500); expect(storageUsed(site.id)).toBeGreaterThan(storageCapOf(site.id)); expect(storageFree(site.id)).toBe(0);
  });
});
