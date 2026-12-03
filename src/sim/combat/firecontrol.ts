// Fire control (addendum A3): lead calculation, a tracking computer that walks its stream onto the target from
// observed misses, threat ranking for automatic point defence (closest time to impact first), and the PD
// controller that assigns mounts and fires. Point defence can fail: mounts have finite rate, slew and retarget
// time, so a large enough salvo saturates them (tests/combat/pd-curve.test.ts).
import type { Rng } from '../../core/rng';

/**
 * Earliest time t >= 0 at which a projectile fired now at `speed` (relative to the shooter) meets a target at
 * relative position (rx, ry) moving with relative velocity (rvx, rvy). -1 if no intercept exists.
 */
export function interceptTime(rx: number, ry: number, rvx: number, rvy: number, speed: number): number {
  const a = rvx * rvx + rvy * rvy - speed * speed;
  const b = 2 * (rx * rvx + ry * rvy);
  const c = rx * rx + ry * ry;
  if (c === 0) return 0;
  if (Math.abs(a) < 1e-9) { // target speed == projectile speed: linear
    if (b >= 0) return -1;
    return -c / b;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
  const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
  return lo >= 0 ? lo : hi >= 0 ? hi : -1;
}

/** Firing solution written by `leadSolution` (reused). */
export class Solution {
  /** Time of flight to intercept, s (-1 = none). */
  t = -1;
  /** Aim angle (world, radians). */
  angle = 0;
  /** Predicted intercept point (world). */
  x = 0; y = 0;
}

/**
 * Lead solution against a target with constant acceleration (tax, tay): iterates the constant-velocity intercept,
 * folding in the target's acceleration over the time of flight. Positions/velocities are world frame.
 */
export function leadSolution(sx: number, sy: number, svx: number, svy: number, tx: number, ty: number, tvx: number, tvy: number,
  tax: number, tay: number, speed: number, out: Solution = new Solution()): Solution {
  const rx = tx - sx, ry = ty - sy, rvx = tvx - svx, rvy = tvy - svy;
  let t = interceptTime(rx, ry, rvx, rvy, speed);
  if (t >= 0 && (tax !== 0 || tay !== 0)) {
    for (let k = 0; k < 4; k++) {
      // Treat the acceleration as extra relative offset at time t: aim at r + v t + a t^2 / 2.
      const px = rx + rvx * t + 0.5 * tax * t * t, py = ry + rvy * t + 0.5 * tay * t * t;
      const nt = Math.hypot(px, py) / speed;
      if (Math.abs(nt - t) < 1e-6) { t = nt; break; }
      t = nt;
    }
  }
  out.t = t;
  if (t < 0) { out.angle = Math.atan2(ry, rx); out.x = tx; out.y = ty; return out; }
  const px = rx + rvx * t + 0.5 * tax * t * t, py = ry + rvy * t + 0.5 * tay * t * t;
  out.angle = Math.atan2(py, px); out.x = sx + px; out.y = sy + py;
  return out;
}

const wrap = (a: number): number => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

export interface TrackerSpec {
  /** Sensor aim error 1-sigma on acquisition, radians. */
  sigma: number;
  /** Shot-to-shot jitter 1-sigma, radians. */
  jitter: number;
  /** Fraction of the observed miss corrected per observation (stream walking; tracer rounds raise it). */
  walkGain: number;
}

/** Tracer rounds let the tracking computer see its stream: walk gain multiplier (addendum A4: tracer helps aim). */
export const TRACER_WALK_BONUS = 1.6;
/** Tracker spec with the walk gain raised for tracer ammo (capped at 0.9). */
export const withTracer = (s: TrackerSpec, tracer: boolean | undefined): TrackerSpec =>
  tracer ? { ...s, walkGain: Math.min(0.9, s.walkGain * TRACER_WALK_BONUS) } : s;

/**
 * Tracking computer. On acquisition its aim carries a bias drawn from the sensor error (worse under ECM); each
 * observed miss walks the stream onto the target by `walkGain`. Fatigue and ECM widen the jitter.
 */
export class TrackingComputer {
  bias = 0;
  target = -1;
  /** Extra multiplier on sigma and jitter (ECM, fatigue): 1 = nominal. Set by the caller. */
  noise = 1;
  constructor(public spec: TrackerSpec) {}
  acquire(target: number, rng: Rng): void { this.target = target; this.bias = rng.gauss() * this.spec.sigma * this.noise; }
  /** Feed back an observed angular miss (aimed minus true bearing of the target at closest approach). */
  observe(missAngle: number): void { this.bias -= this.spec.walkGain * missAngle; }
  /** Walk without per-shot feedback: an idealised tracer correction from the known bias. */
  walk(k = 1): void { this.bias *= 1 - this.spec.walkGain * k; }
  aim(ideal: number, rng: Rng): number { return wrap(ideal + this.bias + rng.gauss() * this.spec.jitter * this.noise); }
  drop(): void { this.target = -1; this.bias = 0; }
}

/** An incoming object as seen by point defence. Positions and velocities world frame. */
export interface Threat { id: number; x: number; y: number; vx: number; vy: number; alive: boolean }

/**
 * Time until the threat comes within `radius` of a defender at (dx, dy) moving at (dvx, dvy), assuming straight
 * lines. Returns Infinity when it will miss (or is receding).
 */
export function timeToImpact(dx: number, dy: number, dvx: number, dvy: number, radius: number, t: Threat): number {
  const rx = t.x - dx, ry = t.y - dy, vx = t.vx - dvx, vy = t.vy - dvy;
  const c = rx * rx + ry * ry - radius * radius;
  if (c <= 0) return 0;
  const a = vx * vx + vy * vy, b = rx * vx + ry * vy;
  if (a === 0 || b >= 0) return Infinity;
  const disc = b * b - a * c;
  if (disc < 0) return Infinity;
  return (-b - Math.sqrt(disc)) / a;
}

/** Time of closest approach (>= 0) between the defender and a threat. */
export function closestApproachTime(dx: number, dy: number, dvx: number, dvy: number, t: Threat): number {
  const rx = t.x - dx, ry = t.y - dy, vx = t.vx - dvx, vy = t.vy - dvy;
  const a = vx * vx + vy * vy;
  return a === 0 ? 0 : Math.max(0, -(rx * vx + ry * vy) / a);
}

/**
 * Rank live threats for point defence: those on a collision course (within `radius`) by time to impact, then the
 * rest by time of closest approach; ties by id. Writes indices into `out` and returns it (no allocation if reused).
 */
export function prioritise(threats: readonly Threat[], dx: number, dy: number, dvx: number, dvy: number, radius: number, out: number[] = [], keys: number[] = []): number[] {
  out.length = 0; keys.length = 0;
  for (let i = 0; i < threats.length; i++) {
    const t = threats[i];
    if (!t.alive) continue;
    const tti = timeToImpact(dx, dy, dvx, dvy, radius, t);
    keys[i] = tti < Infinity ? tti : 1e6 + closestApproachTime(dx, dy, dvx, dvy, t);
    // insertion sort by (key, id): threat counts are small (<= 60 missiles)
    let j = out.length; out.push(i);
    while (j > 0) {
      const p = out[j - 1];
      if (keys[p] < keys[i] || (keys[p] === keys[i] && threats[p].id <= t.id)) break;
      out[j] = p; j--;
    }
    out[j] = i;
  }
  return out;
}

export interface PdMountSpec {
  /** Rounds per second. */
  rate: number;
  /** Muzzle speed, gu/s. */
  muzzleSpeed: number;
  /** Engagement range, gu. */
  range: number;
  /** Seconds to slew and settle on a new target. */
  retarget: number;
  tracker: TrackerSpec;
}

export class PdMount {
  readonly spec: PdMountSpec;
  readonly tracker: TrackingComputer;
  /** Threat id being engaged, or -1. */
  target = -1;
  /** Seconds until the mount may fire (retarget settle or rate cooldown). */
  cooldown = 0;
  /** Rate multiplier (heat, damage, power), set by the caller. 0 disables the mount. */
  rateFactor = 1;
  fired = 0;
  constructor(spec: PdMountSpec) { this.spec = spec; this.tracker = new TrackingComputer(spec.tracker); }
}

/** Fire callback: spawn a PD round from the mount at world angle `angle`; return false if it could not (pool full, no ammo). */
export type PdFire = (mount: number, angle: number) => boolean;

/**
 * Automatic point defence for one ship. Each step: rank threats, keep each mount on its target while it lives and
 * stays in range, otherwise hand it the highest-priority threat with the fewest mounts on it (paying `retarget`),
 * then fire at `rate` with a lead solution and the tracker's walked aim.
 */
export class PointDefence {
  readonly mounts: PdMount[];
  private readonly order: number[] = [];
  private readonly keys: number[] = [];
  private readonly sol = new Solution();
  private assigned = new Map<number, number>();
  constructor(specs: PdMountSpec[]) { this.mounts = specs.map(s => new PdMount(s)); }

  step(dt: number, dx: number, dy: number, dvx: number, dvy: number, radius: number, threats: readonly Threat[], rng: Rng, fire: PdFire): void {
    const order = prioritise(threats, dx, dy, dvx, dvy, radius, this.order, this.keys);
    const asg = this.assigned; asg.clear();
    const byId = (id: number): Threat | null => { for (const i of order) if (threats[i].id === id) return threats[i]; return null; };
    // Keep valid assignments.
    for (const m of this.mounts) {
      if (m.target < 0) continue;
      const t = byId(m.target);
      if (!t || Math.hypot(t.x - dx, t.y - dy) > m.spec.range) { m.target = -1; m.tracker.drop(); continue; }
      asg.set(t.id, (asg.get(t.id) ?? 0) + 1);
    }
    for (let mi = 0; mi < this.mounts.length; mi++) {
      const m = this.mounts[mi];
      if (m.rateFactor <= 0) continue;
      if (m.target < 0) {
        let best: Threat | null = null, bestN = Infinity;
        for (const i of order) {
          const t = threats[i];
          if (Math.hypot(t.x - dx, t.y - dy) > m.spec.range) continue;
          const n = asg.get(t.id) ?? 0;
          if (n < bestN) { best = t; bestN = n; if (n === 0) break; }
        }
        if (!best) continue;
        m.target = best.id; asg.set(best.id, bestN + 1);
        m.tracker.acquire(best.id, rng);
        m.cooldown = Math.max(m.cooldown, m.spec.retarget);
      }
      m.cooldown -= dt;
      const t = byId(m.target);
      if (!t) continue;
      const interval = 1 / (m.spec.rate * m.rateFactor);
      while (m.cooldown <= 0) {
        const s = leadSolution(dx, dy, dvx, dvy, t.x, t.y, t.vx, t.vy, 0, 0, m.spec.muzzleSpeed, this.sol);
        if (s.t < 0) { m.cooldown = 0; break; }
        if (!fire(mi, m.tracker.aim(s.angle, rng))) { m.cooldown = 0; break; }
        m.fired++;
        m.tracker.walk();
        m.cooldown += interval;
      }
    }
  }
}
