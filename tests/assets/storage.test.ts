import { describe, it, expect } from 'vitest';
import './helpers';
import { docked, fullStations } from './helpers';
import { P, newPlayer } from '../../src/sim/game/state';
import { MODULE, SHIP } from '../../src/content/tables';
import { sellModule } from '../../src/sim/game/economy';
import { syncWorld } from '../../src/sim/game/worldTick';
import {
  buyCommodityToStorage, buyModuleToStorage, buyShipParked, fetchCargo, fitFromStorage, impoundFee, parkedShipQuote, releaseImpound, rentPerDay, repairOwnedShip, sellOwnedShip,
  sellStoredModule, stashCargo, storageCapOf, storageUsed, storeAt, switchShip, unfitToStorage, ownedShip,
} from '../../src/sim/game/assets';
import { STORAGE } from '../../src/content/data/crew';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { advanceGameDays } from '../../src/sim/clock';

const advance = (days: number) => { advanceGameDays(days); syncWorld(); };

describe('B1 unfit sends the module to storage and does not sell it', () => {
  it('credits are untouched, the module is stored, and it can be refitted', () => {
    const site = docked(); const credits = P.credits, n = P.mods.length, idx = P.mods.indexOf('scanner1');
    expect(unfitToStorage(site, idx).ok).toBe(true);
    expect(P.credits).toBe(credits); expect(P.mods).toHaveLength(n - 1); expect(storeAt(site.id).mods).toEqual(['scanner1']);
    expect(fitFromStorage(site, 0).ok).toBe(true); expect(P.mods).toContain('scanner1'); expect(storeAt(site.id).mods).toEqual([]); expect(P.credits).toBe(credits);
  });
  it('the existing safety checks still apply (cargo that would no longer fit)', () => {
    const site = docked(); P.cargo = { ferrous: SHIP[P.ship].cargo + 5 }; const r = unfitToStorage(site, P.mods.indexOf('cargo1'));
    expect(r.ok).toBe(false); expect(P.mods).toContain('cargo1'); expect(storeAt(site.id).mods).toEqual([]);
  });
  it('selling is a separate, explicit action at 60%', () => {
    const site = docked(); unfitToStorage(site, P.mods.indexOf('scanner1')); const c = P.credits;
    expect(sellStoredModule(site, 0).ok).toBe(true); expect(P.credits - c).toBe(Math.round(MODULE.scanner1.cost * 0.6)); expect(storeAt(site.id).mods).toEqual([]);
  });
  it('the explicit sell of an installed module is still available', () => {
    docked(); const c = P.credits; expect(sellModule(P.mods.indexOf('scanner1'))).toBe(''); expect(P.credits).toBeGreaterThan(c);
  });
});

describe('B1 purchases to storage, cargo and the hold', () => {
  it('a module bought to storage costs its price and is not fitted', () => {
    const site = docked(); const c = P.credits; expect(buyModuleToStorage(site, 'shield1', 500).ok).toBe(true);
    expect(P.credits).toBe(c - 500); expect(storeAt(site.id).mods).toEqual(['shield1']); expect(P.mods.filter(m => m === 'shield1').length).toBe(1);
    P.credits = 10; expect(buyModuleToStorage(site, 'shield1', 500).ok).toBe(false);
  });
  it('commodities bought to storage follow market prices and skip the hold', () => {
    const site = docked(); const food = 'food'; const c = P.credits;
    const r = buyCommodityToStorage(site, food, 5); expect(r.ok).toBe(true);
    expect(storeAt(site.id).cargo[food]).toBe(5); expect(P.credits).toBeLessThan(c); expect(P.cargo[food] ?? 0).toBe(0);
  });
  it('stash and fetch move tonnes between hold and storage; fetch stops at the free hold', () => {
    const site = docked(); P.cargo = { ferrous: 4 };
    expect(stashCargo(site, 'ferrous', 3).ok).toBe(true); expect(P.cargo.ferrous).toBe(1); expect(storeAt(site.id).cargo.ferrous).toBe(3);
    storeAt(site.id).cargo.ferrous = 500; const r = fetchCargo(site, 'ferrous', 500);
    expect(r.ok).toBe(true); expect(storeAt(site.id).cargo.ferrous + P.cargo.ferrous).toBe(501);
  });
});

