// Combat tactics for AI ships (addendum A5). Decides where to fly, which way to face, what to fire, which ammo to load
// and which fire-control preset to run. It only produces an intent: the arena carries it out through the same
// flight, fire-control, ammo and damage systems the player uses, so the AI gets no special hit or damage rules.
// Pure and deterministic: no RNG, no clock other than what the caller passes in.
import type { AmmoRecord, EngagementClass, WeaponRecord } from '../../content/schema';
import type { FirePreset } from '../combat/view';

/** Ship-frame bearing of each facing's normal (fore, port, aft, starboard), radians counter-clockwise from the bow. */
export const FACING_BEARING: readonly number[] = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

export interface TacticalSelf {
  x: number; z: number; vx: number; vz: number; rot: number;
  /** Top speed (gu/s). */
  speed: number;
  /** Remaining armour per facing, mm (fore, port, aft, starboard). */
  armour: ArrayLike<number>;
  /** Longest reach of fixed (nose) guns, turrets, and stand-off weapons (railguns, launchers), gu; 0 = none. */
  fixedRange: number; turretRange: number; standoffRange: number; launcherRange: number;
  /** Launchers with ordnance left. */
  hasLaunchers: boolean;
  /** A fixed (nose) weapon with rounds is ready to fire within a second or so: worth pointing the nose. */
  fixedReady: boolean;
  mobilityKill: boolean; firepowerKill: boolean;
  /** Seed-free per-ship phase (e.g. id) so ships of a group do not orbit in lockstep. */
  phase: number;
}

export interface TacticalTarget { x: number; z: number; vx: number; vz: number; size: number; crippled: boolean }

/** Incoming ordnance aimed at this ship. */
export interface IncomingThreat { x: number; z: number; vx: number; vz: number; tti: number }

export interface Intent {
  /** Heading to turn to, radians. */
  face: number;
  /** Wanted velocity (flight assist steers toward it). */
  vx: number; vz: number;
  fireGuns: boolean; fireLaunchers: boolean;
  preset: FirePreset;
  /** Burning across the line of an incoming round (A5 beat 2: dodge by changing thrust vector). */
  evading: boolean;
  engagement: EngagementClass;
  /** The facing chosen to present to the enemy when not pointing guns (A5 beat 4). */
  presented: number;
}

export const newIntent = (): Intent => ({ face: 0, vx: 0, vz: 0, fireGuns: false, fireLaunchers: false, preset: 'balanced', evading: false, engagement: 'frigate', presented: 0 });

/** Engagement class of a target hull size (1 fighter, 2 frigate, 3 capital). Missiles are 'swarm'. */
export const engagementOf = (size: number): EngagementClass => (size <= 1 ? 'fighter' : size === 2 ? 'frigate' : 'capital');

/** Evade when a threat will arrive within this many seconds. */
export const EVADE_TTI = 6;
/** Range (fraction of gun reach) inside which the fight is a knife fight: alpha strike. */
export const KNIFE_FRACTION = 0.45;
/** Closing speed (fraction of top speed) once inside weapon reach. */
export const APPROACH = 0.3;

/** Whether a ship should keep shooting `t`: a crippled ship (no drive or no weapons) is left drifting for boarding (A5 beat 5, design 8.2). */
export const worthEngaging = (t: { crippled: boolean; dead: boolean }): boolean => !t.dead && !t.crippled;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Facing with the most armour left. Ties go to the lower index (the bow). */
export function bestFacing(armour: ArrayLike<number>): number {
  let best = 0;
  for (let f = 1; f < 4; f++) if (armour[f] > armour[best] + 1e-9) best = f;
  return best;
}

