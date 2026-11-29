import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CombatOverlay, MAX_RINGS } from '../../src/render/combatOverlay';
import { ProjectilePool } from '../../src/sim/projectiles';
import { predictPath, CombatView } from '../../src/sim/combat/view';

const view = (o: Partial<CombatView> = {}): CombatView => ({
  tick: 1, preset: 'balanced', presets: [], self: {} as CombatView['self'], target: null, contacts: [], debris: 0,
  ordnance: [{ id: 7, kind: 'missile', x: 100, z: 0, vx: 50, vz: 0, hostile: true, lockedOnPlayer: true, timeToImpact: 3, path: predictPath(100, 0, 50, 0) }],
  rings: [{ x: 0, z: 0, r: 500, kind: 'pd', shipId: 1 }, { x: 900, z: 0, r: 1200, kind: 'threat', shipId: 2 }],
  ...o,
});

describe('CombatOverlay', () => {
  it('places rings from the live ship position, extrapolates tracks and draws debris from the pool', () => {
    const pool = new ProjectilePool(8);
    pool.spawn(0, 0, 10, 0, 1, 0.4, 5, 250, -1); pool.x[0] = 10; pool.px[0] = 0;
    const o = new CombatOverlay(pool, id => (id === 1 ? [20, 30] : null));
    o.setView(view(), 1000); o.update(0.5, 1000);
    const rings = o.group.children.filter(c => c instanceof THREE.LineLoop) as THREE.LineLoop[];
    expect(rings.filter(r => r.visible).length).toBe(2);
    expect(rings[0].position.x).toBe(20); expect(rings[0].position.z).toBe(30); expect(rings[0].scale.x).toBe(500);
    expect(rings[1].position.x).toBe(900); // ship 2 not found: falls back to the view's coordinates
    const tracks = o.group.children.find(c => c instanceof THREE.LineSegments) as THREE.LineSegments;
    const pos = tracks.geometry.attributes.position.array as Float32Array;
    expect(tracks.geometry.drawRange.count).toBe(11 * 2);
    expect(pos[0]).toBe(100);
    o.update(0.5, 1100); expect(pos[0]).toBeCloseTo(105, 3); // 0.1 s at 50 gu/s
    const col = tracks.geometry.attributes.color.array as Float32Array;
    expect(col[1]).toBeCloseTo(0.25); // locked on the player: red
    const pts = o.group.children.find(c => c instanceof THREE.Points) as THREE.Points;
    expect(pts.geometry.drawRange.count).toBe(1); expect((pts.geometry.attributes.position.array as Float32Array)[0]).toBe(5);
    o.dispose();
  });
  it('caps rings, hides unused ones and bounds extrapolation', () => {
    const o = new CombatOverlay(new ProjectilePool(2), () => null);
    const many = Array.from({ length: MAX_RINGS + 5 }, (_, i) => ({ x: i, z: 0, r: 10, kind: 'gun' as const, shipId: i }));
    o.setView(view({ rings: many }), 0); o.update(0, 0);
    const rings = o.group.children.filter(c => c instanceof THREE.LineLoop) as THREE.LineLoop[];
    expect(rings.filter(r => r.visible).length).toBe(MAX_RINGS);
    o.setView(view({ rings: [] }), 0); o.update(0, 99999); expect(rings.some(r => r.visible)).toBe(false);
    expect(o.elapsed(99999)).toBe(0.25);
    o.dispose();
  });
  it('disposes every GPU resource it created, once', () => {
    const o = new CombatOverlay(new ProjectilePool(2), () => null);
    const g = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'), m = vi.spyOn(THREE.Material.prototype, 'dispose');
    o.dispose(); o.dispose();
    expect(g).toHaveBeenCalledTimes(3); // ring circle, trajectories, debris
    expect(m).toHaveBeenCalledTimes(6); // four ring materials (one per kind), trajectories, debris
    expect(o.group.parent).toBeNull();
    g.mockRestore(); m.mockRestore();
  });
});
