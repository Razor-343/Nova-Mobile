// ISL-62 (addendum C1): the sensor model. Detection ranges, the ping, narrowing, module effects, mission markers, and the AI
// noticing a pinging player. Pure rules first (synthetic objects), then the live Arena.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { newPlayer, P } from '../src/sim/game/state';
import { migrateSave } from '../src/save/migrate';
import { MODULES } from '../src/content/tables';
import { SENSOR_MODULES, CHANNELS, PING, NARROW, SIGS, validateSensors } from '../src/content/data/sensors';
import { SensorSuite, sensorProfile, passiveRange, pingRange, pingReach, easyRatio, pingCost, type SpaceObject } from '../src/sim/game/sensors';
import { Arena, DEFAULT_BUDGETS } from '../src/sim/game/arena';
import { SIM_DT } from '../src/sim/units';
import { gatherObjects, registerMissionSites, livePos } from '../src/sim/game/sensorObjects';
import { contactsIn } from '../src/sim/game/exploration';
import { galaxy } from '../src/sim/game/galaxy';
import { detect, emRange } from '../src/sim/ai/sensors';
import { gameDay } from '../src/sim/clock';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

const BASE = ['reactor1', 'pulse1', 'shield1', 'thruster1', 'cargo1', 'scanner1'];
const obj = (id: string, x: number, z: number, sig: Partial<SpaceObject['sig']> = {}, o: Partial<SpaceObject> = {}): SpaceObject => ({
  id, kind: 'derelict', name: id, x, z, radius: 60, sig: { heat: 0.04, radar: 1.4, emission: 0, metal: 2.4, rad: 0.15, transponder: false, ...sig }, ...o,
});
const prof = (mods = BASE, scan = 1) => sensorProfile(mods, scan);
beforeEach(() => { newPlayer('Tester', 0); });

describe('content', () => {
  it('passes the validator against the real module families', () => {
    const marks: Record<string, number> = {};
    for (const m of MODULES) marks[m.fam] = Math.max(marks[m.fam] ?? 0, Number(m.id.slice(m.fam.length)) || 0);
    expect(validateSensors(marks)).toEqual([]);
  });
  it('the validator rejects a family that is not a module, a wrong mark count and a falling gain', () => {
    expect(validateSensors({ scanner: 3 }).some(e => e.includes("'telescope' is not a module family"))).toBe(true);
    const all: Record<string, number> = { scanner: 3, telescope: 3, sar: 3, gamma: 3, sigint: 3, magnet: 3 };
    expect(validateSensors(all)).toEqual([]);
    expect(validateSensors({ ...all, sar: 2 }).some(e => e.includes('sar'))).toBe(true);
    SENSOR_MODULES[0].effects[0].gain = [0.3, 0.2, 0.1];
    expect(validateSensors(all).some(e => e.includes('must not fall'))).toBe(true);
    SENSOR_MODULES[0].effects[0].gain = [0.1, 0.2, 0.3];
  });
  it('each sensor module in the data adds a detection type or a range bonus', () => {
    for (const fam of ['scanner', 'telescope', 'sar', 'gamma', 'sigint', 'magnet']) {
      const bare = prof(BASE.filter(m => !m.startsWith(fam)));
      const fit = prof([...BASE.filter(m => !m.startsWith(fam)), `${fam}1`]);
      const changed = Object.keys(CHANNELS).some(c => fit.ch[c as keyof typeof fit.ch].passive > bare.ch[c as keyof typeof bare.ch].passive || fit.ch[c as keyof typeof fit.ch].active > bare.ch[c as keyof typeof bare.ch].active);
      expect(changed, fam).toBe(true);
    }
  });
});