/** Decide one think tick. Writes and returns `out`. */
export function decide(self: TacticalSelf, t: TacticalTarget, threats: readonly IncomingThreat[], out: Intent = newIntent()): Intent {
  const dx = t.x - self.x, dz = t.z - self.z, dist = Math.hypot(dx, dz) || 1, ux = dx / dist, uz = dz / dist;
  const bearing = Math.atan2(dz, dx);
  const gunRange = Math.max(self.fixedRange, self.turretRange);
  out.engagement = engagementOf(t.size);

  // Preset: saturating salvo inbound -> defensive; knife range -> alpha; otherwise balanced.
  let soon = 0;
  for (const th of threats) if (th.tti < EVADE_TTI) soon++;
  out.preset = soon >= 2 ? 'defensive' : gunRange > 0 && dist < gunRange * KNIFE_FRACTION ? 'alpha' : 'balanced';

  // Range keeping: close to gun range (stand-off weapons fire on the way in); ships with only stand-off weapons hold off.
  // Inside the enemy's stand-off envelope the approach is deliberate, leaving thrust for dodging (A5 beats 2 and 4).
  // The fight is fought at the reach of the shortest weapon with rounds left (rocket pods, then cannon).
  const shortest = self.fixedRange > 0 && self.turretRange > 0 ? Math.min(self.fixedRange, self.turretRange) : gunRange;
  const want = shortest > 0 ? shortest * 0.5 : Math.max(self.standoffRange, self.launcherRange) * 0.7;
  const far = dist - want;
  let radial = far > want * 0.1 ? self.speed * Math.min(1, far / 400) : dist < want * 0.7 ? -self.speed * 0.4 : 0;
  if (far > 0 && dist < Math.max(self.standoffRange, self.launcherRange, gunRange)) radial = Math.min(radial, self.speed * APPROACH);
  const orbit = Math.sin(self.phase * 1.7) >= 0 ? 1 : -1;
  const lateral = self.speed * 0.35 * orbit;
  let vx = t.vx * 0.5 + ux * radial - uz * lateral, vz = t.vz * 0.5 + uz * radial + ux * lateral;

  // Evade the soonest threat: burn perpendicular to its line of approach, away from the side it is drifting to.
  out.evading = false;
  let first: IncomingThreat | null = null;
  for (const th of threats) if (th.tti < EVADE_TTI && (!first || th.tti < first.tti)) first = th;
  if (first) {
    const rx = self.x - first.x, rz = self.z - first.z, rl = Math.hypot(rx, rz) || 1;
    const px = -rz / rl, pz = rx / rl; // perpendicular to the threat's line of sight
    const side = (first.vx * px + first.vz * pz) > 0 ? -1 : 1;
    vx += px * side * self.speed; vz += pz * side * self.speed;
    out.evading = true;
  }
  if (self.mobilityKill) { vx = self.vx; vz = self.vz; out.evading = false; }
  out.vx = vx; out.vz = vz;

  // Facing: point fixed guns when they can reach, otherwise turn the best-armoured side toward the enemy.
  const lead = dist / 900;
  const aim = Math.atan2(dz + (t.vz - self.vz) * lead, dx + (t.vx - self.vx) * lead);
  out.presented = bestFacing(self.armour);
  // Railguns are fixed too (spinal mounts aim the whole ship), so they also point the nose.
  const point = Math.max(self.fixedRange, self.standoffRange);
  // Between shots the ship swings its best-armoured side back toward the enemy.
  out.face = self.fixedReady && point > 0 && dist < point * 1.1 ? aim : wrap(bearing - FACING_BEARING[out.presented]);

  out.fireGuns = !self.firepowerKill && dist < Math.max(gunRange, self.standoffRange) * 1.05;
  out.fireLaunchers = !self.firepowerKill && self.hasLaunchers && dist < self.launcherRange * 0.9 && out.preset !== 'defensive';
  return out;
}

/**
 * Ammo choice for a weapon against an engagement class: the highest content `suitability` among loadable rounds,
 * ties broken by penetration then id. The same rule serves the player's auto-load.
 */
export function chooseAmmo(w: WeaponRecord, candidates: readonly AmmoRecord[], cls: EngagementClass): AmmoRecord | null {
  let best: AmmoRecord | null = null, bs = -Infinity;
  for (const a of candidates) {
    if (!fits(w, a)) continue;
    const s = (a.suitability?.[cls] ?? 0.5) * 10 + a.penetration * 0.01;
    if (s > bs || (s === bs && best && a.id < best.id)) { bs = s; best = a; }
  }
  return best;
}

/** Whether ammo `a` loads into weapon `w` (family and calibre). */
export const fits = (w: WeaponRecord, a: AmmoRecord): boolean =>
  a.families.includes(w.family) && w.calibreMm >= a.calibreMm[0] && w.calibreMm <= a.calibreMm[1];
