// ISL-63 switch-over (AC2, AC7, AC8): new games use the real layout and saves remember it in an optional field; old saves
// keep the legacy layout untouched; the real layout carries the same inhabited galaxy (cities, stations, wild ground,
// ruins, derelicts) with structural ids that resolve through the usual lookups, so missions and ISL-61's expedition
// places work on it; and switching layouts never hands a running arena detail from the other one.
import { describe, it, expect, afterEach } from 'vitest';
import { newPlayer, setPlayer, P, Player } from '../../src/sim/game/state';
import { allSites, findBody, findSite, galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { isReal, layout, setLayout } from '../../src/sim/game/layout';
import { migrateSave } from '../../src/save/migrate';
import { expeditionPlaces } from '../../src/sim/game/campaign';
import type { RealDetail, RealGameBody } from '../../src/sim/game/realDetail';
import { ASTRO } from '../../src/content/data/astro';
import { KM_PER_GU } from '../../src/sim/game/scale';
import { ownerStuckSave } from '../fixtures/owner-stuck-save';
import { buyCommodityToStorage, buyShipParked } from '../../src/sim/game/assets';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => setLayout('legacy'));

const real = (id: number) => { setLayout('real'); return systemDetail(id) as RealDetail; };

describe('layout of a game', () => {
  it('a new game asks for the real layout; a fixture player stays on the legacy one', () => {
    newPlayer('A', 0, 'real'); expect(P.layout).toBe('real'); expect(isReal()).toBe(true);
    expect((systemDetail(0) as RealDetail).real).toBeTruthy();
    newPlayer('B', 0); expect(P.layout).toBeUndefined(); expect(layout()).toBe('legacy');
    expect((systemDetail(0) as RealDetail).real).toBeUndefined();
  });
  it('a real-layout save round-trips its layout and frame; a frame from another system is dropped', () => {
    newPlayer('A', 3, 'real'); P.frame = `3:p0`; P.pos = { x: 10, z: 20 };
    const back = migrateSave(JSON.parse(JSON.stringify(P)))!;
    expect(back.layout).toBe('real'); expect(back.frame).toBe('3:p0'); expect(back.pos).toEqual({ x: 10, z: 20 });
    const bad = migrateSave({ ...JSON.parse(JSON.stringify(P)), frame: '7:p0' })!;
    expect(bad.layout).toBe('real'); expect(bad.frame).toBeUndefined();
    const junk = migrateSave({ ...JSON.parse(JSON.stringify(P)), layout: 'banana', frame: '3:p0' })!;
    expect(junk.layout).toBeUndefined(); expect(junk.frame).toBeUndefined();
  });
  it('an old save (no layout field) loads on the legacy layout, with its sites and mission references intact (AC7)', () => {
    const old = ownerStuckSave();
    newPlayer('A', 0, 'real');   // whatever the game was doing before, loading an old save puts the legacy layout back
    const p = migrateSave(old)!;
    expect(p).toBeTruthy(); expect(p.layout).toBeUndefined();
    setPlayer(p); expect(layout()).toBe('legacy');
    for (const m of p.missions) if (m.destSite) expect(findSite(m.destSite), m.destSite).toBeTruthy();
    for (const o of Object.values(p.story.obj)) if (o.site) expect(findSite(o.site) ?? findBody(o.site), o.site).toBeTruthy();
  });
  it('switching layouts and back hands out the very same detail objects (a save checked mid-game cannot strand the arena)', () => {
    setLayout('real'); const d1 = systemDetail(5), s1 = allSites(5)[0];
    setLayout('legacy'); const l1 = systemDetail(5); expect(l1).not.toBe(d1);
    setLayout('real'); expect(systemDetail(5)).toBe(d1); expect(allSites(5)[0]).toBe(s1);
    setLayout('legacy'); expect(systemDetail(5)).toBe(l1);
  });
  it('validating a legacy save while a real game runs leaves the real game on its layout', () => {
    const old = ownerStuckSave();
    newPlayer('A', 0, 'real'); const me: Player = P; const d = systemDetail(0);
    migrateSave(old);
    expect(P).toBe(me); expect(isReal()).toBe(true); expect(systemDetail(0)).toBe(d);
  });
  it('station storage and parked ships (save v8, ISL-55) keep their real-layout site ids through a save round trip', () => {
    newPlayer('A', 0, 'real'); P.credits = 1e6;
    const site = allSites(0).find(s => s.kind === 'station') ?? allSites(0)[0];
    expect(site.id).not.toMatch(/^0:\d+$/);   // a structural real-layout id, not a legacy index
    expect(buyCommodityToStorage(site, 'food', 3).ok).toBe(true);
    expect(buyShipParked(site, P.ship, { mods: P.mods.slice(), price: 1000 }).ok).toBe(true);
    const back = migrateSave(JSON.parse(JSON.stringify(P)))!;
    expect(back.assets.storage[site.id]?.cargo.food).toBe(3);
    expect(back.assets.ships.map(s => s.site)).toEqual([site.id]);
    setPlayer(back); expect(isReal()).toBe(true); expect(findSite(site.id)?.site).toBe(site);
  });
});

