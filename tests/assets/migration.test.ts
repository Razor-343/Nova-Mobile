import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import './helpers';
import { newPlayer, P, SAVE_VERSION } from '../../src/sim/game/state';
import { migrateSave, MIGRATIONS } from '../../src/save/migrate';
import { assetsDefaults } from '../../src/sim/game/holdings';
import { docked, hireRole } from './helpers';
import { buyShipParked, parkedShipQuote, unfitToStorage, storeAt } from '../../src/sim/game/assets';
import { SHIP } from '../../src/content/tables';

const v1 = () => JSON.parse(readFileSync('tests/fixtures/save-v1.json', 'utf8'));
const roundtrip = () => JSON.parse(JSON.stringify(P));

describe('save v7: assets section', () => {
  it('is save version 7 with one migration per step', () => { expect(SAVE_VERSION).toBe(7); expect(MIGRATIONS.length).toBe(SAVE_VERSION - 1); });
  it('a v1 save (from before the M3 tutorial) loads and gets empty assets', () => {
    const p = migrateSave(v1())!; expect(p.v).toBe(7); expect(p.assets).toEqual(assetsDefaults(p.day)); expect(p.credits).toBe(8450);
  });
  it('a v6 save loads after the migration: nothing lost, empty storage, no ships, no crew', () => {
    newPlayer('Old', 0); P.credits = 4321; P.cargo = { food: 4 };
    const six = roundtrip(); six.v = 6; delete six.assets;
    const p = migrateSave(six)!;
    expect(p.v).toBe(7); expect(p.credits).toBe(4321); expect(p.cargo).toEqual({ food: 4 }); expect(p.mods).toEqual(P.mods);
    expect(p.assets.storage).toEqual({}); expect(p.assets.ships).toEqual([]); expect(p.assets.crew).toEqual([]);
  });
  it('a v7 save round-trips storage, parked ships and crew', () => {
    const site = docked(); const crewId = hireRole(site, 'pilot'); void crewId;
    unfitToStorage(site, 0);
    const d = SHIP.skiff; buyShipParked(site, d.id, parkedShipQuote(d, site.tech));
    const p = migrateSave(roundtrip())!;
    expect(p.assets).toEqual(P.assets); expect(p.assets.storage[site.id].mods).toHaveLength(1); expect(p.assets.ships).toHaveLength(1); expect(p.assets.crew).toHaveLength(1);
  });
  it('sanitises a hostile assets section instead of trusting it', () => {
    const site = docked(); storeAt(site.id);
    const bad = roundtrip(); bad.assets = {
      nextId: 'x', storage: { [site.id]: { mods: ['nope', 'pulse1'], cargo: { food: -3, bogus: 5, ferrous: 2.9 }, owed: -4 }, 'zz': { mods: ['pulse1'] } },
      ships: [{ id: 's1', ship: 'nope', site: site.id, sys: 0, mods: ['pulse1'] }, { id: 's2', ship: 'skiff', site: site.id, sys: site.sysId, mods: ['pulse1', 'bad'], captain: 'ghost', role: 'hauler', job: { role: 'hauler', sys: 0, next: 5 } }],
      crew: [{ id: 'c1', name: '<b>Ann</b>', role: 'pilot', skill: 99, ship: 'missing', traits: ['gifted', 'x'] }, { id: 'c2', role: 'wizard' }],
    };
    const a = migrateSave(bad)!.assets;
    expect(a.nextId).toBe(1); expect(a.storage[site.id].mods).toEqual(['pulse1']); expect(a.storage[site.id].cargo).toEqual({ ferrous: 2 }); expect(a.storage[site.id].owed).toBe(0); expect(a.storage.zz).toBeUndefined();
    expect(a.ships).toHaveLength(1); expect(a.ships[0].mods).toEqual(['pulse1']); expect(a.ships[0].captain).toBeNull(); expect(a.ships[0].job).toBeNull(); expect(a.ships[0].role).toBeNull();
    expect(a.crew).toHaveLength(1); expect(a.crew[0].skill).toBe(10); expect(a.crew[0].ship).toBeNull(); expect(a.crew[0].traits).toEqual(['gifted']); expect(a.crew[0].name).not.toMatch(/[<>]/);
  });
  it('a save without any assets field (hand-edited v7) still loads', () => { newPlayer('X', 0); const o = roundtrip(); delete o.assets; expect(migrateSave(o)!.assets.ships).toEqual([]); });
});
