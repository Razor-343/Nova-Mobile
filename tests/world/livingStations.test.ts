// ISL-195: living stations. Time runs while docked (the flight sim keeps stepping at the normal rate, by rule nothing hurts the docked
// ship), and every station, base and settlement has a deterministic profile from its location, faction and security.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { newPlayer, P, setPlayer } from '../../src/sim/game/state';
import { migrateSave } from '../../src/save/migrate';
import { Arena, DEFAULT_BUDGETS, type SimShip } from '../../src/sim/game/arena';
import { SHIP } from '../../src/content/tables';
import { SIM_DT } from '../../src/sim/units';
import { allSites, galaxy, systemDetail, STATION_TYPES, SITE_SERVICES, type Body } from '../../src/sim/game/galaxy';
import { setWallClock, gameDay, wallNow, DAY_MS } from '../../src/sim/clock';
import { securityOf, bandOf } from '../../src/sim/game/security';
import { deriveProfile, siteProfile, validateStationProfiles, coreOf, type ProfileInput, type StationProfile } from '../../src/sim/game/stationProfile';
import { POP_BANDS, UPGRADE_MAX } from '../../src/content/data/stationProfiles';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

function fresh(): { a: Arena; station: Body } {
  newPlayer('Tester', 0); P.clock = 100; P.pos = null; P.hull = 1e9;
  const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
  for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT); // no traffic: the scenario is what the test puts there
  const station = a.det.bodies.find(b => b.kind === 'station')!;
  const p = a.player; p.x = station.x + station.radius + 60; p.z = station.z; p.vx = p.vz = 0; a.step(SIM_DT);
  return { a, station };
}
/** A hostile pirate hunting the player, `d` gu away. */
function pirateAt(a: Arena, d: number): SimShip {
  const p = a.player, s = a.spawn('pirate', 'redwake', p.x + d, p.z, SHIP['skiff'] ?? undefined);
  s.angry = true; s.hunt = true; s.ai!.tgt = p; s.ai!.state = 'attack'; return s;
}

describe('time while docked', () => {
  it('the system steps at the same rate docked as in flight: same fixed steps, same sim clock', () => {
    const run = (dock: boolean) => {
      const { a, station } = fresh(); if (dock) a.dock(station);
      const t0 = a.sim.tick, c0 = P.clock;
      for (let i = 0; i < 600; i++) a.advance(1 / 60);
      return { steps: a.sim.tick - t0, clock: P.clock - c0 };
    };
    const flying = run(false), docked = run(true);
    expect(docked.steps).toBe(600); expect(docked).toEqual(flying);
    expect(docked.clock).toBeCloseTo(10, 6);
  });
  it('the galaxy clock does not care whether you are docked: it is wall time', () => {
    const { a, station } = fresh(); a.dock(station);
    const base = wallNow(); let now = base; setWallClock(() => now);
    try { const d0 = gameDay(); now = base + 3 * DAY_MS; for (let i = 0; i < 60; i++) a.advance(1 / 60); expect(gameDay()).toBe(d0 + 3); }
    finally { setWallClock(() => 1_800_000_000_000); }
  });
  it('the docked ship rides with the station as it orbits, and is free again after undock', () => {
    const { a, station } = fresh(); const p = a.player;
    a.dock(station); const off = [p.x - station.x, p.z - station.z], at0 = [station.x, station.z];
    a.input.up = true; // thrust is ignored in the clamp
    for (let i = 0; i < 60 * 30; i++) a.advance(1 / 60);
    expect(Math.hypot(station.x - at0[0], station.z - at0[1]), 'the station moved').toBeGreaterThan(0.01);
    expect(p.x - station.x).toBeCloseTo(off[0], 6); expect(p.z - station.z).toBeCloseTo(off[1], 6); expect(Math.hypot(p.vx, p.vz)).toBe(0);
    a.undock(); for (let i = 0; i < 60; i++) a.advance(1 / 60);
    expect(Math.hypot(p.vx, p.vz), 'thrust works again').toBeGreaterThan(1);
  });
  it('a docked ship cannot be attacked: shots pass by, damage is refused, hunters let go; undocked the same shot hits', () => {
    const { a, station } = fresh(); const p = a.player; a.dock(station);
    const hull0 = p.hull, sh0 = p.shield;
    a.damage(p, 500, null, null); expect([p.hull, p.shield]).toEqual([hull0, sh0]);
    const hunter = pirateAt(a, 600);
    for (let k = 0; k < 6; k++) { a.sim.projectiles.spawn(p.x - 300, p.z, 5000, 0, 1, 2, 2, 0, hunter.id); for (let i = 0; i < 12; i++) a.step(SIM_DT); }
    for (let i = 0; i < 60 * 20; i++) a.advance(1 / 60); // let the pirate's own guns try for 20 s
    expect([p.hull, p.shield]).toEqual([hull0, sh0]);
    expect(hunter.dead || hunter.ai!.tgt !== p, 'the hunter dropped the docked ship as a target').toBe(true);
    // Control: the same shot hits once the ship has left the dock.
    a.undock(); for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
    const shooter = pirateAt(a, 600); a.step(SIM_DT);
    a.sim.projectiles.spawn(p.x - 300, p.z, 5000, 0, 1, 2, 2, 0, shooter.id); for (let i = 0; i < 12; i++) a.step(SIM_DT);
    expect(p.hull + p.shield).toBeLessThan(hull0 + sh0);
  });
  it('docked, the audio hears no flight state (the docked music stays on); undocked it does again', async () => {
    const { bus } = await import('../../src/core/events');
    const { a, station } = fresh(); let n = 0; const off = bus.on('flightState', () => { n++; });
    try { a.dock(station); for (let i = 0; i < 120; i++) a.advance(1 / 60); expect(n).toBe(0); a.undock(); for (let i = 0; i < 60; i++) a.advance(1 / 60); expect(n).toBeGreaterThan(0); }
    finally { off(); }
  });
  it('loading a system clears the dock', () => {
    const { a, station } = fresh(); a.dock(station); a.load(P.sys, -1); expect(a.docked).toBeNull();
  });
});

