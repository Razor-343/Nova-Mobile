// Armour (addendum A2): thickness, material class and per-facing ablation state, plus the geometry that picks the
// facing and the impact obliquity from where and how a round strikes the hull.
// Thickness is millimetres of the plate itself; `resist*` factors convert it to rolled-steel equivalent per threat.

import type { ArmourMaterial } from '../../content/schema';
export type { ArmourMaterial } from '../../content/schema';
export { ARMOUR_MATERIALS } from '../../content/schema';

/** Facings, counter-clockwise from the bow (the sim's +angle is counter-clockwise, so port is +90 degrees). */
export const FORE = 0, PORT = 1, AFT = 2, STARBOARD = 3;
export type Facing = 0 | 1 | 2 | 3;
export const FACING_NAMES = ['fore', 'port', 'aft', 'starboard'] as const;

export interface MaterialProps {
  /** Steel-equivalent multiplier against kinetic penetrators. */
  kinetic: number;
  /** Multiplier against shaped-charge (HEAT) jets. */
  chemical: number;
  /** Multiplier against blast (HE surface damage). */
  blast: number;
  /** Multiplier against small, fast fragments: debris, flechettes, airburst pellets, hypervelocity grit. */
  fragment: number;
  /** Millimetres of plate lost per MJ the plate absorbs (before thickness scaling). */
  ablation: number;
  /** Obliquity (degrees from the normal) above which a non-overmatching round tends to ricochet. */
  ricochetDeg: number;
  /** Areal density relative to steel for the same thickness (mass accounting for integration). */
  density: number;
}

/** Material table. Provisional figures, to be fitted to docs/research once the armour notes exist (ISL-21b). */
export const MATERIALS: Readonly<Record<ArmourMaterial, MaterialProps>> = {
  steel:     { kinetic: 1.0, chemical: 1.0, blast: 1.0, fragment: 1.0, ablation: 1.0, ricochetDeg: 65, density: 1.0 },
  composite: { kinetic: 1.4, chemical: 1.8, blast: 1.1, fragment: 1.3, ablation: 1.3, ricochetDeg: 62, density: 0.6 },
  ceramic:   { kinetic: 2.0, chemical: 1.5, blast: 0.8, fragment: 1.5, ablation: 2.5, ricochetDeg: 60, density: 0.45 },
  whipple:   { kinetic: 0.6, chemical: 1.2, blast: 0.5, fragment: 4.0, ablation: 1.8, ricochetDeg: 75, density: 0.2 },
  reactive:  { kinetic: 1.0, chemical: 1.0, blast: 0.9, fragment: 0.8, ablation: 1.2, ricochetDeg: 65, density: 0.8 },
};

/** Reactive tiles strip this fraction of a shaped-charge jet's penetration... */
export const REACTIVE_VS_HEAT = 0.75;
/** ...and this fraction of a kinetic penetrator's. */
export const REACTIVE_VS_KINETIC = 0.25;

export interface ArmourSpec {
  material: ArmourMaterial;
  /** Plate thickness in mm: one value for all facings, or [fore, port, aft, starboard]. */
  thicknessMm: number | readonly [number, number, number, number];
  /** Sloping per facing in degrees, added to the impact obliquity (default 0). */
  slopeDeg?: number | readonly [number, number, number, number];
  /** Explosive-reactive tiles per facing (only meaningful for 'reactive'; default 4 per facing for it, 0 otherwise). */
  reactiveTiles?: number;
}

const four = (v: number | readonly number[] | undefined, d: number): number[] =>
  v === undefined ? [d, d, d, d] : typeof v === 'number' ? [v, v, v, v] : [v[0], v[1], v[2], v[3]];

/** Per-facing armour state. Mutated in place by impacts; never reallocates. */
export class Armour {
  readonly material: ArmourMaterial;
  readonly props: MaterialProps;
  /** Original thickness per facing (mm). */
  readonly maxMm: Float64Array;
  /** Current thickness per facing (mm), reduced by ablation. */
  readonly mm: Float64Array;
  /** Sloping per facing (radians). */
  readonly slope: Float64Array;
  /** Remaining reactive tiles per facing. */
  readonly tiles: Uint8Array;

  constructor(spec: ArmourSpec) {
    this.material = spec.material;
    this.props = MATERIALS[spec.material];
    this.maxMm = Float64Array.from(four(spec.thicknessMm, 0).map(v => Math.max(0, v)));
    this.mm = Float64Array.from(this.maxMm);
    this.slope = Float64Array.from(four(spec.slopeDeg, 0).map(d => Math.max(0, Math.min(80, d)) * Math.PI / 180));
    const t = spec.reactiveTiles ?? (spec.material === 'reactive' ? 4 : 0);
    this.tiles = Uint8Array.from([t, t, t, t]);
  }

  /** Remove up to `mm` of plate from a facing; returns the amount actually removed. */
  ablate(f: Facing, mm: number): number {
    const r = Math.min(this.mm[f], Math.max(0, mm));
    this.mm[f] -= r;
    return r;
  }

  /** Remaining fraction of the original plate on a facing (1 when the facing never had armour). */
  integrity(f: Facing): number { return this.maxMm[f] > 0 ? this.mm[f] / this.maxMm[f] : 1; }

  /** Consume one reactive tile on a facing; returns true if one was there. */
  useTile(f: Facing): boolean {
    if (this.tiles[f] === 0) return false;
    this.tiles[f]--;
    return true;
  }

  /** Restore plate (repair at a station or by damage control). */
  restore(f: Facing, mm: number): void { this.mm[f] = Math.min(this.maxMm[f], this.mm[f] + Math.max(0, mm)); }
}

/**
 * Facing struck by a hit at ship-local direction (lx forward, ly to port). Each facing covers a 90 degree arc.
 */
export function facingOfLocal(lx: number, ly: number): Facing {
  const a = Math.atan2(ly, lx); // (-pi, pi], 0 = bow
  const q = Math.PI / 4;
  if (a >= -q && a <= q) return FORE;
  if (a > q && a < 3 * q) return PORT;
  if (a < -q && a > -3 * q) return STARBOARD;
  return AFT;
}

/** Rotate a world-frame vector into the ship frame (x forward, y port) for a ship with heading `angle` (radians). */
export function toLocal(angle: number, wx: number, wy: number, out: Float64Array): Float64Array {
  const c = Math.cos(angle), s = Math.sin(angle);
  out[0] = wx * c + wy * s; out[1] = -wx * s + wy * c;
  return out;
}

const tmp = new Float64Array(2);

/** Facing hit by a round striking world point (hx, hy) on a ship at (sx, sy) with heading `angle`. */
export function facingOf(sx: number, sy: number, angle: number, hx: number, hy: number): Facing {
  toLocal(angle, hx - sx, hy - sy, tmp);
  return facingOfLocal(tmp[0], tmp[1]);
}

/**
 * Impact obliquity in radians, [0, pi/2]: the angle between the incoming relative velocity (rvx, rvy) and the inward
 * hull normal at offset (ox, oy) from the ship centre (the hull is a circle in the sim). 0 = square-on.
 * A round with zero relative velocity, or exactly at the centre, counts as square-on.
 */
export function obliquity(ox: number, oy: number, rvx: number, rvy: number): number {
  const ol = Math.hypot(ox, oy), vl = Math.hypot(rvx, rvy);
  if (ol === 0 || vl === 0) return 0;
  const c = -(ox * rvx + oy * rvy) / (ol * vl); // cos between velocity and inward normal
  return Math.acos(c <= 0 ? 0 : c >= 1 ? 1 : c);
}
