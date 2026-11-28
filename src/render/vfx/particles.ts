// Budgeted particle pool. Simulation of the visual particles is a few typed-array operations per live particle; drawing is done by
// the instanced EffectBuffers (one draw call per effect type). The pool never allocates after construction.
import * as THREE from 'three';
import type { SimShip } from '../../sim/game/arena';
import type { EffectBuffer, EffectName } from './buffers';

export type PKind = 'glow' | 'fire' | 'smoke' | 'streak' | 'ring' | 'scorch';
export const KINDS: PKind[] = ['glow', 'fire', 'smoke', 'streak', 'ring', 'scorch'];
const KIND_ID: Record<PKind, number> = { glow: 0, fire: 1, smoke: 2, streak: 3, ring: 4, scorch: 5 };

const tmp = new THREE.Color();
/** Linear RGB of an sRGB hex, scaled by `k` (values above 1 are HDR and feed the bloom). */
export function rgb(hex: number, k = 1): [number, number, number] { tmp.set(hex); return [tmp.r * k, tmp.g * k, tmp.b * k]; }

export interface SpawnOpts {
  kind: PKind; x: number; z: number; y?: number; vx?: number; vz?: number; vy?: number;
  life: number; s0: number; s1?: number; color: number; k?: number; a?: number; drag?: number;
  /** Streaks: length per unit speed, and width. */
  stretch?: number; width?: number; rot?: number;
  /** Attach to a ship: x/z become an offset in the ship's frame and the particle follows it. */
  owner?: SimShip;
}

export class ParticlePool {
  n = 0;
  readonly cap: number;
  private kind: Uint8Array;
  private x: Float32Array; private y: Float32Array; private z: Float32Array; private vx: Float32Array; private vy: Float32Array; private vz: Float32Array;
  private age: Float32Array; private life: Float32Array; private s0: Float32Array; private s1: Float32Array; private wid: Float32Array; private str: Float32Array;
  private cr: Float32Array; private cg: Float32Array; private cb: Float32Array; private ca: Float32Array; private drag: Float32Array; private seed: Float32Array; private rot: Float32Array;
  private owner: (SimShip | null)[];
  /** Spawns refused because the pool was full. */
  dropped = 0;

  constructor(cap: number) {
    this.cap = cap;
    const f = () => new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.x = f(); this.y = f(); this.z = f(); this.vx = f(); this.vy = f(); this.vz = f(); this.age = f(); this.life = f(); this.s0 = f(); this.s1 = f(); this.wid = f(); this.str = f();
    this.cr = f(); this.cg = f(); this.cb = f(); this.ca = f(); this.drag = f(); this.seed = f(); this.rot = f();
    this.owner = new Array(cap).fill(null);
  }
  clear() { this.n = 0; this.owner.fill(null); }

  spawn(o: SpawnOpts): boolean {
    if (this.n >= this.cap) { this.dropped++; return false; }
    const i = this.n++;
    this.kind[i] = KIND_ID[o.kind];
    this.x[i] = o.x; this.y[i] = o.y ?? 1.5; this.z[i] = o.z; this.vx[i] = o.vx ?? 0; this.vy[i] = o.vy ?? 0; this.vz[i] = o.vz ?? 0;
    this.age[i] = 0; this.life[i] = Math.max(0.016, o.life); this.s0[i] = o.s0; this.s1[i] = o.s1 ?? o.s0; this.wid[i] = o.width ?? o.s0 * 0.25; this.str[i] = o.stretch ?? 0;
    const [r, g, b] = rgb(o.color, o.k ?? 1); this.cr[i] = r; this.cg[i] = g; this.cb[i] = b; this.ca[i] = o.a ?? 1;
    this.drag[i] = o.drag ?? 0; this.seed[i] = Math.random(); this.rot[i] = o.rot ?? Math.random() * 6.283;
    this.owner[i] = o.owner ?? null;
    return true;
  }

  /** Advance, drop the dead (swap-remove), and write the survivors into the buffers. */
  step(dt: number, bufs: Record<EffectName, EffectBuffer>, interp: (s: SimShip) => [number, number, number]) {
    for (let i = 0; i < this.n;) {
      const age = this.age[i] += dt, life = this.life[i], own = this.owner[i];
      if (age >= life || (own && own.dead)) { this.remove(i); continue; }
      let x: number, z: number;
      if (own) {
        const [px, pz, rot] = interp(own), c = Math.cos(rot), s = Math.sin(rot);
        x = px + this.x[i] * c - this.z[i] * s; z = pz + this.x[i] * s + this.z[i] * c;
      } else {
        const k = this.drag[i] > 0 ? Math.exp(-this.drag[i] * dt) : 1;
        this.vx[i] *= k; this.vz[i] *= k; this.vy[i] *= k;
        x = this.x[i] += this.vx[i] * dt; z = this.z[i] += this.vz[i] * dt; this.y[i] += this.vy[i] * dt;
      }
      const t = age / life, size = this.s0[i] + (this.s1[i] - this.s0[i]) * t, y = this.y[i];
      const r = this.cr[i], g = this.cg[i], b = this.cb[i], a = this.ca[i], sd = this.seed[i];
      switch (this.kind[i]) {
        case 0: bufs.glow.add(x, y, z, 0, 0, this.rot[i], 0, size, size, r, g, b, a, t, sd, 0); break;
        case 1: bufs.glow.add(x, y, z, 0, 0, this.rot[i], 0, size, size, r, g, b, a, t, sd, 1); break;
        case 2: bufs.smoke.add(x, y, z, 0, 0, this.rot[i], 0, size, size, r, g, b, a, t, sd, 0); break;
        case 3: { const sp = Math.hypot(this.vx[i], this.vz[i]); bufs.streak.add(x, y, z, this.vx[i], this.vz[i], 1, 0, Math.max(size, sp * this.str[i]), this.wid[i], r, g, b, a, t, sd, 0); break; }
        case 4: bufs.ring.add(x, y, z, 1, 0, 0.5, 0, size, size, r, g, b, a, t, sd, 0); break;
        default: bufs.scorch.add(x, y, z, 1, 0, 0.5, 0, size, size, r, g, b, a, t, sd, 0); break;
      }
      i++;
    }
  }