const npc = (over: Partial<Extract<ProfileInput, { kind: 'npc' }>> = {}): ProfileInput => ({ kind: 'npc', id: 'st-1', type: 'tradehub', faction: 'independent', services: STATION_TYPES.tradehub.services, security: 0.5, core: 0.5, tech: 3, capital: false, ...over });
/** Every station and settlement profile in the galaxy. */
function all(): { p: StationProfile; type: string }[] {
  const out: { p: StationProfile; type: string }[] = [];
  for (const s of galaxy()) for (const b of systemDetail(s.id).bodies) for (const site of b.sites) { const p = siteProfile(site, b); if (p) out.push({ p, type: b.kind === 'station' ? b.sub : site.kind }); }
  return out;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

describe('station profiles', () => {
  it('the profile data validates', () => { expect(validateStationProfiles(Object.keys(STATION_TYPES), Object.keys(SITE_SERVICES).filter(k => k !== 'ruins' && k !== 'wild'))).toEqual([]); });
  it('is deterministic: the same input gives the same profile, and the galaxy gives the same profiles twice', () => {
    expect(deriveProfile(npc())).toEqual(deriveProfile(npc()));
    newPlayer('Tester', 0); const a = all(); newPlayer('Other', 3); const b = all();
    expect(b).toEqual(a); expect(a.length).toBeGreaterThan(100);
  });
  it('keeps to the shared contract: population, security and wealth 0..1, upgrade 0..3 whole, a condition', () => {
    newPlayer('Tester', 0);
    for (const { p } of all()) {
      for (const k of ['population', 'security', 'wealth'] as const) { expect(p[k], k).toBeGreaterThanOrEqual(0); expect(p[k], k).toBeLessThanOrEqual(1); }
      expect(Number.isInteger(p.upgrade) && p.upgrade >= 0 && p.upgrade <= 3).toBe(true); expect(['patched', 'worn', 'clean']).toContain(p.condition);
    }
  });
  it('two stations of one type differ by id (a little), not by call order', () => {
    const ps = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => deriveProfile(npc({ id })).headcount);
    expect(new Set(ps).size).toBeGreaterThan(1);
  });
  it('higher security, nearer the core, higher tech and a capital each mean a bigger, better station', () => {
    const at = (o: Partial<Extract<ProfileInput, { kind: 'npc' }>>) => deriveProfile(npc(o));
    for (const [lo, hi] of [[{ security: -0.8 }, { security: 1 }], [{ core: 0 }, { core: 1 }], [{ tech: 1 }, { tech: 5 }], [{ capital: false }, { capital: true }]] as const) {
      const a = at(lo), b = at(hi); expect(b.population, JSON.stringify(hi)).toBeGreaterThan(a.population); expect(b.upgrade, JSON.stringify(hi)).toBeGreaterThanOrEqual(a.upgrade);
    }
    expect(at({ security: 1, core: 1, tech: 5 }).upgrade).toBeGreaterThan(at({ security: -1, core: 0, tech: 1 }).upgrade);
    // A patched null-sec pirate den is poor and grimy; a flagship in high-sec is rich and clean.
    const poor = at({ security: -1, core: 0, tech: 1, faction: 'redwake', type: 'pirate' }), rich = at({ security: 1, core: 1, tech: 5, faction: 'concord', capital: true });
    expect(poor.condition).toBe('patched'); expect(rich.condition).toBe('clean'); expect(rich.wealth).toBeGreaterThan(poor.wealth);
    expect([poor.upgrade, rich.upgrade]).toEqual([0, UPGRADE_MAX]);
  });
  it('the owning faction matters: a Concord hub outclasses a Driftborn one in the same place', () => {
    const c = deriveProfile(npc({ faction: 'concord' })), d = deriveProfile(npc({ faction: 'drift' }));
    expect(c.population).toBeGreaterThan(d.population); expect(c.upgrade).toBeGreaterThanOrEqual(d.upgrade);
    const ids = Array.from({ length: 30 }, (_, k) => `st-${k}`), up = (f: string) => mean(ids.map(id => deriveProfile(npc({ id, faction: f })).upgrade));
    expect(up('concord')).toBeGreaterThan(up('drift')); expect(c.wealth).toBeGreaterThan(d.wealth); expect(c.accent).not.toBe(d.accent);
  });
  it('across the galaxy: high-sec stations are on average more populous and better built than low-sec, and low-sec than null-sec; every band and level occurs', () => {
    newPlayer('Tester', 0); const ps = all().map(x => x.p);
    const by = (band: string) => ps.filter(p => p.secBand === band);
    const [h, l, n] = ['high', 'low', 'null'].map(by);
    expect(h.length && l.length && n.length).toBeTruthy();
    expect(mean(h.map(p => p.population))).toBeGreaterThan(mean(l.map(p => p.population)));
    expect(mean(l.map(p => p.population))).toBeGreaterThan(mean(n.map(p => p.population)));
    expect(mean(h.map(p => p.upgrade))).toBeGreaterThan(mean(l.map(p => p.upgrade)));
    expect(mean(l.map(p => p.upgrade))).toBeGreaterThan(mean(n.map(p => p.upgrade)));
    expect(new Set(ps.map(p => p.band)).size).toBe(POP_BANDS.length);
    expect(new Set(ps.map(p => p.upgrade)).size).toBe(UPGRADE_MAX + 1);
    expect(new Set(ps.map(p => p.condition)).size).toBe(3);
    expect(mean(h.map(p => p.wealth))).toBeGreaterThan(mean(n.map(p => p.wealth)));
    // Settlement kinds keep their order: a city outnumbers a colony, a colony an outpost.
    const kind = (k: string) => mean(all().filter(x => x.type === k).map(x => x.p.population));
    expect(kind('city')).toBeGreaterThan(kind('colony')); expect(kind('colony')).toBeGreaterThan(kind('outpost'));
  });
  it('reads the real security and location of its system', () => {
    newPlayer('Tester', 0);
    const s = galaxy().find(x => allSites(x.id).some(y => y.kind === 'station'))!, site = allSites(s.id).find(y => y.kind === 'station')!;
    const b = systemDetail(s.id).bodies[site.bodyIdx], p = siteProfile(site, b)!;
    expect(p.security).toBeCloseTo((securityOf(s.id) + 1) / 2, 6); expect(p.secBand).toBe(bandOf(securityOf(s.id))); expect(p.core).toBe(coreOf(s.id)); expect(p.faction).toBe(site.faction);
    expect(p.services).toEqual(site.services);
  });
  it('a player holding grows with its built modules; modules still being built do not count', () => {
    const pl = (mods: string[], building: string[] = []): ProfileInput => ({ kind: 'player', id: 'h1', services: ['fuel'], security: 0.5, core: 0.5, staff: 2,
      modules: mods.map(id => ({ id, state: building.includes(id) ? 'building' as const : 'built' as const, level: 1 })) });
    const one = deriveProfile(pl(['core'])), six = deriveProfile(pl(['core', 'dock', 'habitat', 'storage', 'market', 'factory'])), half = deriveProfile(pl(['core', 'dock', 'habitat', 'storage', 'market', 'factory'], ['habitat', 'market', 'factory']));
    expect(one.owner).toBe('player'); expect(one.faction).toBe('player'); expect(one.upgrade).toBe(0);
    expect(six.headcount).toBeGreaterThan(half.headcount); expect(half.headcount).toBeGreaterThan(one.headcount);
    expect(six.upgrade).toBeGreaterThan(half.upgrade); expect(six.bandIndex).toBeGreaterThan(one.bandIndex);
    // Security and location do not change a player's station (it is what you built).
    expect(deriveProfile({ ...pl(['core', 'dock']), security: -1, core: 0 }).headcount).toBe(deriveProfile(pl(['core', 'dock'])).headcount);
  });
  it('save compatibility: old saves load, and their profiles regenerate the same on every load (nothing is saved)', () => {
    for (const f of ['save-v1.json', 'save-v8-m55.json']) {
      const load = () => { const p = migrateSave(JSON.parse(readFileSync(`tests/fixtures/${f}`, 'utf8')))!; expect(p, f).toBeTruthy(); setPlayer(p); return all(); };
      const first = load(); newPlayer('Between', 2); all(); const again = load(); // another game in between must not leak into it
      expect(first.length, f).toBeGreaterThan(100); expect(again, f).toEqual(first);
      expect(JSON.stringify(P), f).not.toMatch(/"(population|headcount|upgrade|bandIndex|docked)"/);
    }
  });
});
