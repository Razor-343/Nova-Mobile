// three.js renderer for the pooled projectiles: one InstancedMesh per family, instance matrices written straight
// from the pool's arrays (no per-frame allocation), interpolated between the previous and current sim state.
// Sim (x, y) maps to world (x, 0, y). The sim never imports this file.
import * as THREE from 'three';
import type { ProjectilePool } from '../sim/projectiles';

export interface FamilyStyle {
  /** Capacity of this family's instanced mesh. */
  maxInstances: number;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material;
  color?: number;
  /** Visual length multiplier along the direction of travel. */
  length?: number;
  /** Visual thickness multiplier. */
  thickness?: number;
}

const DEFAULT_COLORS = [0xffe08a, 0xff9a4a, 0x8fd8ff, 0xff5a5a];

export class ProjectileRenderer {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private styles: FamilyStyle[];
  private counts: Int32Array;
  private disposed = false;

  constructor(private pool: ProjectilePool, styles?: FamilyStyle[]) {
    this.styles = styles ?? DEFAULT_COLORS.map((color) => ({ maxInstances: pool.capacity, color }));
    this.counts = new Int32Array(this.styles.length);
    this.styles.forEach((s, i) => {
      const geo = s.geometry ?? new THREE.BoxGeometry(1, 0.25, 0.25);
      const mat = s.material ?? new THREE.MeshBasicMaterial({ color: s.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length] });
      const mesh = new THREE.InstancedMesh(geo, mat, s.maxInstances);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // instances span the whole play field; the bounding sphere is not maintained
      mesh.count = 0;
      this.meshes.push(mesh);
      this.group.add(mesh);
    });
  }

  /** Write instance matrices for the live projectiles. alpha in [0,1] interpolates previous -> current sim state. */
  update(alpha: number): void {
    const p = this.pool, n = this.meshes.length;
    if (this.disposed || n === 0) return;
    this.counts.fill(0);
    for (let i = 0; i < p.count; i++) {
      const f = p.family[i] < n ? p.family[i] : n - 1;
      const mesh = this.meshes[f];
      const k = this.counts[f];
      if (k >= this.styles[f].maxInstances) continue;
      this.counts[f] = k + 1;
      const x = p.px[i] + (p.x[i] - p.px[i]) * alpha, y = p.py[i] + (p.y[i] - p.py[i]) * alpha;
      const vx = p.vx[i], vy = p.vy[i];
      const sp = Math.hypot(vx, vy);
      const c = sp > 0 ? vx / sp : 1, s = sp > 0 ? vy / sp : 0; // travel direction in the sim plane
      const st = this.styles[f];
      const sl = (st.length ?? 1) * Math.max(p.radius[i] * 4, 1), sw = (st.thickness ?? 1) * Math.max(p.radius[i] * 2, 0.5);
      // Column-major matrix: local +x -> (c, 0, s) in world, +y -> up, +z -> (-s, 0, c); scaled by (sl, sw, sw).
      const a = mesh.instanceMatrix.array as Float32Array, o = k * 16;
      a[o] = c * sl; a[o + 1] = 0; a[o + 2] = s * sl; a[o + 3] = 0;
      a[o + 4] = 0; a[o + 5] = sw; a[o + 6] = 0; a[o + 7] = 0;
      a[o + 8] = -s * sw; a[o + 9] = 0; a[o + 10] = c * sw; a[o + 11] = 0;
      a[o + 12] = x; a[o + 13] = 0; a[o + 14] = y; a[o + 15] = 1;
    }
    for (let f = 0; f < n; f++) {
      this.meshes[f].count = this.counts[f];
      this.meshes[f].instanceMatrix.needsUpdate = true;
    }
  }

  /** Remove from the scene and free GPU resources (instance buffers, geometry, materials). Safe to call twice. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.meshes) {
      m.removeFromParent();
      m.dispose();
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => mt.dispose());
    }
    this.meshes.length = 0;
    this.group.removeFromParent();
  }
}
