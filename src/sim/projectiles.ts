// Pooled struct-of-arrays projectile system. Fixed capacity, no allocation per shot or step.
// Live projectiles are packed in [0, count); despawn swap-removes, so indices are NOT stable across steps
// (use `serial` for identity). Collision is swept: the projectile's step segment is tested, in the frame of
// each candidate body, against the body circle through a spatial hash, taking the earliest time of impact.
import type { Body } from './body';
import { sweepSegmentCircle } from './collision';
import { SpatialHash } from './spatialhash';
import { MAX_PROJECTILES, MAX_PROJECTILE_RADIUS } from './units';

export interface HitRecord {
  serial: number; owner: number; family: number; targetId: number;
  /** Fraction of the step at which impact occurred, in [0, 1]. */
  t: number;
  x: number; y: number; vx: number; vy: number; mass: number;
}

/** Fixed-size ring buffer of hit results; when full the oldest entries are overwritten (counted in `overflow`). */
export class HitBuffer {
  private readonly cap: number;
  private readonly data: Float64Array; // 11 doubles per record
  private start = 0; count = 0; overflow = 0;
  private readonly rec: HitRecord = { serial: 0, owner: 0, family: 0, targetId: 0, t: 0, x: 0, y: 0, vx: 0, vy: 0, mass: 0 };
  constructor(capacity = 512) { this.cap = capacity; this.data = new Float64Array(capacity * 10); }

  push(serial: number, owner: number, family: number, targetId: number, t: number, x: number, y: number, vx: number, vy: number, mass: number): void {
    let slot: number;
    if (this.count === this.cap) { slot = this.start; this.start = (this.start + 1) % this.cap; this.overflow++; }
    else { slot = (this.start + this.count) % this.cap; this.count++; }
    const d = this.data, o = slot * 10;
    d[o] = serial; d[o + 1] = owner; d[o + 2] = family; d[o + 3] = targetId; d[o + 4] = t;
    d[o + 5] = x; d[o + 6] = y; d[o + 7] = vx; d[o + 8] = vy; d[o + 9] = mass;
  }

  /** Visit and remove all buffered hits, oldest first. The record object is reused: copy what you need. */
  drain(fn: (h: HitRecord) => void): number {
    const n = this.count, r = this.rec, d = this.data;
    for (let i = 0; i < n; i++) {
      const o = ((this.start + i) % this.cap) * 10;
      r.serial = d[o]; r.owner = d[o + 1]; r.family = d[o + 2]; r.targetId = d[o + 3]; r.t = d[o + 4];
      r.x = d[o + 5]; r.y = d[o + 6]; r.vx = d[o + 7]; r.vy = d[o + 8]; r.mass = d[o + 9];
      fn(r);
    }
    this.start = 0; this.count = 0;
    return n;
  }
}

/** Radius for inserting a body into the broad-phase hash so that swept tests never miss it. */
export function broadPhaseRadius(b: Body): number {
  return b.radius + MAX_PROJECTILE_RADIUS + Math.hypot(b.x - b.px, b.y - b.py);
}

export class ProjectilePool {
  readonly capacity: number;
  count = 0;
  /** Spawns refused because the pool was full. */
  rejected = 0;
  readonly x: Float64Array; readonly y: Float64Array;
  /** Position at the start of the last step (render interpolation). */
  readonly px: Float64Array; readonly py: Float64Array;
  readonly vx: Float64Array; readonly vy: Float64Array;
  readonly mass: Float64Array; readonly radius: Float64Array;
  /** Remaining lifetime in seconds. */
  readonly life: Float64Array;
  readonly family: Uint8Array;
  readonly owner: Int32Array;
  readonly serial: Float64Array;
  readonly hits: HitBuffer;
  private nextSerial = 1;
  /** Optional rule: may a projectile owned by `owner` collide with this body? Default: everything but the owner. */
  canCollide: ((owner: number, target: Body) => boolean) | null = null;
  // per-projectile query state
  private cx0 = 0; private cy0 = 0; private cdx = 0; private cdy = 0; private cOwner = 0; private cRad = 0;
  private bestT = -1; private bestId = -1;
  private bodies: Body[] = [];
  private readonly visitor = (id: number): void => this.consider(id);