describe('profile and ranges', () => {
  it('a bare hull has IR and emission passively and radar on the ping only', () => {
    const p = prof(['reactor1']);
    expect(p.ch.ir.passive).toBeGreaterThan(0); expect(p.ch.emission.passive).toBeGreaterThan(0); expect(p.ch.radar.passive).toBe(0);
    expect(p.ch.mag.active).toBe(0); expect(p.ch.gamma.active).toBe(0);
  });
  it('higher marks reach further; modules open channels', () => {
    expect(prof([...BASE, 'sar3']).ch.radar.active).toBeGreaterThan(prof([...BASE, 'sar1']).ch.radar.active);
    expect(prof(BASE).ch.gamma.active).toBe(0); expect(prof([...BASE, 'gamma1']).ch.gamma.active).toBeGreaterThan(0);
    expect(prof([...BASE, 'magnet2']).ch.mag.active).toBeGreaterThan(0);
    expect(prof([...BASE, 'sigint2']).ch.emission.passive).toBeGreaterThan(prof(BASE).ch.emission.passive);
    expect(prof([...BASE, 'telescope2']).ch.ir.passive).toBeGreaterThan(prof(BASE).ch.ir.passive);
  });
  it('range grows with signature and with scan strength', () => {
    const p = prof();
    expect(passiveRange(p, 'ir', 4)).toBeCloseTo(passiveRange(p, 'ir', 1) * 2, 3);
    expect(pingRange(prof(BASE, 2), 'radar', 1)).toBeCloseTo(pingRange(prof(BASE, 1), 'radar', 1) * 2, 3);
    expect(pingReach(prof(BASE, 3))).toBeGreaterThan(pingReach(prof(BASE, 1)));
  });
});

describe('passive picture', () => {
  const run = (objs: SpaceObject[], mods = BASE) => { const s = new SensorSuite(); s.sense(prof(mods), 0, 0, objs); return s; };
  it('transponder objects are always shown, however far', () => {
    const st = obj('b:st', 90000, 0, { transponder: true, heat: 4, emission: 6 }, { kind: 'station', name: 'Haven' });
    const s = run([st]); const v = s.view(0, 0);
    expect(v).toHaveLength(1); expect(v[0].resolved).toBe(true); expect(v[0].label).toBe('Haven'); expect(v[0].via).toBe('transponder');
  });
  it('a hot object inside passive range is an unidentified contact with a bearing and a distance band', () => {
    const h = obj('s:1', 3000, 0, { heat: 1, radar: 1, emission: 0.5 }, { kind: 'ship', moving: true, name: 'Hauler' });
    const s = run([h]); const v = s.view(0, 0)[0];
    expect(v.resolved).toBe(false); expect(v.label).toBe('Unidentified contact'); expect(v.kind).toBe('unknown');
    expect(v.bearing).toBeCloseTo(0, 0); expect(v.lo).toBeLessThan(3000); expect(v.hi).toBeGreaterThan(3000); expect(v.signalPct).toBeGreaterThan(0);
  });
  it('the same object just outside passive range is not shown', () => {
    const range = passiveRange(prof(), 'ir', 1);
    expect(run([obj('s:1', range + 200, 0, { heat: 1, emission: 0 }, { kind: 'ship', moving: true })]).view(0, 0)).toHaveLength(0);
  });
  it('a cold derelict is hidden passively at any distance short of visual range, and not even a hot reading reaches it', () => {
    for (const d of [1500, 2000, 6000, 20000]) expect(run([obj('x', d, 0)]).view(0, 0), String(d)).toHaveLength(0);
  });
  it('anything within visual range is simply seen', () => {
    const v = run([obj('x', NARROW.visual - 50, 0)]).view(0, 0); expect(v).toHaveLength(1); expect(v[0].resolved).toBe(true);
  });
  it('a quiet emitter is heard at long range by a signals array, and not by a bare hull', () => {
    const e = obj('x:beacon', 7000, 0, { emission: 0.5, heat: 0.02 }, { kind: 'scansite' });
    expect(run([e]).view(0, 0)).toHaveLength(0);
    expect(run([e], [...BASE, 'sigint3']).view(0, 0).length).toBe(1);
  });
  it('a ship that goes away or dies drops off the picture', () => {
    const h = obj('s:1', 1500, 0, { heat: 2, radar: 1 }, { kind: 'ship', moving: true });
    const s = new SensorSuite(); s.sense(prof(), 0, 0, [h]); expect(s.view(0, 0)).toHaveLength(1);
    s.sense(prof(), 0, 0, []); expect(s.view(0, 0)).toHaveLength(0);
  });
});

