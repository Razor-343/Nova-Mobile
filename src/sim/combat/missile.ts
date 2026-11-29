// Missile seeker and guidance (addendum A3): radar / IR / command seekers that can be seduced by decoys, chaff
// and flares (ECCM resists), proportional navigation limited by thrust, and fuel burned through the rocket
// equation so each missile has a finite delta-v. The missile is a sim Body (hullMass = dry mass, reactionMass =
// fuel), so point-defence rounds hit it through the ordinary swept projectile collision.
import type { Rng } from '../../core/rng';
import { Body } from '../body';
import { deltaV } from '../flight';
import { sweepSegmentCircle } from '../collision';
import type { SeekerMode } from './ecm';
import { lockQuality } from './ecm';

export interface MissileSpec {
  seeker: SeekerMode;
  /** Dry mass and fuel (reaction mass), game mass units. */
  dryMass: number; fuelMass: number;
  /** Motor force (game units) and effective exhaust velocity (gu/s). */
  thrust: number; exhaustVelocity: number;
  /** Seeker half-angle field of view about the flight path (radians) and range (gu). Command guidance ignores both. */
  fov: number; seekerRange: number;
  /** Proportional-navigation gain N (3-5 typical). */
  navGain: number;
  /** Closing speed (gu/s) the motor boosts to along the line of sight; above it, fuel is saved for steering. */
  cruiseSpeed: number;
  /** 0..1: chance per lock evaluation to reject a countermeasure, and how much it resists jamming. */
  eccm: number;
  /** Proximity fuze radius (gu) and arming delay (s). */
  fuzeRadius: number; armTime: number;
  /** Self-destruct after this many seconds. */
  maxLife: number;
  /** Body radius for PD collision (gu). */
  radius: number;
  /** Seeker re-evaluation interval, s (default 0.25). */
  lockInterval?: number;
  /** Seeker sensitivity for jamming maths (default 1e6). */
  seekerPower?: number;
}

/** Something a seeker can see: a ship, missile or countermeasure. */
export interface Contact {
  id: number; x: number; y: number; vx: number; vy: number;
  /** Radar and infra-red signatures (ship ~1). */
  radar: number; ir: number;
  /** Jammer strength (0 = none). */
  jam: number;
  /** Countermeasure: seekers with ECCM may reject it. */
  decoy: boolean;
  /** Team: seekers never lock their own side. */
  team: number;
  /** Physical radius (gu): the fuze fires within fuzeRadius of the hull, not of the centre. */
  radius: number;
}

export class Missile {
  readonly body: Body;
  spec: MissileSpec;
  team: number;
  /** Intended target (data link), and the contact the seeker is actually locked on. */
  designated: number;
  locked = -1;
  age = 0;
  alive = true;
  /** Contact id the fuze fired on (-1 none). */
  detonatedOn = -1;
  private lockTimer = 0;
  /** Lock quality of the current track 0..1 (jamming). */
  quality = 1;

  constructor(spec: MissileSpec, id: number, team: number, target: number, x: number, y: number, vx: number, vy: number, body?: Body) {
    this.spec = spec; this.team = team; this.designated = target;
    this.body = body ?? new Body({ id });
    this.reset(id, team, target, x, y, vx, vy);
  }

  /** Re-launch this missile object (pooling): fresh fuel, age, lock. */
  reset(id: number, team: number, target: number, x: number, y: number, vx: number, vy: number, spec: MissileSpec = this.spec): void {
    this.spec = spec;
    const b = this.body, s = spec;
    b.id = id; b.x = b.px = x; b.y = b.py = y; b.vx = vx; b.vy = vy; b.angle = b.pAngle = Math.atan2(vy, vx); b.angVel = 0;
    b.radius = s.radius; b.hullMass = s.dryMass; b.reactionMass = s.fuelMass; b.moduleMass = b.cargoMass = b.ammoMass = 0;
    b.thrusters = null; b.alive = true; b.damage = 0;
    this.team = team; this.designated = target; this.locked = -1; this.age = 0; this.alive = true; this.detonatedOn = -1;
    this.lockTimer = 0; this.quality = 1;
  }

  get fuel(): number { return this.body.reactionMass; }
  /** Remaining delta-v, gu/s. */
  get deltaV(): number { return deltaV(this.spec.dryMass, this.body.reactionMass, this.spec.exhaustVelocity); }

  kill(): void { this.alive = false; this.body.alive = false; }

  /** Seeker: (re)choose the contact to home on. Called by `guide` on its interval. */
  seek(contacts: readonly Contact[], rng: Rng): void {
    const s = this.spec, b = this.body;
    if (s.seeker === 'command') { // data link: always the designated target, degraded by its jamming
      this.locked = -1;
      for (const c of contacts) if (c.id === this.designated) { this.locked = c.id; this.quality = lockQuality(s.seekerPower ?? 1e6, c.radar, Math.hypot(c.x - b.x, c.y - b.y), c.jam, s.eccm); }
      return;
    }
    // Boresight along the flight path (the body angle follows thrust, which may point sideways while steering).
    const sp = Math.hypot(b.vx, b.vy);
    const hx = sp > 0 ? b.vx / sp : Math.cos(b.angle), hy = sp > 0 ? b.vy / sp : Math.sin(b.angle), cosFov = Math.cos(s.fov);
    let best = -1, bestScore = 0, curScore = 0, bestQ = 1;
    for (const c of contacts) {
      if (c.team === this.team) continue;
      const rx = c.x - b.x, ry = c.y - b.y, r = Math.hypot(rx, ry);
      if (r > s.seekerRange || (r > 0 && (rx * hx + ry * hy) / r < cosFov)) continue;
      const sig = s.seeker === 'radar' ? c.radar : c.ir;
      if (sig <= 0) continue;
      if (c.decoy && rng.next() < s.eccm) continue; // ECCM discriminates this one
      const q = s.seeker === 'radar' ? lockQuality(s.seekerPower ?? 1e6, sig, r, c.jam, s.eccm) : 1;
      const designatedBonus = c.id === this.designated ? 1.25 : 1;
      const score = sig * q * designatedBonus / Math.max(1, r * r);
      if (c.id === this.locked) curScore = score;
      if (score > bestScore) { bestScore = score; best = c.id; bestQ = q; }
    }
    // Sticky lock: only switch to a clearly brighter contact.
    if (this.locked !== -1 && curScore > 0 && bestScore < curScore * 1.5) return;
    this.locked = best; this.quality = bestQ;
  }

