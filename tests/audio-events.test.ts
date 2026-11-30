// ISL-31: the sim emits the events audio/haptics/VFX subscribe to, and emitting them does not change the simulation.
import { describe, it, expect, afterEach } from 'vitest';
import { newPlayer, P } from '../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS } from '../src/sim/game/arena';
import { bus, type GameEvents } from '../src/core/events';
import { SHIP } from '../src/content/tables';
import { xpForRank } from '../src/sim/progression';
import { SIM_DT } from '../src/sim/units';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

let offs: (() => void)[] = [];
afterEach(() => { offs.forEach(f => f()); offs = []; });
const log: [string, any][] = [];
const watch = (...ts: (keyof GameEvents)[]) => { log.length = 0; for (const t of ts) offs.push(bus.on(t, p => log.push([t, p]))); };
function fresh(): Arena { newPlayer('T', 0); P.clock = 100; P.pos = null; P.hull = 1e9; const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT); return a; }

describe('arena emits audio events', () => {
  it('flightState at ~10 Hz with sane values', () => {
    const a = fresh(); watch('flightState'); a.input.up = true;
    for (let i = 0; i < 60; i++) a.step(SIM_DT);
    expect(log.length).toBeGreaterThanOrEqual(9); expect(log.length).toBeLessThanOrEqual(11);
    const f = log[log.length - 1][1];
    expect(f.playerId).toBe(String(a.player.id)); expect(f.throttle).toBe(1); expect(f.hullFrac).toBeGreaterThan(0); expect(f.hullFrac).toBeLessThanOrEqual(1);
    for (const k of ['fuelFrac', 'shieldFrac', 'energyFrac', 'cruiseF', 'nearProx', 'starHeat']) { expect(f[k], k).toBeGreaterThanOrEqual(0); expect(f[k], k).toBeLessThanOrEqual(1); }
  });
  it('shield down and restored, lock-on', () => {
    const a = fresh(); watch('shieldDown', 'shieldRestored', 'lockOn');
    const p = a.player; p.shield = 1; p.st = { ...p.st, shieldMax: 100, regen: 100 };
    a.damage(p, 50, { kind: 'bolt', dmg: 50, shield: 1, hull: 1, rate: 1, speed: 1, range: 1, energy: 1, color: 0 }, null);
    expect(log.map(l => l[0])).toEqual(['shieldDown']); expect(log[0][1].isPlayer).toBe(true);
    const t = a.makeShip(SHIP['skiff'], [], 'redwake', 'Dummy', null); t.x = p.x + 200; t.z = p.z; a.senseNow(); // the sensor picture has to hold it before it can be locked
    a.cycleTarget(); expect(log.map(l => l[0])).toContain('lockOn');
    for (let i = 0; i < 60 && !log.some(l => l[0] === 'shieldRestored'); i++) a.step(SIM_DT);
    expect(log.map(l => l[0])).toContain('shieldRestored');
  });
  it('emitting events does not change the simulation (hash equal with and without subscribers)', () => {
    const run = (subscribe: boolean) => { const a = fresh(); if (subscribe) watch('flightState', 'lockOn', 'beamStart', 'roidHit'); a.input.up = true; a.input.fire = true; for (let i = 0; i < 300; i++) a.step(SIM_DT); return a.stateHash(); };
    expect(run(true)).toBe(run(false));
  });
});

describe('review fixes: real producers', () => {
  it('weaponDenied fires from a dry trigger and is rate-limited', () => {
    const a = fresh(); watch('weaponDenied'); a.player.energy = 0; a.input.fire = true;
    for (let i = 0; i < 60; i++) { a.player.energy = 0; a.step(SIM_DT); }
    const n = log.length; expect(n).toBeGreaterThan(0);
    // 1 s of holding the trigger per mount: ~0.35 s spacing, never one per tick
    expect(n).toBeLessThanOrEqual(Math.max(1, a.player.weapons.length) * 4);
  });
  it('a ship destroyed mid-beam emits beamStop before shipDestroyed', () => {
    const a = fresh(); const t = a.makeShip(SHIP['skiff'], [], 'redwake', 'Dummy', null);
    const wp = t.weapons[0] ?? { m: null as any, w: null as any, cd: 0, beamOn: false, beamLen: 0, beamDir: 0 };
    if (!t.weapons.length) t.weapons.push(wp);
    wp.beamEmit = true; watch('beamStop', 'shipDestroyed');
    (a as any).kill(t, null);
    expect(log.map(l => l[0])).toEqual(['beamStop', 'shipDestroyed']); expect(log[0][1].shipId).toBe(String(t.id));
  });
  it('rankUp fires when a player kill crosses a rank threshold', () => {
    const a = fresh(); P.xp.combat = xpForRank(2) - 1; watch('rankUp'); // one XP short of pilot rank 2
    const t = a.makeShip(SHIP['skiff'], [], 'redwake', 'Dummy', null);
    (a as any).kill(t, a.player);
    expect(log.length).toBe(1); expect(log[0][1].rank).toBe(2);
  });
});
