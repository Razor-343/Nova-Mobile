import { describe, it, expect } from 'vitest';
import { Haptics, PATTERNS } from '../src/haptics/haptics';
import { EventBus, type GameEvents } from '../src/core/events';
import { MODULE } from '../src/content/tables';

const mk = (enabled = true) => {
  const calls: unknown[] = []; let t = 1000;
  const h = new Haptics({ vibrate: p => { calls.push(p); return true; }, now: () => t, enabled });
  return { h, calls, advance: (ms: number) => { t += ms; } };
};

describe('haptics', () => {
  it('does nothing and never throws when unsupported', () => {
    const h = new Haptics({ vibrate: null }); expect(h.supported).toBe(false); expect(h.trigger('fire')).toBe(false);
    expect(() => h.attach(new EventBus<GameEvents>())).not.toThrow();
  });
  it('honours its own toggle', () => {
    const { h, calls } = mk(false); expect(h.trigger('dock')).toBe(false); h.enabled = true; expect(h.trigger('dock')).toBe(true); expect(calls).toEqual([PATTERNS.dock.p]);
  });
  it('rate-limits each pattern independently', () => {
    const { h, calls, advance } = mk();
    expect(h.trigger('fire')).toBe(true); expect(h.trigger('fire')).toBe(false); expect(h.trigger('hullHit')).toBe(true);
    advance(PATTERNS.fire.minGap); expect(h.trigger('fire')).toBe(true); expect(calls.length).toBe(3);
  });
  it('maps bus events to the 5.5 patterns for the player only', () => {
    const { h, calls, advance } = mk(); const bus = new EventBus<GameEvents>(); h.attach(bus);
    const w = MODULE.pulse1.w!;
    bus.emit('weaponFired', { shipId: '5', weapon: w, x: 0, z: 0 }); expect(calls.length).toBe(0); // before the player id is known
    bus.emit('flightState', { throttle: 0, speed: 0, speedMax: 1, cruiseF: 0, afterburn: false, hullFrac: 1, shieldFrac: 1, fuelFrac: 1, energyFrac: 1, shipSize: 1, x: 0, z: 0, hostilesNear: false, combat: false, nearKind: '', nearSub: '', nearProx: 0, starHeat: 0, tractoring: false, jumping: false, sysFaction: '', nearShipFaction: '', playerId: '1' });
    bus.emit('weaponFired', { shipId: '5', weapon: w, x: 0, z: 0 }); expect(calls.length).toBe(0);
    bus.emit('weaponFired', { shipId: '1', weapon: w, x: 0, z: 0 }); expect(calls).toEqual([PATTERNS.fire.p]);
    bus.emit('hit', { targetId: '1', dmg: 5, shield: false, x: 0, z: 0 }); bus.emit('hit', { targetId: '1', dmg: 5, shield: true, x: 0, z: 0 }); bus.emit('hit', { targetId: '7', dmg: 5, shield: false, x: 0, z: 0 });
    expect(calls).toEqual([PATTERNS.fire.p, PATTERNS.hullHit.p]);
    advance(1000);
    bus.emit('shieldDown', { shipId: '1', isPlayer: true, x: 0, z: 0 }); bus.emit('shipDestroyed', { shipId: '9', size: 3, faction: 'x', byPlayer: true });
    bus.emit('lockOn', { targetId: '2', kind: 'ship', hostile: true }); bus.emit('docked', { stationId: 's' });
    expect(calls.slice(2)).toEqual([PATTERNS.shieldDrop.p, PATTERNS.explosion.p, PATTERNS.lockOn.p, PATTERNS.dock.p]);
  });
});
