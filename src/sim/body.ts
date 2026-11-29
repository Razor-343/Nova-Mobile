// A simulated rigid body on the 2D plane of play.
export interface ThrusterSpec {
  /** Main drive force (forward). mu*gu/s^2 */
  main: number;
  /** Manoeuvring thruster force (reverse and sideways). */
  maneuver: number;
  /** Reaction-control force: rotation torque (at the hull radius) and flight-assist damping. */
  rcs: number;
  /** Effective exhaust velocity (gu/s); sets reaction-mass use and delta-v. */
  exhaustVelocity: number;
  /** Assist soft speed cap along the heading while throttling (gu/s). Default unlimited. */
  assistSpeedLimit?: number;
}

export interface FlightInput {
  /** -1..1: >0 main drive, <0 manoeuvring thrusters (retro). */
  throttle: number;
  /** -1..1 sideways manoeuvring thrust (+ = left of heading). */
  strafe: number;
  /** -1..1 RCS turn command (+ = counter-clockwise). */
  turn: number;
  /** Flight assist: damps drift toward the commanded velocity. Off = pure Newtonian. */
  assist: boolean;
  /** Velocity the assist steers toward on uncommanded axes (world frame). Default zero. */
  targetVx: number;
  targetVy: number;
}

export const newInput = (): FlightInput => ({ throttle: 0, strafe: 0, turn: 0, assist: true, targetVx: 0, targetVy: 0 });

export interface BodyInit {
  id?: number; x?: number; y?: number; vx?: number; vy?: number; angle?: number; angVel?: number; radius?: number;
  hullMass?: number; moduleMass?: number; cargoMass?: number; ammoMass?: number; reactionMass?: number;
  thrusters?: ThrusterSpec | null;
}

export class Body {
  id: number;
  x: number; y: number; vx: number; vy: number;
  /** Position at the start of the last step (for relative-motion sweeps and render interpolation). */
  px: number; py: number; pAngle: number;
  angle: number; angVel: number; radius: number;
  hullMass: number; moduleMass: number; cargoMass: number; ammoMass: number; reactionMass: number;
  thrusters: ThrusterSpec | null;
  input: FlightInput = newInput();
  alive = true;
  /** Accumulated impact energy; consumers map this to hull damage. */
  damage = 0;

  constructor(o: BodyInit = {}) {
    this.id = o.id ?? 0;
    this.x = this.px = o.x ?? 0; this.y = this.py = o.y ?? 0;
    this.vx = o.vx ?? 0; this.vy = o.vy ?? 0;
    this.angle = this.pAngle = o.angle ?? 0; this.angVel = o.angVel ?? 0;
    this.radius = o.radius ?? 1;
    this.hullMass = o.hullMass ?? 1; this.moduleMass = o.moduleMass ?? 0; this.cargoMass = o.cargoMass ?? 0;
    this.ammoMass = o.ammoMass ?? 0; this.reactionMass = o.reactionMass ?? 0;
    this.thrusters = o.thrusters ?? null;
  }

  /** Total mass = hull + modules + cargo + ammo + reaction mass. */
  get mass(): number { return this.hullMass + this.moduleMass + this.cargoMass + this.ammoMass + this.reactionMass; }
  /** Mass with no reaction mass (the "dry" mass in the rocket equation). */
  get dryMass(): number { return this.mass - this.reactionMass; }
  /** Moment of inertia of a uniform disc of the hull radius. */
  get inertia(): number { return 0.5 * this.mass * this.radius * this.radius; }
}
