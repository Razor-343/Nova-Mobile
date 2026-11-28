// A small deterministic simulation world: bodies + pooled projectiles + seeded RNG, stepped at a fixed dt.
// Pure logic: no rendering, DOM, audio or event-bus dependencies.
import { Rng } from '../core/rng';
import { Body } from './body';
import { applyRecoil, integrate, stepFlight } from './flight';
import { broadPhaseRadius, HitRecord, ProjectilePool } from './projectiles';
import { SpatialHash } from './spatialhash';
import { HASH_CELL, MAX_PROJECTILES, SIM_DT } from './units';

export interface WeaponSpec {
  family: number;
  /** Projectile mass; also deducted from the shooter's ammoMass. */
  projectileMass: number;
  /** Muzzle speed relative to the firing ship. */
  muzzleSpeed: number;
  radius: number;
  life: number;
  /** Max random angular spread (radians), drawn from the world RNG. */
  spread: number;
}

export interface SimWorldOptions { seed?: number; projectileCapacity?: number; cellSize?: number }

export class SimWorld {
  readonly rng: Rng;
  readonly bodies: Body[] = [];
  readonly projectiles: ProjectilePool;
  readonly hash: SpatialHash;
  tick = 0;
  time = 0;
  hitCount = 0;
  private readonly tmp = new Float64Array(2);
  /** Called for every projectile hit after momentum transfer. The record is reused: copy what you need. */
  onHit: ((h: HitRecord) => void) | null = null;
  private readonly applyAndNotify = (h: HitRecord): void => { this.applyHit(h); this.onHit?.(h); };

  constructor(opts: SimWorldOptions = {}) {
    this.rng = new Rng(opts.seed ?? 1);
    this.projectiles = new ProjectilePool(opts.projectileCapacity ?? MAX_PROJECTILES);
    this.hash = new SpatialHash(opts.cellSize ?? HASH_CELL);
  }

  /** Add a body; returns its index. Body ids are caller-chosen and must be unique. */
  addBody(b: Body): number { this.bodies.push(b); return this.bodies.length - 1; }

  /** Fire a weapon from body `idx` along `heading` (default: its facing). Returns false if out of ammo or the projectile pool is full. */
  fire(idx: number, w: WeaponSpec, heading?: number): boolean {
    const b = this.bodies[idx];
    if (!b || !b.alive || this.projectiles.count >= this.projectiles.capacity || w.projectileMass > b.ammoMass) return false;
    const a = (heading ?? b.angle) + (w.spread > 0 ? (this.rng.next() * 2 - 1) * w.spread : 0);
    const ux = Math.cos(a) * w.muzzleSpeed, uy = Math.sin(a) * w.muzzleSpeed;
    applyRecoil(b, w.projectileMass, ux, uy, this.tmp);
    const d = b.radius + w.radius + 0.01;
    return this.projectiles.spawn(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, this.tmp[0], this.tmp[1], w.projectileMass, w.radius, w.life, w.family, b.id) >= 0;
  }

  /** Advance one fixed step. */
  step(dt = SIM_DT): void {
    const bodies = this.bodies, hash = this.hash;
    hash.clear();
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.alive) continue;
      stepFlight(b, dt);
      integrate(b, dt);
      hash.insert(i, b.x, b.y, broadPhaseRadius(b));
    }
    this.projectiles.step(dt, bodies, hash);
    this.hitCount += this.projectiles.hits.drain(this.applyAndNotify);
    this.tick++; this.time += dt;
  }

  /** Momentum transfer and impact energy from a projectile hit. */
  private applyHit(h: HitRecord): void {
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (b.id !== h.targetId) continue;
      const rvx = h.vx - b.vx, rvy = h.vy - b.vy;
      b.vx += h.mass * h.vx / b.mass; b.vy += h.mass * h.vy / b.mass;
      b.damage += 0.5 * h.mass * (rvx * rvx + rvy * rvy);
      return;
    }
  }

  /** FNV-1a hash of the full sim state (bodies, projectiles, rng, tick) for determinism checks. */
  snapshotHash(): string {
    let h = 0x811c9dc5 >>> 0;
    const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
    const mixU = (u: number): void => { h = Math.imul(h ^ (u >>> 0), 0x01000193) >>> 0; };
    const mix = (v: number): void => { f64[0] = v; mixU(u32[0]); mixU(u32[1]); };
    mixU(this.tick); mixU(this.rng.getState()); mixU(this.hitCount);
    for (const b of this.bodies) {
      mixU(b.id); mixU(b.alive ? 1 : 0);
      mix(b.x); mix(b.y); mix(b.vx); mix(b.vy); mix(b.angle); mix(b.angVel);
      mix(b.hullMass); mix(b.ammoMass); mix(b.reactionMass); mix(b.damage);
    }
    const p = this.projectiles;
    mixU(p.count);
    for (let i = 0; i < p.count; i++) { mix(p.x[i]); mix(p.y[i]); mix(p.vx[i]); mix(p.vy[i]); mix(p.life[i]); mixU(p.owner[i]); mixU(p.family[i]); mix(p.serial[i]); }
    return h.toString(16).padStart(8, '0');
  }
}
