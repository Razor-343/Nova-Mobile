// Debris (addendum A2): destroyed ships and missiles leave a budgeted pool of short-lived fragments that are real
// simulated bodies and can hit ships. Reuses ProjectilePool, so fragments get the same swept collision and
// spatial-hash broad phase as shots. When the budget is short, fewer heavier fragments carry the same mass.
import type { Rng } from '../../core/rng';
import type { Body } from '../body';
import { HitRecord, ProjectilePool } from '../projectiles';
import type { SpatialHash } from '../spatialhash';

/** Projectile family used for debris fragments. */
export const DEBRIS_FAMILY = 250;
/** Default fragment budget (Medium tier); Low tier should halve it. */
export const DEBRIS_BUDGET = 300;
export const DEBRIS_RADIUS = 0.4;

export class DebrisField {
  readonly pool: ProjectilePool;
  /** Fragments spawned in total. */
  spawned = 0;
  /** Bursts that were thinned (fewer, heavier fragments) because of the budget. */
  thinned = 0;
  /** Mass that could not be spawned at all because the budget was exhausted. */
  droppedMass = 0;

  constructor(readonly budget = DEBRIS_BUDGET, hitCapacity = 256) { this.pool = new ProjectilePool(budget, hitCapacity); }

  get count(): number { return this.pool.count; }

  /**
   * Spawn up to `n` fragments sharing `totalMass`, from (x, y) with the wreck's velocity (vx, vy) plus a random
   * outward velocity up to `speed`. Lifetimes are 0.5-1x `life` seconds. `owner` is excluded from collisions
   * (use the wreck's body id, or -1). Returns the number spawned.
   */
  burst(x: number, y: number, vx: number, vy: number, totalMass: number, n: number, speed: number, life: number, rng: Rng, owner = -1): number {
    const room = this.budget - this.pool.count;
    const k = Math.max(0, Math.min(n, room));
    if (k <= 0 || !(totalMass > 0)) { if (totalMass > 0) this.droppedMass += totalMass; return 0; }
    if (k < n) this.thinned++;
    const m = totalMass / k;
    for (let i = 0; i < k; i++) {
      const a = rng.next() * Math.PI * 2, s = speed * (0.3 + 0.7 * rng.next());
      const ox = Math.cos(a), oy = Math.sin(a);
      this.pool.spawn(x + ox * 0.5, y + oy * 0.5, vx + ox * s, vy + oy * s, m, DEBRIS_RADIUS, life * (0.5 + 0.5 * rng.next()), DEBRIS_FAMILY, owner);
    }
    this.spawned += k;
    return k;
  }

  /**
   * Advance fragments (same contract as ProjectilePool.step: bodies at end-of-step pose, hash filled with
   * broadPhaseRadius). Each hit is passed to `onHit` (record reused) and the fragment is removed. Returns hits.
   */
  step(dt: number, bodies: Body[], hash: SpatialHash, onHit: (h: HitRecord) => void): number {
    this.pool.step(dt, bodies, hash);
    return this.pool.hits.drain(onHit);
  }

  /** Total fragment mass in flight. */
  get mass(): number { let s = 0; for (let i = 0; i < this.pool.count; i++) s += this.pool.mass[i]; return s; }
  clear(): void { this.pool.clear(); }
}