describe('active ping', () => {
  it('reveals a cold derelict inside ping range that passive sensors miss', () => {
    const d = obj('x', 9000, 0); const s = new SensorSuite(); const p = prof();
    s.sense(p, 0, 0, [d]); expect(s.view(0, 0)).toHaveLength(0);
    const r = s.ping(p, 0, 0, [d]); expect(r.ok).toBe(true);
    expect(s.view(0, 0)).toHaveLength(1);
  });
  it('one ping resolves an easy target outright (name, kind, exact position)', () => {
    const d = obj('x', 8000, 0, {}, { name: 'Dead hauler' }); const s = new SensorSuite(); s.ping(prof(), 0, 0, [d]);
    const v = s.view(0, 0)[0]; expect(v.resolved).toBe(true); expect(v.label).toBe('Dead hauler'); expect(v.x).toBe(8000); expect(v.lo).toBe(v.hi);
  });
  it('a target past the ping range is not revealed', () => {
    const p = prof(); const reach = pingRange(p, 'radar', 1.4);
    const s = new SensorSuite(); s.ping(p, 0, 0, [obj('x', reach + 500, 0)]); expect(s.view(0, 0)).toHaveLength(0);
  });
  it('a bigger or hotter target is reached further than a small cold one', () => {
    const p = prof(); const small = obj('a', 1, 0, { radar: 0.2 }), big = obj('b', 1, 0, { radar: 5 });
    const reach = (o: SpaceObject) => { let lo = 0, hi = 1e6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; const s = new SensorSuite(); s.ping(p, 0, 0, [{ ...o, x: m }]); if (s.tracks.size) lo = m; else hi = m; } return lo; };
    expect(reach(big)).toBeGreaterThan(reach(small) * 1.5);
  });
  it('a stronger scanner reaches further', () => {
    const o = obj('x', 40000, 0); const a = new SensorSuite(), b = new SensorSuite();
    a.ping(prof(BASE, 1), 0, 0, [o]); b.ping(prof(BASE, 4), 0, 0, [o]);
    expect(a.tracks.size).toBe(0); expect(b.tracks.size).toBe(1);
  });
  it('has a cooldown and the ring sweeps out to the full range', () => {
    const s = new SensorSuite(); const p = prof(); expect(s.ping(p, 0, 0, []).ok).toBe(true);
    expect(s.ping(p, 0, 0, []).ok).toBe(false); expect(s.pingBlock(100, 100)).toMatch(/recharging/);
    expect(s.sweepR).toBe(0);
    s.step(PING.sweepSeconds / 2); expect(s.sweepR).toBeGreaterThan(0); expect(s.sweepR).toBeLessThan(s.sweepMax);
    s.step(PING.sweepSeconds); expect(s.sweepR).toBe(-1);
    s.step(PING.cooldown); expect(s.pingBlock(100, 100)).toBe(''); expect(s.ping(p, 0, 0, []).ok).toBe(true);
  });
  it('costs power', () => { expect(pingCost(100)).toBe(PING.energy); expect(pingCost(10)).toBeLessThan(PING.energy); expect(new SensorSuite().pingBlock(1, 100)).toBe('Not enough power'); });
  it('raises the own signature, which fades back to normal', () => {
    const s = new SensorSuite(); expect(s.sigBoost()).toBe(1); expect(s.emission()).toBe(0);
    s.ping(prof(), 0, 0, []); expect(s.sigBoost()).toBeCloseTo(PING.sigBoost, 5); expect(s.emission()).toBeCloseTo(PING.emission, 5);
    s.step(PING.sigSeconds / 2); expect(s.sigBoost()).toBeLessThan(PING.sigBoost); expect(s.sigBoost()).toBeGreaterThan(1);
    s.step(PING.sigSeconds); expect(s.sigBoost()).toBe(1); expect(s.emission()).toBe(0);
  });
  it('keeps what it found in the save, so the log survives a reload', () => {
    const d = obj('x:7:x0', 6000, 0, {}, { kind: 'anomaly', contactId: '7:x0' }); const s = new SensorSuite(); s.ping(prof(), 0, 0, [d]);
    expect(P.looted['sn:found:x:7:x0']).toBeGreaterThan(0); expect(P.looted['xp:seen:7:x0']).toBe(1);
    const t = new SensorSuite(); t.sense(prof(), 0, 0, [d]); expect(t.view(0, 0)[0].via).toBe('logged');
  });
  it('magnetometer finds a ferrous wreck that radar alone reports faintly; gamma finds radiation', () => {
    const wreck = obj('w:1:0', 1, 0, { radar: 0.05, metal: 6, rad: 0 }, { kind: 'wreck' });
    const near = (mods: string[]) => { const s = new SensorSuite(); const p = prof(mods); let best = 0; for (let m = 500; m < 80000; m += 500) { const t = new SensorSuite(); t.ping(p, 0, 0, [{ ...wreck, x: m }]); if (t.tracks.size) best = m; } return best; };
    expect(near([...BASE, 'magnet3'])).toBeGreaterThan(near(BASE) * 1.5);
    const anom = obj('x:a', 1, 0, { radar: 0.01, rad: 3, metal: 0 }, { kind: 'anomaly' });
    const t0 = new SensorSuite(), t1 = new SensorSuite(); t0.ping(prof(BASE), 0, 0, [{ ...anom, x: 15000 }]); t1.ping(prof([...BASE, 'gamma2']), 0, 0, [{ ...anom, x: 15000 }]);
    expect(t0.tracks.size).toBe(0); expect(t1.tracks.size).toBe(1);
  });
  it('filters hide resolved contacts of a kind but never unidentified ones', () => {
    const a = obj('x', 5000, 0), b = obj('s', 3000, 0, { heat: 1, radar: 1 }, { kind: 'ship', moving: true });
    const s = new SensorSuite(); s.ping(prof(), 0, 0, [a]); s.sense(prof(), 0, 0, [a, b]);
    expect(s.view(0, 0).map(v => v.id)).toContain('x');
    s.setFilter('derelicts', false); expect(s.view(0, 0).map(v => v.id)).not.toContain('x'); expect(s.view(0, 0).map(v => v.id)).toContain('s');
    expect(s.view(0, 0, false).map(v => v.id)).toContain('x');
  });
});

