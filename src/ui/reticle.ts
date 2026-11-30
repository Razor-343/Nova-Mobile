// Player-ship reticle, target bracket and lead pip geometry (ISL-71). Everything here is screen-space and zoom-independent:
// callers hand in projected points and get fixed-pixel shapes back, so the maths is unit tested without a DOM.

/** Ring radius around the player ship, in CSS px, at every zoom. */
export const RETICLE_R = 34;
/** Smallest target bracket edge in px. */
export const BRACKET_MIN = 34, BRACKET_MAX = 220;
/** Speed (u/s) below which the velocity markers are hidden: there is no meaningful direction. */
export const MIN_VEL = 4;

/** Angle difference wrapped to -PI..PI. */
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** True when the lead point lies within `gimbal` radians of the nose (world angles), so a shot would be steered onto it. */
export function inFiringArc(rot: number, from: { x: number; z: number }, point: { x: number; z: number }, gimbal: number): boolean {
  return Math.abs(wrapAngle(Math.atan2(point.z - from.z, point.x - from.x) - rot)) < gimbal;
}

/** Bracket edge in px for a target of world radius `r`: tracks the hull while it is large, never smaller than BRACKET_MIN. */
export function bracketSize(r: number, viewH: number, camH: number): number {
  return Math.min(BRACKET_MAX, Math.max(BRACKET_MIN, r * 2.6 * (viewH / camH) * 0.9));
}

export interface ReticleIn {
  /** Screen angles (rad, 0 = +x, y down) of the nose, the velocity vector and the two firing-cone edges (the nose -/+ the gimbal, projected). */
  nose: number; vel: number; speed: number; assist: boolean; coneLo: number; coneHi: number;
}
export interface ReticleShape {
  r: number;
  /** Chevron centre offset from the ship, in px, and its rotation (rad). */
  chevron: { x: number; y: number; rot: number };
  /** Prograde marker offset; null while the ship is nearly stationary. */
  prograde: { x: number; y: number } | null;
  /** Retrograde marker offset; only with flight assist off, where drift matters. */
  retro: { x: number; y: number } | null;
  /** Firing-cone wedge edges as screen angles. */
  wedge: { from: number; to: number };
}
const at = (a: number, r: number) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

export function reticleShape(i: ReticleIn): ReticleShape {
  const moving = i.speed >= MIN_VEL;
  return {
    r: RETICLE_R,
    chevron: { ...at(i.nose, RETICLE_R), rot: i.nose },
    prograde: moving ? at(i.vel, RETICLE_R) : null,
    retro: moving && !i.assist ? at(i.vel + Math.PI, RETICLE_R) : null,
    wedge: { from: i.coneLo, to: i.coneHi },
  };
}

/** SVG path for the firing wedge between two screen angles at radius r (ring-sized sector, centred on the ship). */
export function wedgePath(from: number, to: number, r: number): string {
  const a = at(from, r), b = at(to, r), large = Math.abs(wrapAngle(to - from)) > Math.PI ? 1 : 0;
  return `M0 0L${a.x.toFixed(1)} ${a.y.toFixed(1)}A${r} ${r} 0 ${large} 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}Z`;
}
