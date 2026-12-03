// ISL-142: the developer cheat menu. One test per action; every action goes through src/sim/game/cheats.ts.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { P, newPlayer, SAVE_VERSION, computeStats, stats, cargoUsed } from '../src/sim/game/state';
import { MIGRATIONS, migrateRaw, migrateSave } from '../src/save/migrate';
import { LEGACY_SIZE, galaxySize, homeSystemId, scaleWork, setGalaxySize, systemName, GALAXY_SIZES, generatedSectors } from '../src/sim/game/galaxyScale';
import { galaxy, allSites, systemDetail } from '../src/sim/game/galaxy';
import { setLayout } from '../src/sim/game/layout';
import { FACTION, SHIP, MODULE, SHIPS, MODULES } from '../src/content/tables';
import { rankOf } from '../src/sim/progression';
import { DAY_MS, gameDay, setWallClock } from '../src/sim/clock';
import { storeAt } from '../src/sim/game/assets';
import { activeMissions } from '../src/sim/game/campaign';
import { story } from '../src/sim/game/storyContent';
import { godMode, infiniteFuel, mapRevealed } from '../src/sim/game/devFlags';
import * as C from '../src/sim/game/cheats';
import { APP_VERSION } from '../src/core/version';
import { contactsIn, isInvestigated } from '../src/sim/game/exploration';
import { quote, depart } from '../src/sim/game/interstellar';
import { Arena } from '../src/sim/game/arena';

const T0 = 1_800_000_000_000;
beforeEach(() => { setLayout('legacy'); setWallClock(() => T0); setGalaxySize(LEGACY_SIZE); newPlayer('Dev', 0); C.setCheatsEnabled(true); C.resetTaps(); });
afterEach(() => { setGalaxySize(LEGACY_SIZE); C.setCheatsEnabled(false); });

describe('access', () => {
  it('seven quick taps on the version number toggle the menu, in both directions', () => {
    C.setCheatsEnabled(false);
    for (let i = 0; i < 6; i++) expect(C.versionTap(1000 + i * 100)).toMatchObject({ toggled: false });
    expect(C.versionTap(1700)).toMatchObject({ toggled: true }); expect(C.cheatsEnabled()).toBe(true);
    for (let i = 0; i < 6; i++) C.versionTap(5000 + i * 100);
    expect(C.versionTap(5700).toggled).toBe(true); expect(C.cheatsEnabled()).toBe(false);
  });
  it('slow taps do not count', () => {
    C.setCheatsEnabled(false);
    for (let i = 0; i < 20; i++) C.versionTap(i * (C.TAP_WINDOW_MS + 1));
    expect(C.cheatsEnabled()).toBe(false);
  });
  it('with the menu off every action refuses and the save stays unmarked', () => {
    C.setCheatsEnabled(false);
    for (const r of [C.setCredits(5), C.setHull('aegis'), C.addCommodity('food', 1), C.setRank(5), C.advanceClock(1), C.revealMap(), C.teleport({ sys: 1 }), C.completeObjective()]) expect(r.ok).toBe(false);
    expect(P.dev).toBeUndefined(); expect(P.credits).toBe(6000);
  });
  it('the version shown matches package.json', () => { expect(APP_VERSION).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version); });
});