describe('narrowing weak contacts', () => {
  // A faint return sits at ratio ~1.1: inside the ping range, but nowhere near enough to resolve.
  const faint = (d = 0, hard = 1): SpaceObject => { const p = prof(); const r = pingRange(p, 'radar', 1); return obj('x', d || r / 1.1, 0, { radar: 1 }, { hard }); };
  it('a faint contact gives a bearing, a distance band and a signal percentage, not a position', () => {
    const o = faint(); const s = new SensorSuite(); s.ping(prof(), 0, 0, [o]); const v = s.view(0, 0)[0];
    expect(v.resolved).toBe(false); expect(v.label).toBe('Unidentified contact');
    expect(v.signalPct).toBeGreaterThan(0); expect(v.signalPct).toBeLessThan(100);
    expect(v.hi - v.lo).toBeGreaterThan(o.x * 0.2); expect(o.x).toBeGreaterThan(v.lo); expect(o.x).toBeLessThan(v.hi);
    expect(v.x).not.toBe(o.x);
  });
  it('the same ping again from the same spot does not narrow it (no free information)', () => {
    const o = faint(); const s = new SensorSuite(); const p = prof(); s.ping(p, 0, 0, [o]); const a = s.view(0, 0)[0];
    s.step(PING.cooldown + 1); s.ping(p, 0, 0, [o]); const b = s.view(0, 0)[0]; expect(b.hi - b.lo).toBeCloseTo(a.hi - a.lo, 3);
  });
  it('pinging from a second position narrows the band, and the truth stays inside it', () => {
    const o = faint(); const s = new SensorSuite(); const p = prof(); s.ping(p, 0, 0, [o]);
    const w0 = s.view(0, 0)[0];
    s.step(PING.cooldown + 1); s.ping(p, 0, 6000, [o]);
    const v = s.view(0, 6000)[0]; const d = Math.hypot(o.x, o.z - 6000);
    expect(v.err).toBeLessThan(w0.err * 0.9);
    expect(d).toBeGreaterThanOrEqual(v.lo - 1); expect(d).toBeLessThanOrEqual(v.hi + 1);
  });
  it('closing in narrows it until it resolves, passively', () => {
    const o = faint(); const s = new SensorSuite(); const p = prof(); s.ping(p, 0, 0, [o]);
    let last = Infinity; let resolvedAt = -1;
    for (let x = 0; x < o.x; x += 250) {
      s.sense(p, x, 0, [o]); const v = s.view(x, 0)[0]; if (!v) continue;
      if (v.resolved) { resolvedAt = x; break; }
      expect(v.err).toBeLessThanOrEqual(last + 1e-6); last = v.err;
    }
    expect(resolvedAt).toBeGreaterThan(0);
    expect(o.x - resolvedAt).toBeGreaterThan(NARROW.visual + 250); // sharpened by the held return, well before it is in sight
  });
  it('closing in and pinging again resolves it well before visual range', () => {
    const o = faint(); const s = new SensorSuite(); const p = prof(); s.ping(p, 0, 0, [o]);
    s.step(PING.cooldown + 1); const x = o.x * 0.6; s.ping(p, x, 0, [o]);
    expect(s.view(x, 0)[0].resolved).toBe(true);
  });
  it('a harder target needs a clearer return than an easy one', () => {
    expect(easyRatio(obj('a', 1, 0, {}, { hard: 3 }))).toBeGreaterThan(easyRatio(obj('b', 1, 0)));
    const p = prof(); const e = obj('e', 1, 0, { radar: 1 }), h = obj('h', 1, 0, { radar: 1 }, { hard: 3 });
    const d = pingRange(p, 'radar', 1) / 1.8;
    const a = new SensorSuite(), b = new SensorSuite(); a.ping(p, 0, 0, [{ ...e, x: d }]); b.ping(p, 0, 0, [{ ...h, x: d }]);
    expect(a.view(0, 0)[0].resolved).toBe(true); expect(b.view(0, 0)[0]?.resolved ?? false).toBe(false);
  });
});

