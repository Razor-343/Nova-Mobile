// Belt rocks near the ship (ISL-63 AC4). On the real layout a belt is a continuous ring, AU wide; flying through it shows
// a field of rocks around the ship, as dense as the belt is at that point (thin at the edges, empty in a resonance gap).
// Cosmetic and render-only: one instanced mesh, rocks placed from a hash of world-stable cells around the camera, so the
// same rocks are there when you come back and a floating-origin shift does not move them. The mineable rocks of a dense
// patch are real simulation bodies (arena.ts realRocks, drawn by roids.ts); these are the scenery between them.
// Budget (ISL-19 / ISL-20): one draw call, 20-triangle rocks, at most BELT_ROCKS[tier] instances.
import * as THREE from 'three';
import type { Quality } from '../core/quality';
import { asteroidGeometry } from './meshes';

export const BELT_ROCKS: Readonly<Record<Quality, number>> = { low: 120, medium: 260, high: 420 };
/** Cell size (gu) and the most rocks one cell holds at full density. */
const CELL = 700, PER_CELL = 3;

/** Integer hash of a cell and a salt, 0..2^32-1. */
function hash3(i: number, j: number, k: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const unit = (h: number) => h / 4294967296;

export class BeltRocks {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  /** Rocks placed in the last update (tests, debug). */
  shown = 0;

  constructor(readonly cap: number, color = 0x7b7167) {
    this.mesh = new THREE.InstancedMesh(asteroidGeometry(1, 4242), new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0.05, flatShading: true }), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false;
  }

  /**
   * Fill the rocks for a view centred on (cx, cz) (arena gu) covering `radius`, at `density` 0..1. (sx, sz) is the arena's
   * accumulated origin shift: cells are keyed in arena - shift, which a rebase does not change. `t` spins the rocks.
   */
  update(cx: number, cz: number, radius: number, density: number, sx: number, sz: number, t: number): void {
    let n = 0;
    if (density > 0) {
      const ux = cx - sx, uz = cz - sz, r = Math.min(radius, Math.sqrt(this.cap / PER_CELL / Math.PI) * CELL * 1.2);
      const i0 = Math.floor((ux - r) / CELL), i1 = Math.floor((ux + r) / CELL), j0 = Math.floor((uz - r) / CELL), j1 = Math.floor((uz + r) / CELL);
      const d = this.dummy;
      for (let i = i0; i <= i1 && n < this.cap; i++) for (let j = j0; j <= j1 && n < this.cap; j++) {
        const h = hash3(i, j, 1), k = Math.floor(unit(h) * (PER_CELL + 1) * density);
        for (let q = 0; q < k && n < this.cap; q++) {
          const a = hash3(i, j, 10 + q), b = hash3(i, j, 40 + q), c = hash3(i, j, 70 + q);
          const x = (i + unit(a)) * CELL + sx, z = (j + unit(b)) * CELL + sz;
          const size = 6 + 26 * unit(c) ** 2, spin = (unit(c) - 0.5) * 0.4;
          d.position.set(x, -60 - 90 * unit(a ^ b), z); d.rotation.set(unit(b) * 6.28 + t * spin, unit(a) * 6.28 + t * spin * 0.7, 0); d.scale.setScalar(size);
          d.updateMatrix(); this.mesh.setMatrixAt(n++, d.matrix);
        }
      }
    }
    this.shown = n; this.mesh.count = n; this.mesh.visible = n > 0; if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