describe('travel', () => {
  it('teleports to a system, drops a trip, and marks the save dev', () => {
    P.routeTo = 9; const to = galaxy().find(s => s.id !== P.sys && !s.dark)!.id;
    const r = C.teleport({ sys: to }); expect(r.ok).toBe(true);
    expect(P.sys).toBe(to); expect(P.routeTo).toBeNull(); expect(P.pos).toBeNull(); expect(P.visited).toContain(to); expect(P.dev).toBe(true);
  });
  it('teleports beside any body, and to a coordinate', () => {
    const det = systemDetail(5); const b = det.bodies.find(x => x.kind === 'station') ?? det.bodies[1];
    expect(C.teleport({ sys: 5, body: b.id }).ok).toBe(true);
    expect(P.sys).toBe(5); expect(Math.hypot(P.pos!.x - b.x, P.pos!.z - b.z)).toBeLessThan(b.radius + 200);
    expect(C.teleport({ sys: 6, x: 123, z: -45 }).ok).toBe(true); expect(P.pos).toEqual({ x: 123, z: -45 });
  });
  it('in the real layout a body is the frame and the offset is relative to it', () => {
    setLayout('real'); newPlayer('Dev', 0, 'real'); C.setCheatsEnabled(true);
    const b = systemDetail(3).bodies[2]; expect(C.teleport({ sys: 3, body: b.id }).ok).toBe(true);
    expect(P.frame).toBe(b.id); expect(P.pos!.x).toBeGreaterThan(b.radius);
    expect(C.teleport({ sys: 3, x: 10, z: 20 }).ok).toBe(true); expect(P.frame).toBe(systemDetail(3).bodies[0].id); expect(P.pos).toEqual({ x: 10, z: 20 });
  });
  it('rejects unknown systems, bodies and bad coordinates without moving', () => {
    const at = P.sys;
    expect(C.teleport({ sys: 99999 }).ok).toBe(false); expect(C.teleport({ sys: 4, body: 'nope' }).ok).toBe(false); expect(C.teleport({ sys: 4, x: NaN, z: 0 }).ok).toBe(false);
    expect(P.sys).toBe(at); expect(P.dev).toBeUndefined();
  });
  it('finds systems by name, partial name and id at 180 systems', () => {
    const s = galaxy()[42]; expect(C.searchSystems(s.name)[0].id).toBe(42);
    expect(C.searchSystems(s.name.slice(1, 4).toUpperCase()).some(h => h.id === 42)).toBe(true);
    expect(C.searchSystems('#42')).toEqual([{ id: 42, name: s.name }]); expect(C.searchSystems('9999')).toEqual([]);
    expect(C.searchSystems('').length).toBeGreaterThan(0);
  });
});

describe('search stays bounded at every galaxy size', () => {
  for (const size of GALAXY_SIZES.filter(n => n > LEGACY_SIZE)) {
    it(`${size.toLocaleString()} systems: id, whole name and neighbourhood, no galaxy scan`, () => {
      setGalaxySize(size); const home = homeSystemId(); newPlayer('Dev', home); C.setCheatsEnabled(true);
      let far = Math.floor(size * 0.77) + 3; while (!galaxy()[far]) far++; const name = systemName(far);
      const before = generatedSectors();
      expect(C.searchSystems(String(far))[0]).toEqual({ id: far, name });
      const t0 = performance.now(); const byName = C.searchSystems(name);
      if (size > 10000) expect(byName[0]).toEqual({ id: far, name }); // an exact name is inverted, never searched for
      else expect(byName.some(h => h.id === far)).toBe(true);
      expect(performance.now() - t0).toBeLessThan(1500);
      expect(generatedSectors() - before).toBeLessThan(30); // a handful of sectors, never the galaxy
      expect(C.searchSystems('').length).toBeGreaterThan(0);
      const r = C.teleport({ sys: far }); expect(r.ok).toBe(true); expect(P.sys).toBe(far);
      const body = systemDetail(far).bodies[1]; expect(C.teleport({ sys: far, body: body.id }).ok).toBe(true);
      void scaleWork; void galaxySize;
    });
  }
});