  /**
   * Update velocity and fuel for dt seconds (position integration is left to the world, or use stepMissile).
   * Proportional navigation toward the locked contact; with no lock (or no fuel) the missile coasts.
   */
  guide(dt: number, contacts: readonly Contact[], rng: Rng): void {
    if (!this.alive) return;
    const s = this.spec, b = this.body;
    this.age += dt;
    if (this.age >= s.maxLife) { this.kill(); return; }
    this.lockTimer -= dt;
    if (this.lockTimer <= 0) { this.seek(contacts, rng); this.lockTimer += s.lockInterval ?? 0.25; }
    let c: Contact | null = null;
    for (const k of contacts) if (k.id === this.locked) { c = k; break; }
    if (!c || b.reactionMass <= 0) return;
    const rx = c.x - b.x, ry = c.y - b.y, vx = c.vx - b.vx, vy = c.vy - b.vy;
    const r2 = Math.max(1e-9, rx * rx + ry * ry), r = Math.sqrt(r2);
    const ux = rx / r, uy = ry / r;
    const vc = -(rx * vx + ry * vy) / r; // closing speed
    const losRate = (rx * vy - ry * vx) / r2; // d(lambda)/dt
    // Poor lock (jamming) corrupts the measured line-of-sight rate.
    const noisy = losRate + (1 - this.quality) * rng.gauss() * 0.5;
    const aMax = s.thrust / b.mass;
    // Lateral PN command (perpendicular to LOS); spare motor authority boosts along the LOS up to cruise closing speed.
    let aLat = s.navGain * Math.max(vc, 10) * noisy;
    if (Math.abs(aLat) > aMax) aLat = Math.sign(aLat) * aMax;
    const spare = Math.sqrt(Math.max(0, aMax * aMax - aLat * aLat));
    const aAx = vc < s.cruiseSpeed ? Math.min(spare, (s.cruiseSpeed - vc) / dt) : 0;
    const ax = -uy * aLat + ux * aAx, ay = ux * aLat + uy * aAx;
    const a = Math.hypot(ax, ay);
    if (a <= 0) return;
    // Rocket equation: burn dm for a force of m*|a| over dt.
    const m0 = b.mass;
    let dm = m0 * a * dt / s.exhaustVelocity;
    if (dm > b.reactionMass) dm = b.reactionMass;
    const dv = s.exhaustVelocity * Math.log(m0 / (m0 - dm));
    b.vx += ax / a * dv; b.vy += ay / a * dv;
    b.reactionMass -= dm;
    b.angle = Math.atan2(ay, ax);
  }

  /**
   * Proximity fuze over the last step: the body moved (px,py) -> (x,y); a contact at end position (c.x, c.y)
   * moved back by c.v*dt. Fires on the designated or locked contact, or any enemy ship (not countermeasures).
   * Returns the contact id, or -1.
   */
  fuze(dt: number, contacts: readonly Contact[]): number {
    if (!this.alive || this.age < this.spec.armTime) return -1;
    const b = this.body;
    let bestT = 2, best = -1;
    for (const c of contacts) {
      if (c.team === this.team || c.decoy) continue;
      const cx0 = c.x - c.vx * dt, cy0 = c.y - c.vy * dt;
      const t = sweepSegmentCircle(b.px - cx0, b.py - cy0, (b.x - b.px) - c.vx * dt, (b.y - b.py) - c.vy * dt, 0, 0, this.spec.fuzeRadius + c.radius);
      if (t >= 0 && t < bestT) { bestT = t; best = c.id; }
    }
    if (best !== -1) { this.detonatedOn = best; this.kill(); }
    return best;
  }
}

/** Standalone step (guide, integrate, fuze) for a missile not owned by a SimWorld. Returns the fuzed contact or -1. */
export function stepMissile(m: Missile, dt: number, contacts: readonly Contact[], rng: Rng): number {
  m.guide(dt, contacts, rng);
  if (!m.alive) return -1;
  const b = m.body;
  b.px = b.x; b.py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
  return m.fuze(dt, contacts);
}

/** A reasonable anti-ship missile for tests and the sandbox (A2 relative speeds: ~1/10 of a railgun slug). */
export const DEFAULT_MISSILE: MissileSpec = {
  seeker: 'radar', dryMass: 0.5, fuelMass: 0.5, thrust: 150, exhaustVelocity: 400, fov: 0.6, seekerRange: 2500,
  navGain: 4, cruiseSpeed: 200, eccm: 0.3, fuzeRadius: 4, armTime: 0.3, maxLife: 25, radius: 0.8,
};
