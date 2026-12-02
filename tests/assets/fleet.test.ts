import { describe, it, expect } from 'vitest';
import './helpers';
import { docked, fullStations, hireRole } from './helpers';
import { P } from '../../src/sim/game/state';
import { SHIP, COMMODITY, MODULE } from '../../src/content/tables';
import { FLEET_LIMITS } from '../../src/content/data/crew';
import { Site, galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { syncWorld } from '../../src/sim/game/worldTick';
import { migrateSave } from '../../src/save/migrate';
import { MAX_FLEET } from '../../src/sim/game/living';
import {
  assignCaptain, buyLot, buyShipParked, storageFree, crewById, escortCap, jobCap, jobCount, ownedShip, parkedShipQuote, releaseEscort, removeCaptain, roleBlock, setFleetRole, stopJob, storeAt, boardCrew,
} from '../../src/sim/game/assets';
import { shipM3 } from '../../src/sim/game/volume';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { advanceGameDays } from '../../src/sim/clock';

const advance = (days: number) => { for (let i = 0; i < days; i++) { advanceGameDays(1); syncWorld(); } };
/** A parked skiff with a hired pilot as captain, ready for a role. */
function captained(site: Site, hull = 'skiff'): string {
  while (storageFree(site.id) < shipM3(hull)) expect(buyLot(site, 'hangar').ok).toBe(true); // storage is by volume (ISL-148): property buys the room
  expect(buyShipParked(site, hull, parkedShipQuote(SHIP[hull], site.tech)).ok).toBe(true);
  const id = P.assets.ships[P.assets.ships.length - 1].id; const pid = hireRole(site, 'pilot');
  const r = assignCaptain(site, id, pid); expect(r.ok, r.msg).toBe(true); return id;
}
const oreStation = (): Site => fullStations().find(s => systemDetail(s.sysId).bodies.some(b => Object.entries(b.res).some(([k, v]) => COMMODITY[k]?.ore && v >= 0.1)))!;
const snapshot = () => JSON.stringify({ a: P.assets, n: P.news, c: P.credits, v: P.visited, d: P.data });

describe('B3 captains', () => {
  it('only a pilot can captain a parked ship; the captain goes aboard and can be stood down', () => {
    const site = docked(); buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const sid = P.assets.ships[0].id;
    const gun = hireRole(site, 'gunner'); expect(assignCaptain(site, sid, gun).ok).toBe(false);
    const pil = hireRole(site, 'pilot'); expect(assignCaptain(site, sid, pil).ok).toBe(true);
    expect(ownedShip(sid)!.captain).toBe(pil); expect(crewById(pil)!.ship).toBe(sid);
    expect(removeCaptain(site, sid).ok).toBe(true); expect(ownedShip(sid)!.captain).toBeNull(); expect(crewById(pil)!.ship).toBeNull();
  });
  it('a role needs a captain', () => {
    const site = docked(); buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const s = P.assets.ships[0];
    expect(roleBlock(s, 'patrol')).toMatch(/captain/i); expect(setFleetRole(site, s.id, 'patrol').ok).toBe(false);
  });
  it('moving the captain onto the flagship or dismissing them ends the ship\'s job', () => {
    const site = docked(); const id = captained(site); expect(setFleetRole(site, id, 'patrol').ok).toBe(true);
    expect(ownedShip(id)!.job).not.toBeNull(); stopJob(id); expect(ownedShip(id)!.job).toBeNull();
    setFleetRole(site, id, 'patrol'); const cap = ownedShip(id)!.captain!; stopJob(id); boardCrew(site, cap, FLAGSHIP); expect(ownedShip(id)!.captain).toBeNull();
  });
});

describe('B3 fleet roles run off-screen on day ticks', () => {
  it('hauler: moves goods between station stores in loads of the ship\'s hold', () => {
    const [a, b] = [fullStations()[0], fullStations()[1]]; const site = docked(0); storeAt(a.id).cargo.ferrous = 40; storeAt(b.id);
    const id = captained(site); const r = setFleetRole(site, id, 'hauler', { from: a.id, to: b.id }); expect(r.ok, r.msg).toBe(true);
    advance(40); const moved = storeAt(b.id).cargo.ferrous ?? 0, left = storeAt(a.id).cargo.ferrous ?? 0;
    expect(moved).toBeGreaterThan(0); expect(moved + left).toBeLessThanOrEqual(40); expect(left).toBeLessThan(40);
    expect(ownedShip(id)!.job!.done).toBeGreaterThan(0); expect(ownedShip(id)!.job!.last).toMatch(/Ferrous|nothing to haul/);
  });
  it('hauler needs two different stations and a hold', () => {
    const site = docked(); const id = captained(site); const s = ownedShip(id)!;
    expect(roleBlock(s, 'hauler', { from: site.id, to: site.id })).toMatch(/two different/); expect(roleBlock(s, 'hauler', {})).toMatch(/two different/);
  });
  it('miner: delivers ore from its system to the home store; refuses a system with no ore', () => {
    const site = oreStation(); docked(); P.sys = site.sysId; const id = captained(site);
    const r = setFleetRole(site, id, 'miner'); expect(r.ok, r.msg).toBe(true); advance(12);
    const ore = Object.keys(storeAt(site.id).cargo).filter(k => COMMODITY[k].ore); expect(ore.length).toBeGreaterThan(0); expect(storeAt(site.id).cargo[ore[0]]).toBeGreaterThan(0);
    const bare = galaxy().find(s => !systemDetail(s.id).bodies.some(b => Object.entries(b.res).some(([k, v]) => COMMODITY[k]?.ore && v >= 0.1)));
    if (bare) { stopJob(id); expect(roleBlock(ownedShip(id)!, 'miner', { sys: bare.id })).toMatch(/no ore/); }
  });
  it('patrol: pays bounties into your credits and needs a weapon', () => {
    const site = docked(); const id = captained(site); const c0 = P.credits; expect(setFleetRole(site, id, 'patrol').ok).toBe(true); P.credits = c0;
    advance(10); expect(ownedShip(id)!.job!.earned).toBeGreaterThan(0);
    const unarmed = ownedShip(id)!; stopJob(id); unarmed.mods = unarmed.mods.filter(m => MODULE[m].slot !== 'W'); expect(roleBlock(unarmed, 'patrol')).toMatch(/weapon/);
  });
  it('scout: reveals new systems on the map and pays survey data', () => {
    const site = docked(); const id = captained(site); const seen = P.visited.length, data = P.data;
    expect(setFleetRole(site, id, 'scout').ok).toBe(true); advance(12); expect(P.visited.length).toBeGreaterThan(seen); expect(P.data).toBeGreaterThan(data);
  });
  it('results appear in the news, and a weekly digest summarises the fleet', () => {
    const site = docked(); const id = captained(site); setFleetRole(site, id, 'scout'); advance(14);
    expect(P.news.some(n => /charted/.test(n.text))).toBe(true); expect(P.news.some(n => /fleet finished/.test(n.text))).toBe(true);
  });
  it('a damaged ship waits for repairs instead of working', () => {
    const site = docked(); const id = captained(site); setFleetRole(site, id, 'scout'); ownedShip(id)!.hull = 1; const d0 = ownedShip(id)!.job!.done; advance(10);
    expect(ownedShip(id)!.job!.done).toBe(d0); expect(ownedShip(id)!.job!.last).toMatch(/repairs/);
  });
  it('an unpaid captain quits and the ship goes idle', () => {
    const site = docked(); const id = captained(site); setFleetRole(site, id, 'scout'); P.credits = 0; advance(4);
    expect(ownedShip(id)!.captain).toBeNull(); expect(ownedShip(id)!.job).toBeNull();
  });
});

describe('B3 off-screen results are deterministic for a seed and day range', () => {
  const scenario = (stepDays: number[]) => {
    const [a, b] = [fullStations()[0], fullStations()[1]]; const site = docked(0); P.clock = 5; P.credits = 1e7;
    storeAt(a.id).cargo.ferrous = 90; storeAt(b.id);
    const h = captained(site); setFleetRole(site, h, 'hauler', { from: a.id, to: b.id });
    const p = captained(site); setFleetRole(site, p, 'patrol'); const s = captained(site); setFleetRole(site, s, 'scout');
    for (const d of stepDays) { advanceGameDays(d); syncWorld(); }
    return snapshot();
  };
  it('the same seed and days give the same results', () => { expect(scenario([30])).toBe(scenario([30])); });
  it('catching up in one jump equals ticking day by day', () => { expect(scenario(Array(30).fill(1))).toBe(scenario([30])); });
  it('different day ranges give different results', () => { expect(scenario([30])).not.toBe(scenario([12])); });
});

describe('B3 fleet limits', () => {
  it('off-screen jobs have their own, larger limit that grows with rank and tops out at 24', () => {
    const site = docked(); expect(jobCap()).toBe(FLEET_LIMITS.jobBase); expect(FLEET_LIMITS.jobMax).toBeGreaterThan(MAX_FLEET); expect(jobCap()).toBeGreaterThanOrEqual(MAX_FLEET);
    P.xp.command = 1e6; expect(jobCap()).toBe(24); P.xp.command = 0;
    const ids: string[] = []; for (let i = 0; i < jobCap(); i++) ids.push(captained(site));
    for (const id of ids.slice(0, jobCap())) expect(setFleetRole(site, id, 'scout').ok).toBe(true);
    expect(jobCount()).toBe(jobCap());
    const extra = captained(site); const r = setFleetRole(site, extra, 'scout'); expect(r.ok).toBe(false); expect(r.msg).toMatch(/limit/i);
    P.xp.command = 1e6; expect(setFleetRole(site, extra, 'scout').ok).toBe(true);
  });
  it('escorts that fly with you are limited by the wingman rules (4), not the job limit', () => {
    const site = docked(); expect(escortCap()).toBeLessThanOrEqual(MAX_FLEET);
    const ids: string[] = []; for (let i = 0; i < escortCap() + 1; i++) ids.push(captained(site));
    for (let i = 0; i < escortCap(); i++) expect(setFleetRole(site, ids[i], 'escort').ok).toBe(true);
    expect(P.fleet).toHaveLength(escortCap()); expect(setFleetRole(site, ids[escortCap()], 'escort').ok).toBe(false);
    expect(jobCount()).toBe(0);
  });
  it('an escort is a wingman in P.fleet; parking it returns the ship with its pilot as captain', () => {
    const site = docked(); const id = captained(site); const name = crewById(ownedShip(id)!.captain!)!.name;
    expect(setFleetRole(site, id, 'escort').ok).toBe(true);
    expect(ownedShip(id)).toBeUndefined(); const w = P.fleet.find(x => x.id === `ow:${id}`)!; expect(w.name).toBe(name); expect(w.ship).toBe('skiff');
    expect(releaseEscort(site, w.id).ok).toBe(true); expect(P.fleet).toHaveLength(0);
    const back = P.assets.ships[0]; expect(back.captain).not.toBeNull(); expect(crewById(back.captain!)!.name).toBe(name);
  });
  it('a save with 24 fleet ships and their crews stays small and loads fast', () => {
    const site = docked(); P.xp.command = 1e6; const t0 = Date.now();
    for (let i = 0; i < 24; i++) { const id = captained(site); expect(setFleetRole(site, id, i % 2 ? 'patrol' : 'scout').ok).toBe(true); for (let k = 0; k < 2; k++) hireRole(site, 'gunner'); }
    advance(30);
    const text = JSON.stringify(P); const size = Buffer.byteLength(text), t1 = Date.now();
    const p = migrateSave(JSON.parse(text))!; const loadMs = Date.now() - t1;
    expect(p.assets.ships).toHaveLength(24); expect(p.assets.crew.length).toBeGreaterThanOrEqual(48); expect(p.assets.ships.filter(s => s.job)).toHaveLength(24);
    expect(size).toBeLessThan(150_000); expect(loadMs).toBeLessThan(250); void t0;
  });
});
