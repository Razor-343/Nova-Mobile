// Player structures at any free coordinate (ISL-147, Addendum E3). A station, its warehouses and its gate are placed by picking a
// point on the 3D system map. The point becomes an orbit on rails: a circle around the body whose stable Hill zone holds it (the
// star in open space), at the radius and angle the point has now. The orbit must take a free slot (orbitSlots.ts: clear of every
// natural body's path, every ring and every other structure), and stay out of the NPC exclusion zones: npcExclusionKm around
// every NPC station and Antecedent gate, and settlementExclusionKm above a body with an NPC settlement on it.
//
// Pure rules over the real layout (Addendum D: game rules live in src/sim). No RNG; the answer is a function of the system, the
// point and the galaxy time.
import { ASTRO, PHYS } from '../../content/data/astro';
import { TAU } from '../../core/util';
import { periodS } from './astro';
import type { HoldingOrbit } from './baseTypes';
import type { RealDetail, RealGameBody } from './realDetail';
import { Band, SlotFrame, cometInWay, hillKm, slotFrame } from './orbitSlots';
import { auToGu, guToKm, kmToGu } from './scale';
import { primaryPosAU } from './systemGen';

/** Size (km, radius) a player station is built to: a Coriolis-class station, 2 km across. */
export const PLAYER_STATION_KM = 1;

/** Where a placed structure would go, or why it cannot. */
export type PlaceCheck = { ok: true; host: RealGameBody; at: HoldingOrbit; why: '' } | { ok: false; host: RealGameBody | null; at: null; why: string };

/** Mass (solar masses) a structure around `host` orbits: the planet or moon, or the star(s) for a station in open space. */
export function centreMass(det: RealDetail, host: RealGameBody): number {
  if (host.idx !== 0) return host.massE * PHYS.EARTH_MASS_SUN;
  return det.real.binary?.type === 'P' ? det.real.totalMass : det.real.stars[0].mass;
}
/** Angular rate (rad/s) of a circular orbit of radius rKm around `host`; 0 when the host has no mass to orbit. */
export function orbitRate(det: RealDetail, host: RealGameBody, rKm: number): number {
  const m = centreMass(det, host);
  return m > 0 ? TAU / periodS(rKm / PHYS.AU_KM, m) : 0;
}

/** Arena position (gu) of the point a structure around `host` circles: the body, or for the star the planets' host point. */
export function centreGu(det: RealDetail, host: RealGameBody, t: number): [number, number] {
  if (host.idx !== 0 || det.real.binary?.type !== 'P') return [host.x, host.z];
  // P-type pairs: the barycentre, which is where the primary would be without its own swing.
  const [px, pz] = primaryPosAU(det.real, t);
  return [host.x - auToGu(px), host.z - auToGu(pz)];
}

/** The natural body whose stable Hill zone holds the arena point (x, z): the innermost one, or the star when there is none. */
export function dominantBody(det: RealDetail, x: number, z: number): RealGameBody {
  let best = det.bodies[0], reach = Infinity;
  for (const b of det.bodies) {
    if (b.idx === 0 || (b.kind !== 'planet' && b.kind !== 'moon') || !b.orbit) continue;
    const hk = hillKm(det, b) * ASTRO.placeHillFrac;
    if (hk < reach && guToKm(Math.hypot(b.x - x, b.z - z)) < hk) { best = b; reach = hk; }
  }
  return best;
}

/** Arena position (gu) of a structure riding `at` around `host` at galaxy time t. */
export function orbitPointGu(det: RealDetail, host: RealGameBody, at: HoldingOrbit, t: number): [number, number] {
  const [cx, cz] = centreGu(det, host, t), a = at.phase + orbitRate(det, host, at.rKm) * t, r = kmToGu(at.rKm);
  return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
}

