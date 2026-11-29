// Newtonian flight with optional flight assist. Thrust is force / mass; momentum is conserved
// (the exhaust carries away the balance, via the rocket equation).
import { Body, FlightInput } from './body';
import { clamp, len } from './vec';

/** Tsiolkovsky delta-v: ve * ln((dry + reaction) / dry). */
export function deltaV(dryMass: number, reactionMass: number, exhaustVelocity: number): number {
  if (dryMass <= 0) return Infinity;
  return exhaustVelocity * Math.log((dryMass + Math.max(0, reactionMass)) / dryMass);
}

/** Delta-v remaining for a body (HUD readout). */
export function bodyDeltaV(b: Body): number {
  return b.thrusters ? deltaV(b.dryMass, b.reactionMass, b.thrusters.exhaustVelocity) : 0;
}

/** Momentum of a body (mass * velocity). */
export function momentumX(b: Body): number { return b.mass * b.vx; }
export function momentumY(b: Body): number { return b.mass * b.vy; }

/**
 * Recoil: firing a projectile of mass m with muzzle velocity (ux, uy) relative to the ship pushes the ship back by p = m*u.
 * The projectile mass leaves the ammo store. Writes the projectile's WORLD velocity into out[0..1].
 * Conserves momentum: M*v = (M-m)*v' + m*(v' + u)  =>  v' = v - m*u/M.
 * Returns false (and does nothing) if there is not enough ammo mass.
 */
export function applyRecoil(b: Body, m: number, ux: number, uy: number, out: Float64Array): boolean {
  if (m > b.ammoMass) return false;
  const M = b.mass;
  b.vx -= m * ux / M; b.vy -= m * uy / M;
  b.ammoMass -= m;
  out[0] = b.vx + ux; out[1] = b.vy + uy;
  return true;
}

/** Advance one body's velocity, spin and reaction mass by dt from its thrust input. Position integration is separate. */
export function stepFlight(b: Body, dt: number): void {
  const t = b.thrusters, inp: FlightInput = b.input;
  if (!t) return;
  const m0 = b.mass;
  const fx = Math.cos(b.angle), fy = Math.sin(b.angle); // forward
  const lx = -fy, ly = fx; // left
  const thr = clamp(inp.throttle, -1, 1), str = clamp(inp.strafe, -1, 1), trn = clamp(inp.turn, -1, 1);

  // Commanded forces in the ship frame.
  let ff = thr > 0 ? t.main * thr : t.maneuver * thr;
  let fl = t.maneuver * str;
  let torque = t.rcs * b.radius * trn;
  let rotForce = Math.abs(t.rcs * trn); // RCS force magnitude for fuel accounting

  if (inp.assist) {
    const fwdSpeed = b.vx * fx + b.vy * fy;
    if (thr > 0 && fwdSpeed >= (t.assistSpeedLimit ?? Infinity)) ff = 0;
    // Damp uncommanded axes toward the target velocity, within the RCS budget.
    const ex = inp.targetVx - b.vx, ey = inp.targetVy - b.vy;
    let af = thr === 0 ? (ex * fx + ey * fy) * m0 / dt : 0;
    let al = str === 0 ? (ex * lx + ey * ly) * m0 / dt : 0;
    const mag = len(af, al);
    if (mag > t.rcs) { const k = t.rcs / mag; af *= k; al *= k; }
    ff += af; fl += al;
    if (trn === 0 && b.angVel !== 0) {
      const need = -b.angVel * b.inertia / dt;
      const maxT = t.rcs * b.radius;
      torque = clamp(need, -maxT, maxT);
      rotForce = Math.abs(torque) / Math.max(b.radius, 1e-9);
    }
  }

  const jx = (fx * ff + lx * fl) * dt, jy = (fy * ff + ly * fl) * dt; // translational impulse
  const sumAbs = (Math.abs(ff) + Math.abs(fl) + rotForce) * dt;
  if (sumAbs <= 0 || t.exhaustVelocity <= 0) return;

  // Reaction mass: dm = sum|F| dt / ve. Starved engines scale their output down.
  let scale = 1;
  let dm = sumAbs / t.exhaustVelocity;
  if (dm > b.reactionMass) { scale = b.reactionMass / dm; dm = b.reactionMass; }
  if (dm <= 0) return;
  const m1 = m0 - dm;
  // Exact rocket-equation velocity change for this step: impulse direction, magnitude ve*ln(m0/m1).
  const k = t.exhaustVelocity * Math.log(m0 / m1) / sumAbs;
  b.vx += jx * k; b.vy += jy * k;
  b.angVel += torque * scale * dt / b.inertia; // inertia at pre-burn mass
  b.reactionMass -= dm;
}

/** Semi-implicit Euler position/angle integration; records previous pose for sweeps and interpolation. */
export function integrate(b: Body, dt: number): void {
  b.px = b.x; b.py = b.y; b.pAngle = b.angle;
  b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.angVel * dt;
}