describe('AI sensors respect the ping', () => {
  it('the contact detector hears a ping emission and a boosted IR and radar signature at ranges it misses at rest', () => {
    const rest = detect(2000, 1, 1, 0, 0, 0); expect(rest).toBe(0);
    expect(detect(2000, 1, 1, 0, 0, PING.emission) & 4).toBe(4);
    expect(emRange(PING.emission)).toBeGreaterThan(2000);
    expect(detect(2000, 1 * PING.sigBoost, 1 * PING.sigBoost, 0, 0, 0)).not.toBe(0);
  });
  it('an AI ship in the live arena notices the player only after the ping', () => {
    P.clock = 100; P.pos = null; P.hull = 1e9;
    const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
    for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
    a.ambient = false;
    const ai = a.makeShip(a.player.def, [], 'redwake', 'Watcher', null);
    ai.x = a.player.x + 2400; ai.z = a.player.z; ai.vx = ai.vz = 0; a.player.vx = a.player.vz = 0;
    const seen = () => a.sensorEvents.filter(e => e.observer === ai.id && e.contact === a.player.id);
    for (let i = 0; i < 40; i++) a.step(SIM_DT);
    expect(ai.combat.seen.get(a.player.id) ?? 0).toBe(0); expect(seen()).toHaveLength(0);
    a.player.energy = 1e6; const r = a.ping(); expect(r.ok).toBe(true);
    for (let i = 0; i < 40; i++) a.step(SIM_DT);
    expect(ai.combat.seen.get(a.player.id) ?? 0).not.toBe(0);
    expect(a.sensorEvents.some(e => e.observer === ai.id && e.contact === a.player.id)).toBe(true);
    // and loses it again once the signature has faded
    for (let i = 0; i < 60 * (PING.sigSeconds + 2); i++) a.step(SIM_DT);
    expect(ai.combat.seen.get(a.player.id) ?? 0).toBe(0);
  });
});

