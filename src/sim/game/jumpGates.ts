// Gates in a system (Addendum E2, ISL-145): every link of the gate network (gateNet.ts) is a pair of Antecedent gates, one at each
// star. A gate stands at the system's edge, beyond the habitable zone and outside the outermost major planet, on the bearing toward
// the star it links to, so its direction on the system map is the destination's direction on the galaxy map. Jumps to other
// systems only happen by flying into a gate. The interstellar drive is the other way out: it can only engage beyond the habitable
// zone and outside every world's mass lock (`driveBlock`).
//
// World data (Addendum D5): gates are a pure function of the system and its links; nothing here is saved. Arena coordinates map
// galaxy x to arena x and galaxy y to arena z (the jump code has always faced the next system that way), with the star at the origin.
import { JUMPGATE as J } from '../../content/data/jumpgates';
import { ASTRO, PHYS } from '../../content/data/astro';
import { SUPERCRUISE } from '../../content/data/interstellar';
import { galaxy, isTrunkLink, type Body, type SysDetail } from './galaxy';
import type { RealDetail } from './realDetail';
import { hillRadius } from './astro';
import { auToGu, kmToGu } from './scale';

export interface SysGate {
  /** `gate:<sys>><to>`: stable and structural. */
  id: string; sys: number; to: number; name: string;
  /** Bearing toward the linked star (radians, galaxy map frame = arena x/z) and distance from the star (game units). */
  bearing: number; r: number;
  /** Position relative to the star, game units. */
  ox: number; oz: number;
  /** A trunk between two sector hubs (a long Antecedent lane). */
  trunk: boolean;
}

const isRealDetail = (det: SysDetail): det is RealDetail => 'real' in det && !!(det as RealDetail).real;

/** The outer edge of the habitable zone, game units from the star (legacy layout: a share of the system's extent). */
export function hzOuterGu(det: SysDetail): number {
  return isRealDetail(det) ? auToGu(det.real.hzAU[1]) : det.extent * SUPERCRUISE.legacyHzFrac;
}

/** Where a system's gates stand (game units from the star): beyond the habitable zone and the outermost major planet, by the JUMPGATE margins. */
export function gateRadius(det: SysDetail): number {
  if (!isRealDetail(det)) return det.extent * J.legacyEdge;
  const rs = det.real, planets = rs.bodies.filter(b => b.kind === 'planet');
  const outer = planets.reduce((m, b) => Math.max(m, b.orbit.aAU * (1 + b.orbit.e)), 0);
  return auToGu(Math.max(rs.hzAU[1] * J.hzMargin, outer * J.beyondPlanets));
}

const cache = new WeakMap<SysDetail, SysGate[]>();
/** The gates of a system, one per gate link, by bearing. Gates whose bearings crowd each other step out so no two share a place. */
export function gatesOf(det: SysDetail): SysGate[] {
  const hit = cache.get(det); if (hit && hit.length === det.sys.links.length) return hit;
  const sys = det.sys, g = galaxy(), R = gateRadius(det);
  const out: SysGate[] = det.sys.links.map(to => {
    const t = g[to], bearing = Math.atan2(t.y - sys.y, t.x - sys.x);
    return { id: `gate:${sys.id}>${to}`, sys: sys.id, to, name: `${t.name} Gate`, bearing, r: R, ox: 0, oz: 0, trunk: isTrunkLink(sys.id, to) };
  }).sort((a, b) => a.bearing - b.bearing || a.to - b.to);
  const crowd = J.crowdDeg * Math.PI / 180;
  for (let i = 1; i < out.length; i++) {
    const d = out[i].bearing - out[i - 1].bearing;
    if (d < crowd && out[i - 1].r >= out[i].r) out[i].r = out[i - 1].r + R * J.stepOut;
  }
  if (out.length > 1 && 2 * Math.PI - (out[out.length - 1].bearing - out[0].bearing) < crowd && out[0].r <= out[out.length - 1].r) out[0].r = out[out.length - 1].r + R * J.stepOut;
  for (const q of out) { q.ox = Math.cos(q.bearing) * q.r; q.oz = Math.sin(q.bearing) * q.r; }
  cache.set(det, out); return out;
}
/** The gate of `det` that leads to `to`, if the two are linked. */
export const gateTo = (det: SysDetail, to: number): SysGate | null => gatesOf(det).find(q => q.to === to) ?? null;

