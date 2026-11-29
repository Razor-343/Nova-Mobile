import { describe, expect, it } from 'vitest';
import {
  armourCells, combatActive, damagedComponents, formatTti, goodLevel, labelledTracks, loadLevel, mountRow, nextAmmo, pct, statusFlags, threatSummary,
} from '../../src/ui/combatModel';
import type { MountView, OrdnanceView, ShipStatusView } from '../../src/sim/combat/view';

const ord = (o: Partial<OrdnanceView>): OrdnanceView => ({ id: 1, kind: 'missile', x: 0, z: 0, vx: 0, vz: 0, hostile: true, lockedOnPlayer: false, timeToImpact: 5, path: [], ...o });
const status = (o: Partial<ShipStatusView> = {}): ShipStatusView => ({
  id: 1, armour: [1, 0.5, 0.2, 0], facingTo: 1, structure: 1, heatLoad: 0.2, radiatorsExtended: false, fatigue: 0, blackout: false,
  crippled: false, mobilityKill: false, firepowerKill: false, components: [], ...o,
});
const mount = (o: Partial<MountView> = {}): MountView => ({ name: 'PDC', family: 'pdc', ammoId: 'a', ammoName: 'A', rounds: 50, maxRounds: 100, heat: 0.1, ready: true, role: 'pd', ...o });

describe('combat HUD model', () => {
  it('clamps percentages and survives NaN', () => { expect([pct(0.456), pct(2), pct(-1), pct(NaN)]).toEqual([46, 100, 0, 0]); });
  it('colour bands: armour falls, heat rises', () => {
    expect([goodLevel(0.9), goodLevel(0.5), goodLevel(0.1)]).toEqual(['ok', 'warn', 'crit']);
    expect([loadLevel(0.1), loadLevel(0.7), loadLevel(1.2)]).toEqual(['ok', 'warn', 'crit']);
  });
  it('armour cells follow facing order and mark the presented facing', () => {
    const c = armourCells(status());
    expect(c.map(x => x.key)).toEqual(['fore', 'port', 'aft', 'starboard']);
    expect(c.map(x => x.pct)).toEqual([100, 50, 20, 0]);
    expect(c.map(x => x.facing)).toEqual([false, true, false, false]);
    expect(c[3].level).toBe('crit');
  });
  it('formats time to impact; misses show a dash', () => {
    expect([formatTti(3.24), formatTti(12.6), formatTti(Infinity), formatTti(-1)]).toEqual(['3.2s', '13s', '--', '--']);
  });
  it('lock warning counts locks and finds the nearest hostile impact; friendly ordnance is ignored', () => {
    const t = threatSummary([ord({ id: 1, timeToImpact: 6 }), ord({ id: 2, timeToImpact: 3, lockedOnPlayer: true }), ord({ id: 3, timeToImpact: 1, hostile: false })]);
    expect(t).toEqual({ locked: 1, incoming: 2, soonest: 3, soonestId: 2 });
    expect(threatSummary([])).toEqual({ locked: 0, incoming: 0, soonest: Infinity, soonestId: -1 });
  });
  it('labels only the soonest finite hostile tracks', () => {
    const l = labelledTracks([ord({ id: 1, timeToImpact: 9 }), ord({ id: 2, timeToImpact: Infinity }), ord({ id: 3, timeToImpact: 2 }), ord({ id: 4, hostile: false }), ord({ id: 5, timeToImpact: 4 })], 2);
    expect(l.map(x => x.id)).toEqual([3, 5]);
  });
  it('mount rows: unlimited ammo, empty, overheating, cycling', () => {
    expect(mountRow(mount())).toMatchObject({ rounds: '50/100', heat: 10, state: 'ready' });
    expect(mountRow(mount({ rounds: -1, maxRounds: -1 })).rounds).toBe('∞');
    expect(mountRow(mount({ rounds: 0 })).state).toBe('empty');
    expect(mountRow(mount({ heat: 1.1 }))).toMatchObject({ state: 'hot', heatLevel: 'crit' });
    expect(mountRow(mount({ ready: false })).state).toBe('busy');
  });
  it('ammo cycling wraps and does nothing when there is no choice', () => {
    const a = [{ id: 'x' }, { id: 'y' }, { id: 'z' }];
    expect(nextAmmo(a, 'x')!.id).toBe('y'); expect(nextAmmo(a, 'z')!.id).toBe('x'); expect(nextAmmo(a, 'gone')!.id).toBe('x');
    expect(nextAmmo([{ id: 'x' }], 'x')).toBeNull(); expect(nextAmmo([], 'x')).toBeNull();
  });
  it('component list shows only damage, worst first, capped', () => {
    const s = status({ components: [{ zone: 'drive', efficiency: 0.8 }, { zone: 'reactor', efficiency: 1 }, { zone: 'bridge', efficiency: 0.1 }, { zone: 'crew', efficiency: 0.5 }, { zone: 'cargo', efficiency: 0.9 }] });
    expect(damagedComponents(s, 3).map(c => c.zone)).toEqual(['bridge', 'crew', 'drive']);
  });
  it('status flags in priority order', () => {
    expect(statusFlags(status({ firepowerKill: true, blackout: true, crippled: true }))).toEqual(['blackout', 'crippled', 'firepowerKill']);
    expect(statusFlags(status())).toEqual([]);
  });
  it('panels activate on a target, hostile ordnance or a visible threat ring only', () => {
    expect(combatActive({ ordnance: [], rings: [{ kind: 'pd' }], target: null })).toBe(false);
    expect(combatActive({ ordnance: [], rings: [{ kind: 'threat' }], target: null })).toBe(true);
    expect(combatActive({ ordnance: [ord({ hostile: false })], rings: [], target: null })).toBe(false);
    expect(combatActive({ ordnance: [ord({})], rings: [], target: null })).toBe(true);
    expect(combatActive({ ordnance: [], rings: [], target: status() })).toBe(true);
  });
});