describe('purse, hull and modules', () => {
  it('sets credits exactly, clamped to the save limits', () => {
    expect(C.setCredits(123456).ok).toBe(true); expect(P.credits).toBe(123456);
    C.setCredits(-5); expect(P.credits).toBe(0); C.setCredits(1e15); expect(P.credits).toBe(1e12); expect(C.setCredits(NaN).ok).toBe(false);
  });
  it('switches to every hull, keeps what fits, and fills hull and fuel', () => {
    for (const d of SHIPS) {
      expect(C.setHull(d.id).ok).toBe(true);
      expect(P.ship).toBe(d.id); expect(P.mods.length).toBeGreaterThan(0);
      const st = computeStats(d, P.mods); expect(st.powerFree).toBeGreaterThanOrEqual(0); expect(P.hull).toBe(st.hullMax); expect(P.fuel).toBe(st.fuelMax);
    }
    expect(C.setHull('nope').ok).toBe(false);
  });
  it('installs any module in a free slot, else replaces one of its kind, or the slot asked for', () => {
    const had = P.mods.length; const free = MODULES.find(m => m.slot === 'U' && m.size <= SHIP[P.ship].size)!;
    C.setHull('aegis');
    const before = P.mods.slice(); expect(C.installAnyModule(free.id).ok).toBe(true);
    expect(P.mods).toContain(free.id); expect(P.mods.length).toBeGreaterThanOrEqual(Math.min(before.length, had));
    const big = MODULES.reduce((a, m) => (m.size > a.size ? m : a)); // larger than the hull: size and power are ignored
    expect(C.installAnyModule(big.id, 0).ok).toBe(true); expect(P.mods[0]).toBe(big.id);
    expect(C.installAnyModule(big.id, 99).ok).toBe(false); expect(C.installAnyModule('nope').ok).toBe(false);
  });
});

describe('goods', () => {
  it('adds a commodity to the hold up to what fits, or to storage without limit', () => {
    expect(C.addCommodity('food', 3).ok).toBe(true); expect(P.cargo.food).toBe(3);
    expect(C.addCommodity('food', 1e6).ok).toBe(true); expect(cargoUsed()).toBeLessThanOrEqual(stats().cargo);
    expect(C.addCommodity('food', 5000).ok).toBe(false); // hold now full
    const site = allSites(P.sys)[0].id; expect(C.addCommodity('ferrous', 5000, site).ok).toBe(true); expect(storeAt(site).cargo.ferrous).toBe(5000);
    expect(C.addCommodity('nope', 1).ok).toBe(false); expect(C.addCommodity('food', 0).ok).toBe(false); expect(C.addCommodity('food', 1, 'no:site').ok).toBe(false);
  });
  it('adds fabricated items and puts modules in storage', () => {
    const { catalogue } = C; const it0 = catalogue().items[0];
    expect(C.addItem(it0.id, 4).ok).toBe(true); expect(P.jobs.stock[it0.id]).toBe(4); expect(C.addItem('nope', 1).ok).toBe(false);
    const site = allSites(P.sys)[0].id; expect(C.addModuleToStorage(MODULES[3].id, site).ok).toBe(true); expect(storeAt(site).mods).toContain(MODULES[3].id);
    expect(C.addModuleToStorage('nope', site).ok).toBe(false); expect(C.addModuleToStorage(MODULES[3].id, 'x').ok).toBe(false);
  });
});

describe('standing, rank and crew', () => {
  it('sets faction reputation within -100..100', () => {
    const f = Object.keys(FACTION)[0]; expect(C.setRep(f, 80).ok).toBe(true); expect(P.rep[f]).toBe(80);
    C.setRep(f, -500); expect(P.rep[f]).toBe(-100); expect(C.setRep('nope', 1).ok).toBe(false);
  });
  it('sets pilot rank exactly', () => {
    for (const r of [1, 7, 20]) { expect(C.setRank(r).ok).toBe(true); expect(rankOf(P)).toBe(r); }
    expect(C.setRank(0).ok).toBe(false); expect(C.setRank(21).ok).toBe(false);
  });
  it('sets crew levels, for one or all, and says when there is no crew', () => {
    expect(C.setCrewLevel(5).ok).toBe(false);
    P.assets.crew.push({ id: 'c1', name: 'A', portrait: 1, role: 'pilot', skill: 1, xp: 0, wage: 1, morale: 50, traits: [], ship: 'flag', at: '', hiredDay: 1, unpaid: 0 }, { id: 'c2', name: 'B', portrait: 2, role: 'gunner', skill: 2, xp: 0, wage: 1, morale: 50, traits: [], ship: 'flag', at: '', hiredDay: 1, unpaid: 0 });
    expect(C.setCrewLevel(9, 'c1').ok).toBe(true); expect(P.assets.crew.map(c => c.skill)).toEqual([9, 2]);
    expect(C.setCrewLevel(10).ok).toBe(true); expect(P.assets.crew.map(c => c.skill)).toEqual([10, 10]);
    expect(C.setCrewLevel(11).ok).toBe(false); expect(C.setCrewLevel(3, 'zz').ok).toBe(false);
  });
});