  private remove(i: number) {
    const l = --this.n; this.owner[i] = this.owner[l]; this.owner[l] = null;
    if (i === l) return;
    this.kind[i] = this.kind[l]; this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.z[i] = this.z[l]; this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l]; this.vz[i] = this.vz[l];
    this.age[i] = this.age[l]; this.life[i] = this.life[l]; this.s0[i] = this.s0[l]; this.s1[i] = this.s1[l]; this.wid[i] = this.wid[l]; this.str[i] = this.str[l];
    this.cr[i] = this.cr[l]; this.cg[i] = this.cg[l]; this.cb[i] = this.cb[l]; this.ca[i] = this.ca[l]; this.drag[i] = this.drag[l]; this.seed[i] = this.seed[l]; this.rot[i] = this.rot[l];
  }
}

/** Tumbling debris chunks as one InstancedMesh (lit, so they catch the star's light). Budget = quality profile's maxDebris. */
export class DebrisPool {
  readonly mesh: THREE.InstancedMesh;
  n = 0;
  private px: Float32Array; private py: Float32Array; private pz: Float32Array; private vx: Float32Array; private vy: Float32Array; private vz: Float32Array;
  private rx: Float32Array; private ry: Float32Array; private rz: Float32Array; private wx: Float32Array; private wy: Float32Array; private wz: Float32Array;
  private age: Float32Array; private life: Float32Array; private size: Float32Array;
  private dummy = new THREE.Object3D(); private col = new THREE.Color();
  dropped = 0;
  constructor(readonly cap: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.55, 0.8), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.65, flatShading: true }), Math.max(1, cap));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.name = 'fx-debris'; // visible so renderer.compile() sees it
    this.mesh.setColorAt(0, this.col.set(0x888888)); // allocates instanceColor
    const f = () => new Float32Array(cap);
    this.px = f(); this.py = f(); this.pz = f(); this.vx = f(); this.vy = f(); this.vz = f(); this.rx = f(); this.ry = f(); this.rz = f(); this.wx = f(); this.wy = f(); this.wz = f();
    this.age = f(); this.life = f(); this.size = f();
  }
  clear() { this.n = 0; this.mesh.count = 0; this.mesh.visible = false; }
  spawn(x: number, z: number, vx: number, vz: number, size: number, life: number, color: number): boolean {
    if (this.n >= this.cap) { this.dropped++; return false; }
    const i = this.n++, r = Math.random;
    this.px[i] = x; this.py[i] = 0; this.pz[i] = z; this.vx[i] = vx; this.vz[i] = vz; this.vy[i] = 10 + r() * 30;
    this.rx[i] = r() * 6.28; this.ry[i] = r() * 6.28; this.rz[i] = r() * 6.28; this.wx[i] = (r() - 0.5) * 12; this.wy[i] = (r() - 0.5) * 12; this.wz[i] = (r() - 0.5) * 12;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size;
    this.mesh.setColorAt(i, this.col.set(color));
    return true;
  }
  step(dt: number) {
    const d = this.dummy;
    for (let i = 0; i < this.n;) {
      const age = this.age[i] += dt;
      if (age >= this.life[i]) { this.remove(i); continue; }
      this.px[i] += this.vx[i] * dt; this.pz[i] += this.vz[i] * dt; this.py[i] += this.vy[i] * dt; this.vy[i] -= 30 * dt;
      const k = Math.exp(-0.6 * dt); this.vx[i] *= k; this.vz[i] *= k;
      this.rx[i] += this.wx[i] * dt; this.ry[i] += this.wy[i] * dt; this.rz[i] += this.wz[i] * dt;
      const t = age / this.life[i], s = this.size[i] * (t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      d.position.set(this.px[i], this.py[i], this.pz[i]); d.rotation.set(this.rx[i], this.ry[i], this.rz[i]); d.scale.setScalar(Math.max(0.001, s)); d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix); i++;
    }
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  private remove(i: number) {
    const l = --this.n; if (i === l) return;
    for (const a of [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.rx, this.ry, this.rz, this.wx, this.wy, this.wz, this.age, this.life, this.size]) a[i] = a[l];
    if (this.mesh.instanceColor) { const c = this.mesh.instanceColor; c.setXYZ(i, c.getX(l), c.getY(l), c.getZ(l)); }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
