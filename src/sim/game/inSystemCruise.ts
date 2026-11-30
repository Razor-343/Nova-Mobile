// In-system cruise drive (Addendum D2, replacing C2's compressed torch cruise). Time always runs at 1x (one galaxy clock,
// D1): what changes is speed. The drive's speed is proportional to the distance from the nearest gravity well, weighted by
// the well's mass, so it climbs fast in open space and bleeds off near planets and stars. Because speed grows with distance,
// trip time grows only with the logarithm of the distance, so planet-to-planet hops take about 1-5 real minutes whether
// they span 0.05 AU around a red dwarf or 20 AU around a yellow star. It drops out at the destination, on approach to any
// other body (mass lock), and when a hostile contact is close (interdiction). Real torch and Newtonian flight stay for
// combat, approach and docking (arena.ts). Pure functions in km and seconds (D5.3). Notes: docs/research/astro-cruise.md.
import { ASTRO, PHYS } from '../../content/data/astro';

export type Vec2 = [number, number];
/** A gravity well: a star, planet, moon or station position (km), its radius (km) and mass (Earth masses). `lock` marks
 *  artificial masses (stations, ships) whose mass lock stops the drive charging nearby. */
export interface Well { id: string; pos: Vec2; radiusKm: number; massE: number; lock?: boolean }
export interface CruiseEnv {
  wells: Well[];
  /** Destination well id (autopilot) or null to fly along `heading`. */
  dest: string | null;
  /** Unit heading used without a destination. */
  heading: Vec2;
  /** Distance to the nearest hostile contact, km (Infinity if none). */
  hostileKm: number;
}
export type CruiseMode = 'off' | 'charging' | 'cruise';
export interface CruiseState { mode: CruiseMode; charge: number; speedKms: number; pos: Vec2 }
export type CruiseEvent = 'engaged' | 'arrived' | 'massLock' | 'interdicted' | 'nearBody' | null;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lockKm = (w: Well) => ASTRO.cruiseMassLockKm + w.radiusKm;

/** The drop-out zone of a body that is not the destination: a few radii, or a fixed floor for small ones. */
const dropKm = (w: Well) => Math.max(ASTRO.cruiseArriveKm, w.radiusKm * ASTRO.cruiseArriveRadii);
/** Arrival at the destination: just above its surface, inside docking and orbit range, so the drive hands over to the
 *  thrusters for the last few kilometres. Speed falls with the distance, so the last stretch takes seconds. */
const arriveKm = (w: Well) => w.radiusKm + ASTRO.cruiseDockKm;
/** A well whose drop-out zone holds the destination (the planet a station orbits) neither drops the ship out nor is
 *  steered around: the ship is meant to go in. */
const holds = (w: Well, dest: Well | null) => !!dest && w !== dest && dist(w.pos, dest.pos) < dropKm(w);
/** Mass weighting: a well of mass M slows you as if it were (M / M_earth)^exp times nearer than an Earth-mass one. */
const weight = (w: Well) => Math.pow(Math.max(w.massE, 1e-6), ASTRO.cruiseWellExp);

/** Distance to the nearest well, measured from its surface and divided by its mass weight (km). */
export function wellDistance(pos: Vec2, wells: Well[], skip?: string): number {
  let best = Infinity;
  for (const w of wells) if (w.id !== skip) best = Math.min(best, Math.max(0, dist(pos, w.pos) - w.radiusKm) / weight(w));
  return best;
}

/** The station or ship whose mass lock stops the drive charging at pos, if any. Planets and stars never lock: they slow you. */
export function massLock(pos: Vec2, wells: Well[]): Well | null {
  for (const w of wells) if (w.lock && dist(pos, w.pos) < lockKm(w)) return w;
  return null;
}

/** Speed the drive settles at here (km/s): proportional to the mass-weighted distance to the nearest well. The destination
 *  is a well too, so the ship slows on the way in and arrives at a few hundred km/s. */
export function cruiseSpeed(pos: Vec2, env: CruiseEnv): number {
  return Math.min(ASTRO.cruiseMaxC * PHYS.C_KMS, Math.max(ASTRO.cruiseMinKms, ASTRO.cruiseRate * wellDistance(pos, env.wells)));
}

export function newCruise(pos: Vec2): CruiseState { return { mode: 'off', charge: 0, speedKms: 0, pos: [pos[0], pos[1]] }; }

/** Starts charging, unless a well's mass lock holds the ship. */
export function engage(s: CruiseState, env: CruiseEnv): { state: CruiseState; event: CruiseEvent } {
  if (s.mode !== 'off') return { state: s, event: null };
  if (massLock(s.pos, env.wells)) return { state: s, event: 'massLock' };
  if (env.hostileKm < ASTRO.cruiseInterdictKm) return { state: s, event: 'interdicted' };
  return { state: { ...s, mode: 'charging', charge: 0 }, event: null };
}
export function disengage(s: CruiseState): CruiseState { return { ...s, mode: 'off', charge: 0, speedKms: Math.min(s.speedKms, ASTRO.cruiseMinKms) }; }

