// Orbital slots (ISL-147, Addendum E3). Every structure (NPC station, derelict, player station) rides a circular orbit in its
// host's equatorial plane, the flight plane. A circle of radius r stays at least |R - r| from any point at distance R from the
// centre, so if r keeps out of the band of distances a neighbour's path covers (plus both sizes and the clearance), the two can
// never touch, whatever their phases. That is the whole rule: slots are chosen from bands, never by simulating time.
//
//  - Natural neighbours (planets and dwarfs around a star, moons around a planet, sub-moons around a moon) close the band of
//    distances their ellipse covers, widened by their Hill sphere so the structure's orbit stays a clean circle.
//  - Rings close their span. Comets cross everything; a circle is clear of a comet when the comet passes its radius well above or
//    below the plane.
//  - Structures close the band around their own radius, but only for structures in the same layer: layers sit layerKm apart,
//    more than the largest station is across, so structures in different layers never touch.
//
// Units are km, centred on the host (the primary star, or the barycentre of a P-type pair, for star orbits). Pure; no RNG.
import { ASTRO, PHYS } from '../../content/data/astro';
import { hillRadius, sTypeLimit } from './astro';
import type { RealDetail, RealGameBody } from './realDetail';
import { guToKm } from './scale';
import { relPosAU } from './systemGen';

export type Band = readonly [number, number];
/** Slack (km) for comparing a slot with a band edge: a slot allocated right at an edge must read as clear despite rounding. */
const EDGE_KM = 1e-6;
/** A slot: orbit radius (km from the host centre) and layer (0 = the flight plane). */
export interface Slot { rKm: number; layer: number }

/** Nearest radius to `want` inside [lo, hi] whose span [r - size, r + size] misses every band; null when none is free. */
export function freeRadius(lo: number, hi: number, want: number, size: number, bands: readonly Band[]): number | null {
  const from = lo + size, to = hi - size;
  if (!(to >= from)) return null;
  const bs = bands.map(([a, b]) => [a - size, b + size] as const).filter(([a, b]) => b > from && a < to).sort((x, y) => x[0] - y[0]);
  let best: number | null = null, bd = Infinity, cur = from;
  const gap = (a: number, b: number) => {
    if (b < a) return;
    const r = Math.min(b, Math.max(a, want)), d = Math.abs(r - want);
    if (d < bd) { bd = d; best = r; }
  };
  for (const [a, b] of bs) { if (a > cur) gap(cur, a); cur = Math.max(cur, b); }
  gap(cur, to);
  return best;
}

const isStructure = (b: RealGameBody) => b.kind === 'station' || b.kind === 'derelict';
const isNatural = (b: RealGameBody) => !isStructure(b) && b.realKind !== 'patch';
const massSun = (b: RealGameBody) => b.massE * PHYS.EARTH_MASS_SUN;

/** Orbit radius of a structure around its host centre, km: the circle it rides (stations at L4 / L5 ride their planet's orbit). */
export function structureRadiusKm(b: RealGameBody): number {
  return b.orbit ? b.orbit.aAU * PHYS.AU_KM : guToKm(b.orbitR);
}

/** Mass (solar masses) structures and planets orbiting the star feel: the primary, or both stars for a P-type pair. */
function hostMass(det: RealDetail): number {
  return det.real.binary?.type === 'P' ? det.real.totalMass : det.real.stars[0].mass;
}

/** Hill radius (km) of a natural body around its parent: the space around it a passing structure's orbit keeps out of. */
export function hillKm(det: RealDetail, b: RealGameBody): number {
  if (!b.orbit || b.idx === 0) return Infinity;
  const pMass = b.parent === 0 ? hostMass(det) : massSun(det.bodies[b.parent]);
  if (!(pMass > 0) || !(b.massE > 0)) return b.radiusKm;
  return Math.max(b.radiusKm, hillRadius(b.orbit.aAU * PHYS.AU_KM, b.orbit.e, massSun(b), pMass));
}