describe('clock, map and toggles', () => {
  it('advances the galaxy clock by hours and days, and rejects nonsense', () => {
    const d0 = gameDay(); expect(C.advanceClock(24 * 5).ok).toBe(true); expect(gameDay()).toBe(d0 + 5);
    const e = P.gclock.epoch; C.advanceClock(12); expect(e - P.gclock.epoch).toBe(DAY_MS / 2);
    expect(C.advanceClock(0).ok).toBe(false); expect(C.advanceClock(-3).ok).toBe(false); expect(C.advanceClock(1e9).ok).toBe(false);
    expect(P.lastTick).toBe(gameDay()); // the world caught up
  });
  it('reveal, invulnerability and infinite fuel toggle and stick', () => {
    expect(mapRevealed()).toBe(false); C.revealMap(); expect(mapRevealed()).toBe(true); C.revealMap(); expect(mapRevealed()).toBe(false);
    C.setInvulnerable(true); expect(godMode()).toBe(true); C.setInvulnerable(false); expect(godMode()).toBe(false);
    P.fuel = 0.1; C.setInfiniteFuel(true); expect(infiniteFuel()).toBe(true); expect(P.fuel).toBe(computeStats(SHIP[P.ship], P.mods).fuelMax);
    C.setInfiniteFuel(false); expect(infiniteFuel()).toBe(false);
  });
  it('the toggles survive a save round trip', () => {
    C.revealMap(true); C.setInvulnerable(true);
    const p = migrateSave(JSON.parse(JSON.stringify(P)))!; expect(p.dev).toBe(true); expect(p.looted['dev:god']).toBe(1); expect(p.looted['dev:reveal']).toBe(1);
  });
  it('the arena holds an invulnerable ship at full hull under fire, and keeps the tank full', () => {
    const a = new Arena(); C.setInvulnerable(true); C.setInfiniteFuel(true); a.load(P.sys);
    const p = a.player; p.hull = 1; P.fuel = 0; a.step(); expect(p.hull).toBe(p.st.hullMax); expect(P.fuel).toBe(p.st.fuelMax);
    C.setInvulnerable(false); C.setInfiniteFuel(false);
  });
});

