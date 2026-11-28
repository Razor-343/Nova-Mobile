// Combat overlay in the three.js scene (addendum A5, ISL-34): threat/envelope rings, ordnance trajectories and debris.
// Everything is preallocated: one shared unit-circle geometry for the pooled rings, one LineSegments buffer for all
// trajectories, one Points buffer sized to the debris pool. Nothing is allocated per frame, and dispose() frees it all.
// Sim (x, z) maps to world (x, y, z) with the overlay drawn just above the play plane.
import * as THREE from 'three';
import type { CombatView, OrdnanceView, RingKind } from '../sim/combat/view';
import { TRAJECTORY_POINTS } from '../sim/combat/view';
import type { ProjectilePool } from '../sim/projectiles';

export const MAX_RINGS = 24;
export const MAX_TRACKS = 48;
const CIRCLE_SEGMENTS = 96;
const SEGS_PER_TRACK = TRAJECTORY_POINTS - 1;
const OVERLAY_Y = 1;

const RING_COLOR: Record<RingKind, number> = { pd: 0x6fe08a, gun: 0x40e0ff, missile: 0xffc04a, threat: 0xff5040 };
const RING_OPACITY: Record<RingKind, number> = { pd: 0.35, gun: 0.35, missile: 0.35, threat: 0.55 };
const COL_LOCK: [number, number, number] = [1, 0.25, 0.2], COL_HOSTILE: [number, number, number] = [1, 0.62, 0.25], COL_OTHER: [number, number, number] = [0.45, 0.85, 1];

/** Where a ship is drawn this frame (interpolated), or null if it is gone; lets rings follow ships between 10 Hz views. */
export type ShipPos = (shipId: number) => [number, number] | null;

export class CombatOverlay {
  readonly group = new THREE.Group();
  private rings: THREE.LineLoop[] = [];
  private ringGeo: THREE.BufferGeometry;
  private ringMats: Record<RingKind, THREE.LineBasicMaterial>;
  private trackGeo = new THREE.BufferGeometry();
  private trackPos: Float32Array; private trackCol: Float32Array;
  private tracks: THREE.LineSegments;
  private debrisGeo = new THREE.BufferGeometry();
  private debrisPos: Float32Array;
  private debris: THREE.Points;
  private view: CombatView | null = null;
  private viewAt = 0;
  private disposed = false;