/** What a centre's structures must keep out of, layer by layer. */
export interface SlotFrame {
  centre: RealGameBody;
  /** Innermost and outermost structure orbit radius (km). */
  lo: number; hi: number;
  /** Bands of natural neighbours and rings (every layer), and the name of what closes each. */
  natural: Band[]; naturalWho: string[];
  /** Comets crossing this centre's space: a circle must pass them clear of the plane. */
  crossers: RealGameBody[];
  /** Structures already there, by layer. */
  structures: { rKm: number; sizeKm: number; layer: number; id: string; name: string; npc: boolean }[];
}

/**
 * The slot frame of body `centreIdx` (0 = the star: structures there orbit the planets' host point). `except` leaves one
 * structure out (the one being re-placed).
 */
export function slotFrame(det: RealDetail, centreIdx: number, except?: string): SlotFrame {
  const centre = det.bodies[centreIdx], clear = ASTRO.slotClearKm, star = centreIdx === 0;
  const natural: Band[] = [], naturalWho: string[] = [], crossers: RealGameBody[] = [], structures: SlotFrame['structures'] = [];
  let lo: number, hi: number;
  if (star) {
    const bin = det.real.binary;
    lo = centre.radiusKm * ASTRO.placeStarRadii;
    hi = det.real.bounds.gravEdgeAU * PHYS.AU_KM;
    if (bin) {
      const apo = bin.aAU * (1 + bin.e) * PHYS.AU_KM, comp = det.bodies.find(b => b.realKind === 'companion');
      if (bin.type === 'P') {
        // Both stars circle the barycentre: stay out past the further one's widest swing, with its heat margin.
        const far = Math.max(bin.mu, 1 - bin.mu) * apo + Math.max(centre.radiusKm, comp?.radiusKm ?? 0) * ASTRO.placeStarRadii;
        lo = Math.max(lo, far);
      } else {
        // S-type: orbits of the primary are only stable inside the Holman-Wiegert limit; the companion's own swing is closed too.
        hi = Math.min(hi, sTypeLimit(bin.aAU, bin.e, bin.mu) * PHYS.AU_KM);
        if (comp) { natural.push([bin.aAU * (1 - bin.e) * PHYS.AU_KM - comp.radiusKm * ASTRO.placeStarRadii, apo + comp.radiusKm * ASTRO.placeStarRadii]); naturalWho.push(comp.name); }
      }
    }
  } else {
    lo = centre.radiusKm + ASTRO.stationAltKm[0];
    hi = hillKm(det, centre) * ASTRO.hillStableFrac;
  }
  for (const b of det.bodies) {
    if (b.idx === centreIdx || b.parent !== centreIdx || b.idx === 0) continue;
    if (isStructure(b)) {
      if (b.id === except) continue;
      structures.push({ rKm: structureRadiusKm(b), sizeKm: b.radiusKm, layer: b.layer ?? 0, id: b.id, name: b.name, npc: b.holding === undefined });
      continue;
    }
    if (!isNatural(b) || !b.orbit || b.realKind === 'companion') continue;
    if (b.realKind === 'comet') { crossers.push(b); continue; }
    const a = b.orbit.aAU * PHYS.AU_KM, e = b.orbit.e, reach = hillKm(det, b) * ASTRO.slotHillFactor + b.radiusKm + clear;
    natural.push([a * (1 - e) - reach, a * (1 + e) + reach]); naturalWho.push(b.name);
  }
  for (const gb of det.belts) if (gb.belt.kind === 'ring' && gb.parentIdx === centreIdx) { natural.push([gb.belt.inner - clear, gb.belt.outer + clear]); naturalWho.push(gb.belt.name); }
  return { centre, lo, hi, natural, naturalWho, crossers, structures };
}