describe('crew hook and saves', () => {
  it('the crew scan-strength bonus lengthens the ping', async () => {
    const X = await import('../src/sim/game/exploration');
    const base = pingReach(sensorProfile(BASE, X.scanStrength()));
    X.setScanStrengthBonus(() => 2);
    expect(pingReach(sensorProfile(BASE, X.scanStrength()))).toBeGreaterThan(base * 2); X.setScanStrengthBonus(null);
  });
  it('finds are plain numbers in P.looted, so an old save loads and a new one round-trips with no version change', async () => {
    const { SAVE_VERSION } = await import('../src/sim/game/state');
    const d = obj('x:3:x0', 5000, 0, {}, { kind: 'anomaly', contactId: '3:x0' }); new SensorSuite().ping(prof(), 0, 0, [d]);
    expect(Object.values(P.looted).every(v => typeof v === 'number')).toBe(true);
    const copy = JSON.parse(JSON.stringify(P)); expect(copy.looted['sn:found:x:3:x0']).toBeGreaterThan(0);
    expect(SAVE_VERSION).toBe(16); // ISL-62 adds no bump; v9 is the ISL-65 galaxy clock, v11 the ISL-66 jobs, v12 the ISL-142 dev mark, v13 ISL-148 storage by volume, v14 the ISL-144 arcs, v15 the ISL-145 formed galaxy, v16 the ISL-147 placed orbits
  });
});

describe('saves across versions keep sensor finds', () => {
  for (const f of ['save-v1', 'save-v7-m5']) {
    it(`${f} migrates to the current version, and finds added afterwards survive a round trip`, async () => {
      const { SAVE_VERSION } = await import('../src/sim/game/state');
      const p = migrateSave(JSON.parse(readFileSync(`tests/fixtures/${f}.json`, 'utf8')))!;
      expect(p).toBeTruthy(); expect(p.v).toBe(SAVE_VERSION);
      p.looted['sn:found:x:3:x0'] = 42;
      const again = migrateSave(JSON.parse(JSON.stringify(p)))!;
      expect(again.looted['sn:found:x:3:x0']).toBe(42);
    });
  }
});

describe('ISL-69: marker positions follow live state between sense sweeps', () => {
  const run = (objs: SpaceObject[]) => { const s = new SensorSuite(); s.sense(prof(), 0, 0, objs); return s; };
  it('a resolved moving contact reports its live position; the unresolved one keeps its offset', () => {
    const ship = { x: 1000, z: 0 };
    const s = run([obj('s:1', 1000, 0, { heat: 1, emission: 3 }, { kind: 'ship', moving: true, shipId: 1 })]);
    const live = (o: SpaceObject) => (o.shipId === 1 ? ship : undefined);
    expect(s.view(0, 0)[0].x).toBe(1000); // snapshot
    ship.x = 1033; ship.z = 12;
    const v = s.view(0, 0, true, live)[0];
    expect(v.resolved).toBe(true); expect([v.x, v.z]).toEqual([1033, 12]);
    expect(v.dist).toBeCloseTo(Math.hypot(1033, 12));
    // static objects ignore the lookup
    const st = run([obj('x', NARROW.visual - 50, 0)]); expect(st.view(0, 0, true, () => ({ x: 5, z: 5 }))[0].x).toBe(NARROW.visual - 50);
  });
  it('the arena marker lookup finds a ship between sweeps and drops it when it dies', () => {
    P.clock = 100; P.pos = null; P.hull = 1e9; const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); a.ambient = false;
    for (const x of [...a.ships]) if (!x.isPlayer) x.dead = true;
    const e = a.makeShip(a.player.def, [], 'independent', 'Mover', null); e.x = a.player.x + 300; e.z = a.player.z; e.vx = e.vz = 0;
    a.senseNow(); const id = `s:${e.id}`, lp = livePos(a);
    const t = a.sensors.view(a.player.x, a.player.z, false).find(c => c.id === id);
    if (t) { e.x += 25; expect(a.sensors.view(a.player.x, a.player.z, false, lp).find(c => c.id === id)!.x).toBe(e.x); }
    e.dead = true; expect(lp({ shipId: e.id } as SpaceObject)).toBeUndefined();
  });
});