/** Autopilot heading: straight at the target, or along the tangent of the nearest body whose clearance circle blocks the line.
 *  A body counts as blocking only inside a smaller circle than the one steered around, so the ship leaves the curve. */
function steer(dir: Vec2, pos: Vec2, wells: Well[], dest: Well): Vec2 {
  const toDest = dist(pos, dest.pos);
  let block: { d: number; rx: number; ry: number; c: number } | null = null;
  for (const w of wells) {
    if (w === dest || holds(w, dest)) continue;
    const rx = w.pos[0] - pos[0], ry = w.pos[1] - pos[1], d = Math.hypot(rx, ry), c = dropKm(w) * ASTRO.cruiseAvoidFactor;
    const ahead = rx * dir[0] + ry * dir[1];
    if (ahead <= 0 || d - c > toDest) continue;                              // behind us, or beyond the target
    if (Math.abs(rx * dir[1] - ry * dir[0]) >= c * ASTRO.cruiseAvoidHysteresis) continue;   // the line already clears it
    if (!block || d < block.d) block = { d, rx, ry, c };
  }
  if (!block) return dir;
  const { d, rx, ry, c } = block;
  // Inside the clearance circle fly slightly outward of the tangent; outside it aim at the tangent point.
  const ang = d > c ? Math.asin(c / d) : Math.PI / 2 + ASTRO.cruiseAvoidOutward;
  const side = rx * dir[1] - ry * dir[0] > 0 ? 1 : -1;                       // turn towards the side the target is on
  const base = Math.atan2(ry, rx) + side * ang;
  return [Math.cos(base), Math.sin(base)];
}

/** One step of dt seconds. Returns the new state and any drop-out or arrival event. */
export function cruiseStep(s: CruiseState, env: CruiseEnv, dt: number): { state: CruiseState; event: CruiseEvent } {
  if (s.mode === 'off') return { state: s, event: null };
  if (env.hostileKm < ASTRO.cruiseInterdictKm) return { state: disengage(s), event: 'interdicted' };
  if (s.mode === 'charging') {
    if (massLock(s.pos, env.wells)) return { state: disengage(s), event: 'massLock' };
    const charge = s.charge + dt;
    if (charge < ASTRO.cruiseChargeS) return { state: { ...s, charge }, event: null };
    return { state: { ...s, mode: 'cruise', charge: 0, speedKms: Math.max(s.speedKms, ASTRO.cruiseMinKms) }, event: 'engaged' };
  }
  const dw = env.dest ? env.wells.find(w => w.id === env.dest) ?? null : null;
  let dir = env.heading;
  let left = Infinity;
  if (dw) {
    const dx = dw.pos[0] - s.pos[0], dy = dw.pos[1] - s.pos[1], d = Math.hypot(dx, dy);
    left = d - arriveKm(dw);
    if (left <= 0) return { state: disengage(s), event: 'arrived' };
    dir = steer([dx / d, dy / d], s.pos, env.wells, dw);
  }
  // Spool-up is limited; slowing down for a well is immediate (the drive field collapses rather than brakes).
  const target = cruiseSpeed(s.pos, env);
  const speed = Math.min(target, s.speedKms * Math.pow(ASTRO.cruiseSpool, dt));
  const stepKm = Math.min(speed * dt, left);
  const pos: Vec2 = [s.pos[0] + dir[0] * stepKm, s.pos[1] + dir[1] * stepKm];
  const next: CruiseState = { ...s, speedKms: speed, pos };
  if (dw && stepKm >= left) return { state: disengage(next), event: 'arrived' };
  // Entering any other body's drop-out zone drops the ship out at its edge; leaving the one you started at does not.
  for (const w of env.wells) if (w !== dw && !holds(w, dw) && dist(pos, w.pos) < dropKm(w) && dist(s.pos, w.pos) >= dropKm(w)) return { state: disengage(next), event: 'nearBody' };
  return { state: next, event: null };
}

/**
 * Real seconds a cruise from `from` to well `dest` takes with the wells held still (they barely move in a few minutes).
 * Includes the charge-up. Used for trip estimates on the map and by the tests.
 */
export function estimateTrip(from: Vec2, dest: string, wells: Well[], maxS = 3600): { seconds: number; event: CruiseEvent } {
  const env: CruiseEnv = { wells, dest, heading: [1, 0], hostileKm: Infinity };
  let s: CruiseState = { ...newCruise(from), mode: 'charging' }, t = 0, event: CruiseEvent = null;
  while (t < maxS) {
    const dt = 0.1;   // numerics: integration step, s
    const r = cruiseStep(s, env, dt); s = r.state; t += dt;
    if (r.event && r.event !== 'engaged') { event = r.event; break; }
  }
  return { seconds: t, event };
}