/** True when a circle of radius r (km) passes every comet of the frame well clear of the plane where their paths cross it. */
function cometsClear(f: SlotFrame, r: number, sizeKm: number): boolean { return cometInWay(f, r, sizeKm) === null; }
/** The first comet whose path a circle of radius r (km) meets near the plane, or null. */
export function cometInWay(f: SlotFrame, r: number, sizeKm: number): RealGameBody | null {
  for (const c of f.crossers) {
    const o = c.orbit!, a = o.aAU * PHYS.AU_KM, need = 2 * (ASTRO.slotClearKm + sizeKm + c.radiusKm);
    if (r + need < a * (1 - o.e) || r - need > a * (1 + o.e)) continue;
    // Where the comet is at distance r from the centre: r = a (1 - e cos E). Near the ends of its swing, test the ends themselves.
    const cosE = Math.max(-1, Math.min(1, (1 - r / a) / o.e)), E = Math.acos(cosE);
    for (const sE of [E, -E]) {
      const M = sE - o.e * Math.sin(sE);
      // relPosAU takes time; place the comet at mean anomaly M by choosing t so that M0 + 2 pi t / P = M.
      const t = ((M - o.M0) / (2 * Math.PI)) * o.periodS;
      const [, , h] = relPosAU(o, t);
      if (Math.abs(h * PHYS.AU_KM) < need) return c;
    }
  }
  return null;
}

/** Bands closed to a structure of size `sizeKm` (km, radius) in `layer`. */
export function bandsFor(f: SlotFrame, layer: number): Band[] {
  const out: Band[] = f.natural.slice();
  for (const s of f.structures) if (s.layer === layer) out.push([s.rKm - s.sizeKm - ASTRO.slotClearKm, s.rKm + s.sizeKm + ASTRO.slotClearKm]);
  return out;
}

/** True when a circular orbit of radius rKm in `layer` is clear of everything in the frame. */
export function slotClear(f: SlotFrame, rKm: number, sizeKm: number, layer: number): boolean {
  if (rKm - sizeKm < f.lo - EDGE_KM || rKm + sizeKm > f.hi + EDGE_KM) return false;
  if (bandsFor(f, layer).some(([a, b]) => rKm + sizeKm > a + EDGE_KM && rKm - sizeKm < b - EDGE_KM)) return false;
  return cometsClear(f, rKm, sizeKm);
}

/**
 * The free slot nearest `wantKm` for a structure of radius `sizeKm`, trying `layers` in order. `hiKm` caps the radius (NPC
 * stations stay below geostationary-like altitudes). Returns null when nothing is free.
 */
export function allocSlot(f: SlotFrame, wantKm: number, sizeKm: number, layers: readonly number[] = [0], hiKm = Infinity): Slot | null {
  for (const layer of layers) {
    const bands = bandsFor(f, layer), hi = Math.min(f.hi, hiKm);
    // Comets close single points of the line, not bands: step past each refusal to the next free radius.
    let want = wantKm;
    for (let tries = 0; tries < f.crossers.length * 2 + 1; tries++) {
      const r = freeRadius(f.lo, hi, want, sizeKm, bands);
      if (r === null) break;
      if (cometsClear(f, r, sizeKm)) return { rKm: r, layer };
      bands.push([r - sizeKm - ASTRO.slotClearKm, r + sizeKm + ASTRO.slotClearKm]);
      want = r;
    }
  }
  return null;
}

/** Adds a structure to a frame (after allocating it), so the next allocation keeps clear of it. */
export function takeSlot(f: SlotFrame, id: string, s: Slot, sizeKm: number): void { f.structures.push({ rKm: s.rKm, sizeKm, layer: s.layer, id, name: id, npc: true }); }

/** True when no structure of the frame in `layer` comes within the clearance of a circle of radius rKm (natural bodies ignored). */
export function structuresClear(f: SlotFrame, rKm: number, sizeKm: number, layer: number): boolean {
  return f.structures.every(s => s.layer !== layer || Math.abs(s.rKm - rKm) >= s.sizeKm + sizeKm + ASTRO.slotClearKm - EDGE_KM);
}
