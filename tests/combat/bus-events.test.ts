// ISL-38: the M1.5 combat model drives every shot, so the M2 audio/VFX bus events must be emitted from that path.
import { afterEach, describe, expect, it } from 'vitest';
import { SHIP } from '../../src/content/tables';
import { Arena } from '../../src/sim/game/arena';
import { bus, type GameEvents } from '../../src/core/events';
import { SIM_DT } from '../../src/sim/units';
import { FIELD, M, quietArena } from './scenarios';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

let offs: (() => void)[] = [];
afterEach(() => { offs.forEach(f => f()); offs = []; });
const log: [keyof GameEvents, any][] = [];
const watch = (...ts: (keyof GameEvents)[]) => { log.length = 0; for (const t of ts) offs.push(bus.on(t, p => log.push([t, p]))); };
const names = () => log.map(l => l[0]);
const ship = (a: Arena, faction: string, x: number, hull: string, mounts = [M('pdc20')]) => {
  const s = a.makeShip(SHIP[hull], [], faction, 'Dummy', null, mounts); s.x = FIELD.x + x; s.z = FIELD.z; s.vx = s.vz = 0; s.rot = 0; return s;
};

describe('combat path emits the M2 bus events', () => {
  it('a gun emits weaponFired, then hit on the target it strikes', () => {
    const a = quietArena(2), atk = ship(a, 'freehold', 0, 'warden', [M('coil20')]), def = ship(a, 'redwake', 300, 'gnat', []);
    def.shield = 0; watch('weaponFired', 'hit'); a.step(SIM_DT);
    expect(a.fireGun(atk, atk.combat.mounts[0], 0)).toBe(true);
    for (let i = 0; i < 120 && !names().includes('hit'); i++) a.step(SIM_DT);
    expect(names()[0]).toBe('weaponFired'); expect(log[0][1].shipId).toBe(String(atk.id));
    const hit = log.find(l => l[0] === 'hit')!; expect(hit[1].targetId).toBe(String(def.id));
  });
  it('a launcher emits weaponFired and missileLaunched at its target', () => {
    const a = quietArena(1), atk = ship(a, 'freehold', 1300, 'warden', [M('msl127')]), def = ship(a, 'hegemony', 0, 'warden', []);
    a.step(SIM_DT); watch('weaponFired', 'missileLaunched');
    expect(a.fireLauncher(atk, atk.combat.mounts[0], def)).toBe(true);
    expect(names()).toEqual(['weaponFired', 'missileLaunched']);
    expect(log[1][1]).toMatchObject({ shipId: String(atk.id), targetId: String(def.id), atPlayer: false });
  });
  it('shipDestroyed carries capital, x and z', () => {
    const a = quietArena(1), atk = ship(a, 'freehold', 0, 'warden', []), def = ship(a, 'redwake', 400, 'gnat', []);
    watch('shipDestroyed'); (a as any).kill(def, atk);
    expect(log[0][1]).toMatchObject({ shipId: String(def.id), capital: false, x: def.x, z: def.z });
  });
  it('shieldDown fires once when a hit strips the shield, shieldRestored once it regenerates', () => {
    const a = quietArena(1), def = a.player; a.step(SIM_DT);
    def.st = { ...def.st, shieldMax: 100, regen: 400 }; def.shield = 1; watch('shieldDown', 'shieldRestored');
    a.damage(def, 50, { kind: 'bolt', dmg: 50, shield: 1, hull: 1, rate: 1, speed: 1, range: 1, energy: 1, color: 0 }, null);
    expect(names()).toEqual(['shieldDown']);
    for (let i = 0; i < 120 && !names().includes('shieldRestored'); i++) a.step(SIM_DT);
    expect(names()).toEqual(['shieldDown', 'shieldRestored']);
  });
  it('a dry player trigger emits weaponDenied, rate-limited by the mount cooldown', () => {
    const a = quietArena(1), me = a.player; me.x = FIELD.x; me.z = FIELD.z; a.step(SIM_DT); watch('weaponDenied');
    a.input.fire = true;
    for (let i = 0; i < 60; i++) { me.energy = 0; a.step(SIM_DT); }
    expect(log.length).toBeGreaterThan(0); expect(log.length).toBeLessThanOrEqual(Math.max(1, me.combat.mounts.length) * 4);
  });
});
