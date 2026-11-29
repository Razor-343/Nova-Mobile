import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ProjectileRenderer } from '../../src/render/projectileRenderer';
import { ProjectilePool } from '../../src/sim/projectiles';

describe('ProjectileRenderer', () => {
  it('writes interpolated instance matrices per family and disposes GPU resources', () => {
    const pool = new ProjectilePool(10);
    pool.spawn(0, 0, 10, 0, 1, 0.5, 1, 0, 0); pool.spawn(5, 5, 0, 10, 1, 0.5, 1, 2, 0);
    pool.x[0] = 10; pool.px[0] = 0; // moved 10 this step
    const r = new ProjectileRenderer(pool);
    const meshes = r.group.children as THREE.InstancedMesh[];
    expect(meshes.length).toBe(4);
    r.update(0.5);
    expect(meshes[0].count).toBe(1); expect(meshes[2].count).toBe(1); expect(meshes[1].count).toBe(0);
    const m = new THREE.Matrix4(); meshes[0].getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect([p.x, p.y, p.z]).toEqual([5, 0, 0]);
    const spies = meshes.map((x) => [vi.spyOn(x, 'dispose'), vi.spyOn(x.geometry, 'dispose'), vi.spyOn(x.material as THREE.Material, 'dispose')]).flat();
    r.dispose(); r.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
    expect(r.group.children.length).toBe(0);
  });
});