/** Ring radius and capture range of a gate, game units. */
export const GATE_RING_GU = kmToGu(J.ringKm);
export const GATE_CAPTURE_GU = kmToGu(J.captureKm);
/** Within this range of a gate (game units) a ship rides in the star's frame, the frame the gates stand in. */
export const GATE_FRAME_GU = kmToGu(J.frameKm);

/**
 * Where a ship arriving from `from` appears (relative to the star) and the way it faces. At the gate that links back to `from`, just inside
 * its ring and facing in; arriving by the interstellar drive (no gate back), at the system's edge on the side facing where it came from.
 */
export function arrivalPoint(det: SysDetail, from: { x: number; y: number }, viaGate: boolean): { x: number; z: number; rot: number } {
  const sys = det.sys, a = Math.atan2(from.y - sys.y, from.x - sys.x), R = gateRadius(det);
  const back = viaGate ? gatesOf(det).find(q => q.bearing === a) ?? null : null;
  const d = back ? back.r - GATE_CAPTURE_GU * 3 : R * (1 + J.stepOut);
  return { x: Math.cos(a) * d, z: Math.sin(a) * d, rot: a + Math.PI };
}

/**
 * The radius (game units) inside which a body holds the interstellar drive: a planet or moon's Hill sphere times SUPERCRUISE.lockHill
 * (real layout), a station's cruise mass lock, or a legacy world's radius times legacyLockRadii.
 */
export function lockRadius(det: SysDetail, b: Body): number {
  if (b.kind === 'station') return b.radius + kmToGu(ASTRO.cruiseMassLockKm);
  if (b.kind !== 'planet' && b.kind !== 'moon') return 0;
  if (!isRealDetail(det)) return b.radius * SUPERCRUISE.legacyLockRadii;
  const rb = det.real.bodies.find(x => x.id === b.id); if (!rb) return b.radius;
  const host = rb.parent ? det.real.bodies.find(x => x.id === rb.parent) : null;
  const hostMassSun = host ? host.massE * PHYS.EARTH_MASS_SUN : det.real.binary?.type === 'P' ? det.real.totalMass : det.real.stars[0].mass;
  return Math.max(b.radius, kmToGu(hillRadius(rb.orbit.aAU * PHYS.AU_KM, rb.orbit.e, rb.massE * PHYS.EARTH_MASS_SUN, hostMassSun) * SUPERCRUISE.lockHill));
}

/**
 * Why the interstellar drive cannot engage at (x, z) (arena coordinates; the star at `star`), or '' when it can: it needs open space past
 * the habitable zone's outer edge, outside every world's mass lock. The reason names what to do.
 */
export function driveBlock(det: SysDetail, bodies: readonly Body[], x: number, z: number, star: { x: number; z: number }): string {
  const hz = hzOuterGu(det), r = Math.hypot(x - star.x, z - star.z);
  if (r <= hz) return `Inside the habitable zone: fly out past ${fmtEdge(det)} from the star before engaging the interstellar drive`;
  for (const b of bodies) {
    const lr = lockRadius(det, b); if (lr <= 0) continue;
    if (Math.hypot(b.x - x, b.z - z) < lr) return `Mass locked by ${b.name}: fly clear of its gravity before engaging the interstellar drive`;
  }
  return '';
}
/** The habitable zone's outer edge as a readout ("1.7 AU"). */
function fmtEdge(det: SysDetail): string {
  if (!isRealDetail(det)) return 'the middle worlds';
  const au = det.real.hzAU[1]; return `${au < 10 ? au.toFixed(2) : Math.round(au)} AU`;
}