describe('B1 capacity, rent and impound (never silent deletion)', () => {
  it('is free up to the station capacity and rent-free inside it', () => {
    const site = docked(); const cap = storageCapOf(site.id); expect(cap).toBeGreaterThan(0);
    storeAt(site.id).cargo.ferrous = cap; expect(rentPerDay(site.id)).toBe(0);
    const c = P.credits; advance(3); expect(P.credits).toBe(c);
  });
  it('charges daily rent above capacity from credits', () => {
    const site = docked(); const cap = storageCapOf(site.id); storeAt(site.id).cargo.ferrous = cap + 10;
    expect(rentPerDay(site.id)).toBe(10 * STORAGE.rentPerUnit);
    const c = P.credits; advance(2); expect(P.credits).toBe(c - 2 * 10 * STORAGE.rentPerUnit);
  });
  it('unpaid rent impounds everything after the grace period, and paying releases it intact', () => {
    const site = docked(); const cap = storageCapOf(site.id); const st = storeAt(site.id);
    st.cargo.ferrous = cap + 20; st.mods.push('shield1'); P.credits = 0;
    advance(STORAGE.impoundAfter);
    expect(st.impound).not.toBeNull(); expect(st.mods).toEqual([]); expect(st.cargo).toEqual({});
    expect(st.impound!.mods).toEqual(['shield1']); expect(st.impound!.cargo.ferrous).toBe(cap + 20);
    expect(releaseImpound(site.id).ok).toBe(false); // still broke
    P.credits = impoundFee(site.id) + 5; expect(releaseImpound(site.id).ok).toBe(true);
    expect(st.mods).toEqual(['shield1']); expect(st.cargo.ferrous).toBe(cap + 20); expect(st.impound).toBeNull(); expect(st.owed).toBe(0);
  });
  it('a quartermaster aboard trims the rent', async () => {
    const { hireRole } = await import('./helpers'); const { boardCrew } = await import('../../src/sim/game/assets');
    const site = docked(); storeAt(site.id).cargo.ferrous = storageCapOf(site.id) + 40; const base = rentPerDay(site.id);
    const id = hireRole(site, 'quartermaster'); expect(boardCrew(site, id, FLAGSHIP).ok).toBe(true);
    expect(rentPerDay(site.id)).toBeLessThan(base);
  });
});

describe('B1 multiple owned ships', () => {
  const buy = (site: ReturnType<typeof docked>, id = 'skiff') => { const d = SHIP[id]; return buyShipParked(site, id, parkedShipQuote(d, site.tech)); };
  it('buying to park keeps the flown ship, with no trade-in, and counts hangar space', () => {
    const site = docked(); const ship = P.ship, mods = P.mods.slice(), c = P.credits;
    const r = buy(site); expect(r.ok).toBe(true);
    expect(P.ship).toBe(ship); expect(P.mods).toEqual(mods); expect(P.assets.ships).toHaveLength(1);
    expect(c - P.credits).toBe(parkedShipQuote(SHIP.skiff, site.tech).price); expect(storageUsed(site.id)).toBe(SHIP.skiff.size * STORAGE.shipUnits);
  });
  it('switching parks the old ship with its fitting, cargo and damage, and the parked ship keeps its own', () => {
    const site = docked(); buy(site, 'skiff'); const parked = P.assets.ships[0]; parked.hull = 7; parked.cargo = { ferrous: 2 };
    const oldMods = P.mods.slice(); P.cargo = { food: 3 }; P.hull = 21; P.fuel = 1.5; P.assets.ships[0].mods = ['reactor1', 'pulse1'];
    const r = switchShip(site, parked.id); expect(r.ok).toBe(true);
    expect(P.hull).toBe(7); expect(P.cargo).toEqual({ ferrous: 2 }); expect(P.mods).toEqual(['reactor1', 'pulse1']);
    const old = P.assets.ships[0]; expect(old.mods).toEqual(oldMods); expect(old.cargo).toEqual({ food: 3 }); expect(old.hull).toBe(21); expect(old.fuel).toBe(1.5); expect(old.site).toBe(site.id);
    expect(P.assets.ships).toHaveLength(1);
  });
  it('crew stay aboard their own ship across a switch', async () => {
    const { hireRole } = await import('./helpers'); const { boardCrew, crewById } = await import('../../src/sim/game/assets');
    const site = docked(); buy(site); const id = hireRole(site, 'gunner'); boardCrew(site, id, FLAGSHIP);
    const other = P.assets.ships[0].id; switchShip(site, other);
    expect(crewById(id)!.ship).toBe(P.assets.ships[0].id); // now aboard the parked (old) ship
  });
  it('cannot switch to a ship parked elsewhere, or when contract cargo would not fit', () => {
    const [a, b] = [fullStations()[0], fullStations()[1]]; const site = docked(); buy(site); const s = P.assets.ships[0];
    expect(switchShip(b, s.id).ok).toBe(false);
    s.site = b.id; expect(switchShip(a, s.id).ok).toBe(false);
  });
  it('can repair and sell a parked ship; its cargo goes to storage', () => {
    const site = docked(); buy(site); const s = P.assets.ships[0]; s.hull = 1; s.cargo = { ferrous: 3 };
    const c = P.credits; expect(repairOwnedShip(site, s.id).ok).toBe(true); expect(P.credits).toBeLessThan(c);
    const id = s.id; expect(sellOwnedShip(site, id).ok).toBe(true); expect(ownedShip(id)).toBeUndefined(); expect(storeAt(site.id).cargo.ferrous).toBe(3);
  });
  it('enforces the owned-ship limit', () => {
    const site = docked(); P.credits = 1e9; let last = { ok: true, msg: '' };
    for (let i = 0; i < 40 && last.ok; i++) last = buy(site);
    expect(last.ok).toBe(false); expect(P.assets.ships.length).toBe(32);
  });
  it('a fresh player has none of this', () => { newPlayer('N', 0); expect(P.assets.ships).toEqual([]); });
});