describe('the live arena', () => {
  const fresh = () => { P.clock = 100; P.pos = null; P.hull = 1e9; const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); return a; };
  it('ping spends energy and obeys the cooldown', () => {
    const a = fresh(); const e0 = a.player.energy; a.player.energy = Math.min(a.player.energy, a.player.st.ecap);
    const r = a.ping(); expect(r.ok).toBe(true); expect(a.player.energy).toBeLessThan(e0);
    expect(a.ping().ok).toBe(false);
  });
  it('refuses to ping without power', () => { const a = fresh(); a.player.energy = 0; expect(a.ping()).toEqual({ ok: false, msg: 'Not enough power' }); });
  it('a destroyed ship leaves a wreck that is found by ping, not by passive sensors', () => {
    const a = fresh(); a.ambient = false; for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
    const v = a.makeShip(a.player.def, [], 'independent', 'Doomed', null); v.x = a.player.x + 6000; v.z = a.player.z; v.vx = v.vz = 0;
    (a as any).kill(v, a.player); a.step(SIM_DT);
    expect(a.wrecks).toHaveLength(1);
    a.senseNow(); expect(a.sensors.view(a.player.x, a.player.z).find(c => c.id === a.wrecks[0].id)).toBeUndefined();
    a.player.energy = 1e6; a.ping(); const w = a.sensors.view(a.player.x, a.player.z).find(c => c.id === a.wrecks[0].id);
    expect(w).toBeDefined(); expect(w!.label).toContain('Doomed');
  });
  it('galaxy derelicts and ISL-60 contacts are found through the same sensors', () => {
    const g = galaxy(); let sys = -1;
    for (const s of g) { if (contactsIn(s.id).length) { sys = s.id; break; } }
    P.sys = sys; const a = fresh();
    const objs = gatherObjects(a);
    expect(objs.filter(o => o.id.startsWith('x:')).length).toBe(contactsIn(sys).length);
    for (const o of objs.filter(o => o.id.startsWith('x:'))) expect(Math.hypot(o.x, o.z)).toBeLessThan(a.det.extent);
    a.senseNow(); const ids = new Set(a.sensors.view(a.player.x, a.player.z).map(v => v.id));
    for (const o of objs) if (o.kind === 'derelict' || o.kind === 'anomaly') expect(ids.has(o.id) && Math.hypot(o.x - a.player.x, o.z - a.player.z) > NARROW.visual, o.id).toBe(false);
  });
  it('accepting a survey contract marks its body at once, with no scan', () => {
    const a = fresh(); const b = a.det.bodies.find(x => x.kind === 'planet')!;
    P.missions.push({ id: 'm1', type: 'survey', title: 'Survey job', desc: '', faction: 'concord', reward: 1, deadline: gameDay() + 9, destSys: a.det.sys.id, destName: a.det.sys.name, bodyId: b.id } as any);
    a.senseNow(); const v = a.sensors.view(a.player.x, a.player.z).find(c => c.id === 'm:m1');
    expect(v).toBeDefined(); expect(v!.resolved && v!.mission && v!.filter === 'mission').toBe(true);
    expect(v!.bodyIdx).toBe(b.idx);
    P.missions[0].done = true; a.senseNow(); expect(a.sensors.view(a.player.x, a.player.z).find(c => c.id === 'm:m1')).toBeUndefined();
  });
  it('tapping a contact targets a ship, or sets the autopilot course to a site (and an unidentified return too)', () => {
    const a = fresh(); a.ambient = false; for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
    const ship = a.makeShip(a.player.def, [], 'concord', 'Patrol', null); ship.x = a.player.x + 1200; ship.z = a.player.z; ship.vx = ship.vz = 0;
    a.senseNow(); const sid = `s:${ship.id}`;
    expect(a.selectContact(sid, false)).toContain('Targeted'); expect(a.target).toBe(ship);
    const w = { id: 'w:1:0', kind: 'wreck', name: 'Wreck of X', x: a.player.x + 5000, z: a.player.z, radius: 30, sig: { heat: 0.08, radar: 5, emission: 0, metal: 1, rad: 0, transponder: false } } as SpaceObject;
    a.wrecks.push(w); a.player.energy = 1e6; a.ping();
    const msg = a.selectContact('w:1:0', true); expect(msg).toContain('Autopilot'); expect(a.autopilot).toBe(true); expect(a.nav).not.toBeNull();
    expect(Math.hypot(a.nav!.x - w.x, a.nav!.z - w.z)).toBeLessThan(1);
    expect(a.selectContact('nope', true)).toBe('Contact lost');
  });
  it('ships outside the sensor picture are not identified, targetable or lockable (radar and picking use shipKnown)', () => {
    const a = fresh(); a.ambient = false; for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
    const mk = (dx: number) => { const s = a.makeShip(a.player.def, [], 'redwake', 'Raider', null); s.x = a.player.x + dx; s.z = a.player.z; s.vx = s.vz = 0; return s; };
    const near = mk(300), far = mk(400000);
    a.senseNow();
    expect(a.shipKnown(near)).toBe(true); expect(a.shipKnown(far)).toBe(false); expect(a.shipKnown(a.player)).toBe(true);
    const v = a.sensors.view(a.player.x, a.player.z, false).find(c => c.id === `s:${far.id}`);
    if (v) { expect(v.resolved).toBe(false); expect(v.label).toBe('Unidentified contact'); expect(v.shipId).toBeUndefined(); expect(v.hostile).toBe(false); expect(v.faction).toBeUndefined(); }
    // Tab lock skips the unknown ship; a held lock on it is dropped.
    a.target = null; a.cycleTarget(); expect(a.target).toBe(near);
    a.target = far; a.senseNow(); expect(a.target).toBeNull();
    // a faint (unresolved) return cannot be targeted by tapping its contact either
    expect(a.selectContact(`s:${far.id}`, false)).not.toContain('Targeted');
    expect(a.target).toBeNull();
  });
  it('an undiscovered derelict body is not known (so it cannot be tapped into a destination) until detected', () => {
    const a = fresh(); const d = a.det.bodies.find(b => b.kind === 'derelict');
    if (!d) return;
    expect(a.bodyKnown(d)).toBe(false);
    a.player.x = d.x + 100; a.player.z = d.z; a.senseNow();
    expect(a.bodyKnown(d)).toBe(true);
  });
  it('mission sites are marked with no scan, from accept', () => {
    const a = fresh(); const b = a.det.bodies.find(x => x.kind === 'planet')!;
    const off = registerMissionSites(sys => sys === a.det.sys.id ? [{ id: 'm:test', name: 'Courier wreck', x: 90000, z: 0 }] : []);
    a.senseNow(); const v = a.sensors.view(a.player.x, a.player.z).find(c => c.id === 'm:test');
    expect(v).toBeDefined(); expect(v!.resolved).toBe(true); expect(v!.mission).toBe(true); expect(v!.label).toBe('Courier wreck'); expect(v!.filter).toBe('mission');
    off(); a.senseNow(); expect(a.sensors.view(a.player.x, a.player.z).find(c => c.id === 'm:test')).toBeUndefined();
    void b;
  });
});