  constructor(capacity = MAX_PROJECTILES, hitCapacity = 512) {
    this.capacity = capacity;
    const f = () => new Float64Array(capacity);
    this.x = f(); this.y = f(); this.px = f(); this.py = f(); this.vx = f(); this.vy = f();
    this.mass = f(); this.radius = f(); this.life = f(); this.serial = f();
    this.family = new Uint8Array(capacity); this.owner = new Int32Array(capacity);
    this.hits = new HitBuffer(hitCapacity);
  }

  /** Spawn a projectile; returns its index, or -1 if the pool is full. */
  spawn(x: number, y: number, vx: number, vy: number, mass: number, radius: number, life: number, family: number, owner: number): number {
    if (this.count >= this.capacity) { this.rejected++; return -1; }
    const i = this.count++;
    this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.mass[i] = mass; this.radius[i] = radius; this.life[i] = life; this.family[i] = family; this.owner[i] = owner;
    this.serial[i] = this.nextSerial++;
    return i;
  }

  /** Remove projectile i by moving the last live one into its slot. */
  despawn(i: number): void {
    const l = --this.count;
    if (i !== l) {
      this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.px[i] = this.px[l]; this.py[i] = this.py[l];
      this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l]; this.mass[i] = this.mass[l]; this.radius[i] = this.radius[l];
      this.life[i] = this.life[l]; this.family[i] = this.family[l]; this.owner[i] = this.owner[l]; this.serial[i] = this.serial[l];
    }
  }

  clear(): void { this.count = 0; }

  private consider(id: number): void {
    const b = this.bodies[id];
    if (!b || !b.alive || b.id === this.cOwner || (this.canCollide && !this.canCollide(this.cOwner, b))) return;
    // Relative motion: projectile minus body, against a circle at the body's start-of-step position... expressed
    // with the body at the origin: P_rel(t) = (p0 - b0) + t*((p1 - p0) - (b1 - b0)).
    const rx = this.cx0 - b.px, ry = this.cy0 - b.py;
    const rdx = this.cdx - (b.x - b.px), rdy = this.cdy - (b.y - b.py);
    const t = sweepSegmentCircle(rx, ry, rdx, rdy, 0, 0, b.radius + this.cRad);
    if (t < 0) return;
    if (this.bestT < 0 || t < this.bestT || (t === this.bestT && id < this.bestId)) { this.bestT = t; this.bestId = id; }
  }

  /**
   * Advance all projectiles by dt. `bodies` must already be at their end-of-step pose (with px/py = start-of-step)
   * and `hash` must hold each body (hash id = index in `bodies`) inserted with at least broadPhaseRadius(body).
   * Hits are pushed to `this.hits` and the projectile is despawned. Expired projectiles are despawned silently.
   */
  step(dt: number, bodies: Body[], hash: SpatialHash): void {
    this.bodies = bodies;
    for (let i = this.count - 1; i >= 0; i--) { // descending: swap-remove only moves already-processed projectiles
      const x0 = this.x[i], y0 = this.y[i];
      const dx = this.vx[i] * dt, dy = this.vy[i] * dt;
      this.px[i] = x0; this.py[i] = y0;
      this.cx0 = x0; this.cy0 = y0; this.cdx = dx; this.cdy = dy; this.cOwner = this.owner[i]; this.cRad = this.radius[i];
      this.bestT = -1; this.bestId = -1;
      hash.querySegment(x0, y0, x0 + dx, y0 + dy, this.visitor);
      if (this.bestT >= 0) {
        const t = this.bestT;
        this.hits.push(this.serial[i], this.owner[i], this.family[i], bodies[this.bestId].id, t, x0 + dx * t, y0 + dy * t, this.vx[i], this.vy[i], this.mass[i]);
        this.despawn(i);
        continue;
      }
      this.x[i] = x0 + dx; this.y[i] = y0 + dy;
      this.life[i] -= dt;
      if (this.life[i] <= 0) this.despawn(i);
    }
    this.bodies = EMPTY;
  }
}
const EMPTY: Body[] = [];