describe('story', () => {
  it('starts any campaign mission whatever its act or requirements, once', () => {
    const late = story().campaign.filter(m => m.act === 3).pop()!;
    expect(C.startCampaignMission(late.id).ok).toBe(true);
    expect(activeMissions().map(m => m.id)).toContain(late.id); expect(P.story.act).toBeGreaterThanOrEqual(3);
    expect(C.startCampaignMission(late.id).ok).toBe(false); expect(C.startCampaignMission('nope').ok).toBe(false);
  });
  it('completes the current objective of a campaign mission, then of a contract', () => {
    expect(C.completeObjective().ok).toBe(false);
    const m = story().campaign.find(x => x.objective.kind !== 'dialogue')!; C.startCampaignMission(m.id);
    expect(P.story.obj[m.id].met).toBe(false); expect(C.completeObjective().ok).toBe(true); expect(P.story.obj[m.id].met).toBe(true);
    expect(C.completeObjective().ok).toBe(false);
    P.missions.push({ id: 'k1', type: 'delivery', title: 'T', desc: '', faction: Object.keys(FACTION)[0], reward: 1000, deadline: gameDay() - 3, destSys: 1, destName: 'X', destSite: '1:0/0', cargo: { id: 'food', qty: 1 } });
    const c0 = P.credits; expect(C.completeObjective().ok).toBe(true); expect(P.missions).toHaveLength(0); expect(P.credits).toBeGreaterThan(c0);
  });
  it('starts any event chain at its first step, even one already finished', () => {
    const c = C.catalogue().chains[0]; P.story.seen.push(c.id);
    expect(C.startChainNow(c.id).ok).toBe(true); expect(P.story.chains[c.id]).toBeTruthy(); expect(P.story.seen).not.toContain(c.id);
    expect(C.startChainNow('nope').ok).toBe(false);
  });
  it('starts every catalogue anomaly in the current system, replaying one already investigated', () => {
    const list = C.catalogue().anomalies; expect(list.length).toBeGreaterThan(0);
    for (const a of list) {
      const r = C.startAnomaly(a.id); expect(r.ok, a.id).toBe(true);
      const c = contactsIn(P.sys).find(x => x.def.id === a.id)!; expect(c, a.id).toBeTruthy();
      expect(P.looted['xp:seen:' + c.id]).toBe(1); expect(isInvestigated(c.id)).toBe(false);
      P.looted['xp:done:' + c.id] = gameDay(); expect(isInvestigated(c.id)).toBe(true);
      expect(C.startAnomaly(a.id).ok).toBe(true); expect(isInvestigated(c.id)).toBe(false);   // replayed
    }
    expect(C.startAnomaly('nope').ok).toBe(false);
  });
  it('infinite fuel lets an interstellar trip cost more than a full tank, and does not drain it', () => {
    // ISL-145: supercruise is the flown drive, so the trips are quoted and started as the drive does (flown = true).
    C.setInfiniteFuel(false); P.fuel = computeStats(SHIP[P.ship], P.mods).fuelMax;
    const tank = P.fuel; let far: number | null = null, cost = 0;
    for (const s of galaxy()) { if (s.id === P.sys) continue; const q = quote('supercruise', { k: 'sys', id: s.id }, 'interstellar', undefined, true); if (q.fuel > tank) { far = s.id; cost = q.fuel; break; } }
    expect(far, 'a trip dearer than one tank').not.toBeNull();
    const to = { k: 'sys', id: far! } as const;
    expect(quote('supercruise', to, 'interstellar', undefined, true).why).toMatch(/Needs .* fuel/);
    C.setInfiniteFuel(true); P.fuel = 0;
    const q = quote('supercruise', to, 'interstellar', undefined, true); expect(q.why).not.toMatch(/Needs .* fuel/); expect(cost).toBeGreaterThan(tank);
    P.credits = 1e9; expect(depart(q, true).ok).toBe(true); expect(P.fuel).toBe(0);
  });
  it('lists every kind of thing the menu can offer', () => {
    const c = C.catalogue(); for (const k of Object.keys(c) as (keyof typeof c)[]) expect(c[k].length, k).toBeGreaterThan(0);
    expect(c.ships.length).toBe(SHIPS.length); expect(c.modules.length).toBe(MODULES.length); void MODULE;
  });
});

describe('save format', () => {
  it('the new version has its migration, and a v11 save loads unmarked', () => {
    expect(MIGRATIONS.length).toBe(SAVE_VERSION - 1); expect(SAVE_VERSION).toBe(16);   // ISL-148 added v13, ISL-144 v14 (arcs), ISL-145 v15 (formed galaxy), ISL-147 v16 (placed orbits)
    const v11 = { ...JSON.parse(JSON.stringify(P)), v: 11 }; delete v11.dev;
    expect(migrateRaw(v11)!.dev).toBe(false);
    const p = migrateSave(v11)!; expect(p.v).toBe(SAVE_VERSION); expect(p.dev).toBeUndefined(); expect(p.credits).toBe(P.credits);
  });
  it('a game the menu changed keeps its dev mark through a save, and anything but true is dropped', () => {
    C.setCredits(77);
    const p = migrateSave(JSON.parse(JSON.stringify(P)))!; expect(p.dev).toBe(true); expect(p.credits).toBe(77);
    for (const bad of ['yes', 1, {}, null]) expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), dev: bad })!.dev).toBeUndefined();
  });
});
