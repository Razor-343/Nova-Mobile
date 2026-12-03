// Navigation to coordinates and belt entry points (ISL-147, Addendum E3). On the 3D system map you can tap any coordinate and fly
// there. Nothing in a real system stands still, so a coordinate is kept on rails like everything else: a point on a circular
// orbit around the body whose stable zone holds it (the star in open space), moving at that orbit's rate. A point inside a belt
// or ring moves with the belt's own material, so it stays in the belt. Every belt and ring has one named entry point: a fixed
// spot on it (mid-belt, clear of resonance gaps; a Trojan swarm's centre), which the overview's belt rows fly to.
//
// Pure in the system and the galaxy time; no RNG (an entry's angle is a hash of the belt id).
import { PHYS } from '../../content/data/astro';
import { TAU, hashStr } from '../../core/util';
import type { GameBelt, RealDetail, RealGameBody } from './realDetail';
import { centreGu, dominantBody, orbitRate } from './placement';
import { guToAu, guToKm, kmToGu } from './scale';
import { inBelt } from './systemGen';

/** A point on rails: radius rKm around body `host`'s centre (the star: the planets' host point), at angle phase + rate * t. */
export interface NavPoint {
  id: string; name: string; host: number; rKm: number; phase: number; rate: number;
  /** The belt or ring the point lies in, if any. */
  belt?: string;
  /** A point in a Trojan swarm keeps its bearing from the giant it shares an orbit with: `angle` (radians) ahead of body `body`. */
  ride?: { body: number; angle: number };
}

/** Arena position (gu) of a nav point at galaxy time t. */
export function navPointGu(det: RealDetail, p: NavPoint, t: number): [number, number] {
  const [cx, cz] = centreGu(det, det.bodies[p.host], t), r = kmToGu(p.rKm);
  const g = p.ride ? det.bodies[p.ride.body] : null;
  const a = g && p.ride ? Math.atan2(g.z - cz, g.x - cx) + p.ride.angle : p.phase + p.rate * t;
  return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
}

/** Centre body index of a belt: the ringed planet, else the star (Trojan swarms circle the star with their giant). */
const beltCentre = (gb: GameBelt): number => (gb.belt.kind === 'ring' ? gb.parentIdx : 0);
/** Distance unit of a belt's radii in km: rings are in km, everything else in AU. */
const beltUnitKm = (gb: GameBelt): number => (gb.belt.kind === 'ring' ? 1 : PHYS.AU_KM);

/** Rate (rad/s) material at radius rKm in belt `gb` circles at: Kepler around its centre, or its giant's rate for a Trojan swarm. */
function beltRate(det: RealDetail, gb: GameBelt, rKm: number): number {
  if (gb.belt.kind === 'trojan') { const g = det.bodies[gb.parentIdx]; return g.orbit ? TAU / g.orbit.periodS : 0; }
  return orbitRate(det, det.bodies[beltCentre(gb)], rKm);
}

/** The belt or ring the arena point (x, z) lies in at time t, if any, and the point's radius (km) from its centre. */
export function beltAtPoint(det: RealDetail, x: number, z: number, t: number): { gb: GameBelt; rKm: number; angle: number } | null {
  for (const gb of det.belts) {
    const b = gb.belt, c = det.bodies[beltCentre(gb)], [cx, cz] = centreGu(det, c, t), dx = x - cx, dz = z - cz;
    const rKm = guToKm(Math.hypot(dx, dz)), r = rKm / beltUnitKm(gb), angle = Math.atan2(dz, dx);
    if (!inBelt(b, r)) continue;
    if (b.kind === 'trojan' && b.arc) {
      const g = det.bodies[gb.parentIdx], ga = Math.atan2(g.z - cz, g.x - cx);
      let off = angle - ga - b.arc.offset; off = Math.atan2(Math.sin(off), Math.cos(off));
      if (Math.abs(off) > b.arc.halfAngle) continue;
    }
    return { gb, rKm, angle };
  }
  return null;
}

/** A nav point for a tap on the map at arena point (x, z), time t: in a belt it rides the belt, else the body whose zone holds it. */
export function pointAt(det: RealDetail, x: number, z: number, t: number): NavPoint {
  const id = `map:${Math.round(x)}:${Math.round(z)}`;
  const inB = beltAtPoint(det, x, z, t);
  if (inB) {
    const rate = beltRate(det, inB.gb, inB.rKm), gb = inB.gb, out: NavPoint = { id, name: `Point in ${gb.belt.name}`, host: beltCentre(gb), rKm: inB.rKm, phase: inB.angle - rate * t, rate, belt: gb.belt.id };
    if (gb.belt.kind === 'trojan') {
      const g = det.bodies[gb.parentIdx], [cx, cz] = centreGu(det, det.bodies[out.host], t);
      out.ride = { body: g.idx, angle: inB.angle - Math.atan2(g.z - cz, g.x - cx) };
    }
    return out;
  }
  const host = dominantBody(det, x, z), [cx, cz] = centreGu(det, host, t), rKm = guToKm(Math.hypot(x - cx, z - cz));
  const rate = orbitRate(det, host, rKm), angle = Math.atan2(z - cz, x - cx);
  const near = host.idx === 0 ? `${guToAu(kmToGu(rKm)).toPrecision(3)} AU from ${host.name}` : `near ${host.name}`;
  return { id, name: `Coordinate ${near}`, host: host.idx, rKm, phase: angle - rate * t, rate };
}

/** Mid-belt radius (belt units) clear of the resonance gaps: the middle, or the edge of the gap it falls in. */
function clearMid(gb: GameBelt): number {
  const b = gb.belt;
  // The middle; else halfway between it and either edge; else just inside the inner edge.
  for (const f of [0.5, 0.25, 0.75, 0.05]) { const r = b.inner + (b.outer - b.inner) * f; if (inBelt(b, r)) return r; }
  return b.inner;
}

/**
 * The named entry point of every belt and ring: a fixed spot mid-belt, clear of gaps, at an angle hashed from the belt id (a
 * Trojan swarm's centre, 60 degrees ahead of or behind its giant). It rides the belt's material, so it is always in the belt.
 */
export function beltEntries(det: RealDetail): NavPoint[] {
  return det.belts.map(gb => {
    const b = gb.belt, rKm = clearMid(gb) * beltUnitKm(gb), rate = beltRate(det, gb, rKm);
    const phase = (hashStr(`isl147-entry:${b.id}`) / 0x100000000) * TAU;
    // A Trojan swarm's entry is its centre: its offset (60 degrees) ahead of or behind the giant, wherever the giant is.
    const ride = b.kind === 'trojan' && b.arc ? { body: gb.parentIdx, angle: b.arc.offset } : undefined;
    return { id: `entry:${b.id}`, name: `${b.name} entry`, host: beltCentre(gb), rKm, phase, rate, belt: b.id, ...(ride ? { ride } : {}) };
  });
}

/** True for a nav pseudo-body made from a nav point (arena.ts). */
export const isNavPointId = (id: string): boolean => id.startsWith('map:') || id.startsWith('entry:');
/** Pseudo-body fields shared by every nav point (the arena flies to it like a wreck: no well, arrive at the point). */
export type NavPointBody = Pick<RealGameBody, 'id' | 'name' | 'x' | 'z'>;