/** NPC exclusion bands around `host`'s centre (km): NPC stations, settlements below, and (around the star) the gates. */
function exclusionBands(det: RealDetail, f: SlotFrame, gatesKm: readonly number[]): { band: Band; who: string }[] {
  const out: { band: Band; who: string }[] = [], ex = ASTRO.npcExclusionKm;
  for (const s of f.structures) if (s.npc) out.push({ band: [s.rKm - s.sizeKm - ex, s.rKm + s.sizeKm + ex], who: `${s.name}'s exclusion zone` });
  const host = f.centre;
  if (host.sites.some(s => !s.holding && s.faction !== 'none' && s.kind !== 'station')) out.push({ band: [0, host.radiusKm + ASTRO.settlementExclusionKm], who: `the settlements on ${host.name}` });
  if (host.idx === 0) {
    // Gates stand fixed beside the primary; around a P-type barycentre the primary swings, so the zone widens by its swing.
    const bin = det.real.binary, swing = bin?.type === 'P' ? bin.mu * bin.aAU * (1 + bin.e) * PHYS.AU_KM : 0;
    for (const d of gatesKm) out.push({ band: [d - ex - swing, d + ex + swing], who: 'an Antecedent gate\'s exclusion zone' });
  }
  return out;
}

/**
 * Can a player station of radius sizeKm be placed at arena point (x, z) at galaxy time t? `gatesKm` are the distances (km) of
 * the system's Antecedent gates from the primary star; `except` leaves one structure out (a station being moved).
 */
export function checkPlacement(det: RealDetail, x: number, z: number, t: number, gatesKm: readonly number[] = [], sizeKm = PLAYER_STATION_KM, except?: string): PlaceCheck {
  const no = (why: string, host: RealGameBody | null = null): PlaceCheck => ({ ok: false, host, at: null, why });
  // Stars: a point within their heat margin is refused outright (a point inside a planet or moon is caught as inside its host below).
  for (const b of det.bodies) if (b.kind === 'star' && guToKm(Math.hypot(b.x - x, b.z - z)) < b.radiusKm * ASTRO.placeStarRadii) return no(`Too close to ${b.name}: keep ${ASTRO.placeStarRadii} stellar radii out.`, b);
  const host = dominantBody(det, x, z), [cx, cz] = centreGu(det, host, t);
  const rKm = guToKm(Math.hypot(x - cx, z - cz));
  if (host.idx !== 0 && rKm < host.radiusKm * ASTRO.bodyClearRadii) return no(`Inside ${host.name}.`, host);
  const f = slotFrame(det, host.idx, except);
  if (rKm - sizeKm < f.lo) return no(host.idx === 0 ? `Too close to ${host.name}.` : `Too low over ${host.name}: keep at least ${ASTRO.stationAltKm[0].toLocaleString()} km up.`, host);
  if (rKm + sizeKm > f.hi) return no(`Beyond the stable orbits of ${host.name}.`, host);
  const hit = (b: Band) => rKm + sizeKm > b[0] && rKm - sizeKm < b[1];
  for (let i = 0; i < f.natural.length; i++) if (hit(f.natural[i])) return no(`This orbit would cross the path of ${f.naturalWho[i]}.`, host);
  for (const e of exclusionBands(det, f, gatesKm)) if (hit(e.band)) return no(`Inside ${e.who} (${ASTRO.npcExclusionKm} km).`, host);
  for (const s of f.structures) if (!s.npc && s.layer === 0 && Math.abs(s.rKm - rKm) < s.sizeKm + sizeKm + ASTRO.slotClearKm) return no(`Too close to ${s.name}'s orbit.`, host);
  const comet = cometInWay(f, rKm, sizeKm);
  if (comet) return no(`This orbit would cross the path of ${comet.name}.`, host);
  const phase = Math.atan2(z - cz, x - cx) - orbitRate(det, host, rKm) * t;
  return { ok: true, host, at: { rKm, phase: ((phase % TAU) + TAU) % TAU, layer: 0 }, why: '' };
}