  constructor(private pool: ProjectilePool, private shipPos: ShipPos) {
    const circle = new Float32Array(CIRCLE_SEGMENTS * 3);
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) { const a = i / CIRCLE_SEGMENTS * Math.PI * 2; circle[i * 3] = Math.cos(a); circle[i * 3 + 2] = Math.sin(a); }
    this.ringGeo = new THREE.BufferGeometry(); this.ringGeo.setAttribute('position', new THREE.BufferAttribute(circle, 3));
    const mat = (c: number, o: number) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, depthWrite: false });
    this.ringMats = { pd: mat(RING_COLOR.pd, RING_OPACITY.pd), gun: mat(RING_COLOR.gun, RING_OPACITY.gun), missile: mat(RING_COLOR.missile, RING_OPACITY.missile), threat: mat(RING_COLOR.threat, RING_OPACITY.threat) };
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = new THREE.LineLoop(this.ringGeo, this.ringMats.gun);
      r.visible = false; r.frustumCulled = false; r.renderOrder = 5; r.position.y = OVERLAY_Y; this.rings.push(r); this.group.add(r);
    }
    const verts = MAX_TRACKS * SEGS_PER_TRACK * 2;
    this.trackPos = new Float32Array(verts * 3); this.trackCol = new Float32Array(verts * 3);
    this.trackGeo.setAttribute('position', new THREE.BufferAttribute(this.trackPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.trackGeo.setAttribute('color', new THREE.BufferAttribute(this.trackCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.trackGeo.setDrawRange(0, 0);
    this.tracks = new THREE.LineSegments(this.trackGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    this.tracks.frustumCulled = false; this.tracks.renderOrder = 6; this.group.add(this.tracks);
    this.debrisPos = new Float32Array(pool.capacity * 3);
    this.debrisGeo.setAttribute('position', new THREE.BufferAttribute(this.debrisPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.debrisGeo.setDrawRange(0, 0);
    this.debris = new THREE.Points(this.debrisGeo, new THREE.PointsMaterial({ color: 0xffb070, size: 2.5, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false }));
    this.debris.frustumCulled = false; this.debris.renderOrder = 4; this.group.add(this.debris);
  }

  /** Latest view-model and the wall-clock time (ms) it was taken; trajectories are advanced from there each frame. */
  setView(v: CombatView, nowMs: number) { this.view = v; this.viewAt = nowMs; }
  /** Seconds since the view was taken, bounded so a stalled HUD cannot fling tracks across the map. */
  elapsed(nowMs: number): number { return Math.min(0.25, Math.max(0, (nowMs - this.viewAt) / 1000)); }

  /** Per frame. `alpha` is the fixed-step interpolation factor used for debris, `nowMs` is performance.now(). */
  update(alpha: number, nowMs: number) {
    if (this.disposed) return;
    const v = this.view, e = this.elapsed(nowMs);
    let nr = 0;
    if (v) for (const r of v.rings) {
      if (nr >= MAX_RINGS) break;
      const m = this.rings[nr++], p = this.shipPos(r.shipId);
      m.material = this.ringMats[r.kind]; m.visible = true;
      m.position.set(p ? p[0] : r.x, OVERLAY_Y, p ? p[1] : r.z); m.scale.set(r.r, 1, r.r);
    }
    for (let i = nr; i < MAX_RINGS; i++) this.rings[i].visible = false;
    this.writeTracks(v ? v.ordnance : [], e);
    const p = this.pool; let n = 0;
    for (let i = 0; i < p.count; i++) {
      this.debrisPos[n * 3] = p.px[i] + (p.x[i] - p.px[i]) * alpha; this.debrisPos[n * 3 + 1] = OVERLAY_Y; this.debrisPos[n * 3 + 2] = p.py[i] + (p.y[i] - p.py[i]) * alpha; n++;
    }
    this.debrisGeo.setDrawRange(0, n); (this.debrisGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private writeTracks(ord: readonly OrdnanceView[], e: number) {
    const P = this.trackPos, C = this.trackCol; let o = 0, nt = 0;
    for (const t of ord) {
      if (nt >= MAX_TRACKS || t.path.length < 4) continue;
      nt++;
      const c = t.lockedOnPlayer ? COL_LOCK : t.hostile ? COL_HOSTILE : COL_OTHER, dx = t.vx * e, dz = t.vz * e;
      for (let k = 0; k + 3 < t.path.length; k += 2) {
        P[o] = t.path[k] + dx; P[o + 1] = OVERLAY_Y; P[o + 2] = t.path[k + 1] + dz;
        P[o + 3] = t.path[k + 2] + dx; P[o + 4] = OVERLAY_Y; P[o + 5] = t.path[k + 3] + dz;
        for (let j = 0; j < 2; j++) { C[o + j * 3] = c[0]; C[o + j * 3 + 1] = c[1]; C[o + j * 3 + 2] = c[2]; }
        o += 6;
      }
    }
    this.trackGeo.setDrawRange(0, o / 3);
    (this.trackGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (this.trackGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Free every GPU resource and detach from the scene. Safe to call twice. */
  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.group.removeFromParent();
    this.ringGeo.dispose(); this.trackGeo.dispose(); this.debrisGeo.dispose();
    for (const m of Object.values(this.ringMats)) m.dispose();
    (this.tracks.material as THREE.Material).dispose(); (this.debris.material as THREE.Material).dispose();
    this.rings.length = 0; this.view = null;
  }
}