describe('the inhabited galaxy on the real layout', () => {
  const all = () => galaxy().map(s => real(s.id));
  it('ids are structural and unique, and resolve through findBody / findSite', () => {
    for (const det of all()) {
      const ids = new Set<string>();
      for (const b of det.bodies) {
        expect(b.id.startsWith(`${det.sys.id}:`), b.id).toBe(true); expect(ids.has(b.id), b.id).toBe(false); ids.add(b.id);
        expect(Number.isInteger(Number(b.id.split(':')[1])), `${b.id} must not look like a legacy index`).toBe(false);
        expect(findBody(b.id)).toBe(b);
        for (const s of b.sites) { expect(s.id.startsWith(`${b.id}/`)).toBe(true); expect(findSite(s.id)?.site).toBe(s); }
      }
    }
  });
  it('carries the legacy rules: capitals have their trade hub and cities, every landable world has ground to set down on', () => {
    for (const det of all()) {
      const sys = det.sys, inhabited = sys.faction !== 'none';
      const landable = det.bodies.filter(b => (b.kind === 'planet' || b.kind === 'moon') && b.sub !== 'gas' && b.sub !== 'icegiant');
      for (const b of landable) expect(b.sites.some(s => s.kind === 'wild' || s.kind === 'ruins'), b.id).toBe(true);
      if (sys.capital && sys.faction === 'concord') {
        expect(det.bodies.some(b => b.sub === 'tradehub')).toBe(true);
        expect(det.bodies.flatMap(b => b.sites).filter(s => s.kind === 'city').length).toBe(3);
      }
      if (inhabited && sys.tech >= 2 && !det.bodies[0].sites.length && landable.length) expect(det.bodies.some(b => b.kind === 'station'), `system ${sys.id}`).toBe(true);
    }
  });
  it("stations orbit between low orbit and geostationary altitude, or ride a planet's L4 / L5 point", () => {
    let n = 0;
    for (const det of all()) for (const b of det.bodies as RealGameBody[]) {
      if (b.kind !== 'station') continue; n++;
      const p = det.bodies[b.parent] as RealGameBody;
      if (p.kind !== 'star') {
        const alt = b.orbitR * KM_PER_GU - p.radiusKm;
        expect(alt).toBeGreaterThanOrEqual(ASTRO.stationAltKm[0] * 0.999); expect(alt).toBeLessThanOrEqual(ASTRO.stationAltKm[1] * 1.001);
      } else expect(b.orbit).toBeTruthy();
    }
    expect(n).toBeGreaterThan(150);
  });
  it('ISL-61 expedition places: as many systems as on the legacy layout have somewhere to mount one', () => {
    const count = (where: 'derelict' | 'ruins' | 'wild') => galaxy().filter(s => expeditionPlaces(s.id, where).length > 0).length;
    setLayout('real'); const r = { d: count('derelict'), ru: count('ruins'), w: count('wild') };
    setLayout('legacy'); const l = { d: count('derelict'), ru: count('ruins'), w: count('wild') };
    expect(r.w).toBeGreaterThanOrEqual(l.w * 0.9); expect(r.ru).toBeGreaterThanOrEqual(l.ru * 0.5); expect(r.d).toBeGreaterThanOrEqual(l.d * 0.7);
    expect(r.d).toBeGreaterThan(20); expect(r.ru).toBeGreaterThan(10);
  });
});
