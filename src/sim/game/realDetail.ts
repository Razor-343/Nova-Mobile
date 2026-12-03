// Adapter from a RealSystem (real units, systemGen.ts) to the in-system shapes the game runs on (galaxy.ts Body /
// SysDetail, game units). Natural bodies only: stars, planets, moons, dwarf planets, comets and the dense mining patches
// inside belts. Settlements, stations and derelicts are laid on top at the switch-over, after ISL-61's mission-site rules
// land (AC8). Belts, Lagrange points and the three boundaries come along in game units for the renderer, the HUD and ISL-64.
// Orbits are Keplerian ellipses read at galaxy time t (clock.ts), not the legacy circles.
import { RNG, hashStr } from '../../core/util';
import { PHYS } from '../../content/data/astro';
import { Body, Sys, SysDetail, PLANET_TYPES, fieldMix, oreMix } from './galaxy';
import { periodS } from './astro';
import { Belt, Boundaries, LPoint, Orbit, RBody, RealSystem, Zone, hostPosAU, isGiant, lagrangePosAU, primaryPosAU, realSystem, relPosAU, zoneAt } from './systemGen';
import { auToGu, guToAu, kmToGu } from './scale';
import { populationOf } from './galaxyScale';

/** A game body backed by a real one. `orbit` is in AU around `parent` (moons: around their planet). */
export interface RealGameBody extends Body {
  realId: string; realKind: RBody['kind'] | 'star' | 'patch' | 'station' | 'derelict'; orbit: Orbit | null; radiusKm: number;
  /** Mass in Earth masses (the cruise drive's gravity wells); 0 for patches, comets, stations and wrecks. */
  massE: number;
  /** ISL-147: true height above the system's reference plane (gu, barycentre at 0), from the tilted orbits. Structures carry their host's. */
  h?: number;
  /** ISL-147: true for a moon of a moon. */
  subMoon?: boolean;
}
export interface GameBelt { belt: Belt; parentIdx: number; inner: number; outer: number; gaps: [number, number][] }
export interface RealDetail extends SysDetail {
  real: RealSystem; bodies: RealGameBody[]; belts: GameBelt[];
  /** Boundaries in game units. */
  bounds: { planetary: number; heliopause: number; gravEdge: number };
}

const FIELD_COLOR = 0x8a8378, COMET_COLOR = 0xcfe6f2;

/** The real system of a galaxy system, with the stellar population of its place in a formed galaxy (ISL-145): use this, not realSystem, for a Sys. */
export const realSystemOf = (sys: Sys): RealSystem => realSystem({ id: sys.id, seed: sys.seed, name: sys.name, pop: populationOf(sys.x, sys.y, sys.seed, !sys.dark) });

/** Builds the game-unit detail of a galaxy system from its real layout. Pure in the system's seed. */
export function realDetail(sys: Sys): RealDetail {
  const rs = realSystemOf(sys);
  const r = new RNG(hashStr(`isl63-res:${sys.seed}`));
  const bodies: RealGameBody[] = [];
  const idxOf = new Map<string, number>();
  const add = (b: Omit<RealGameBody, 'idx' | 'sysId' | 'x' | 'z' | 'sites' | 'seed'>): RealGameBody => {
    const body: RealGameBody = { ...b, idx: bodies.length, sysId: sys.id, x: 0, z: 0, sites: [], seed: hashStr(b.realId) };
    idxOf.set(b.realId, body.idx); bodies.push(body); return body;
  };
  const base = { faction: sys.faction, res: {}, grav: 1, hot: false, ring: false, desc: '', a0: 0, w: 0, orbitR: 0, parent: -1 };

  const primary = rs.stars[0];
  add({ ...base, id: primary.id, realId: primary.id, realKind: 'star', kind: 'star', sub: primary.label, name: sys.name,
    radius: kmToGu(primary.radiusKm), radiusKm: primary.radiusKm, massE: primary.mass / PHYS.EARTH_MASS_SUN, color: primary.color, desc: `${primary.label} (${primary.spec})`, orbit: null });

  // Sub-moons come after the belt patches, so every body index from before ISL-147 is kept.
  const isSub = (b: RBody) => b.kind === 'moon' && !!b.parent && rs.bodies.find(o => o.id === b.parent)?.kind === 'moon';
  const addNatural = (b: RBody) => {
    const parentIdx = b.parent ? idxOf.get(b.parent) ?? 0 : 0;
    const orbitR = b.parent ? kmToGu(b.orbit.aAU * PHYS.AU_KM) : auToGu(b.orbit.aAU);
    const common = { ...base, id: b.id, realId: b.id, realKind: b.kind, name: b.name, parent: parentIdx, orbitR, a0: b.orbit.M0 + b.orbit.w,
      w: 2 * Math.PI / b.orbit.periodS, radius: kmToGu(b.radiusKm), radiusKm: b.radiusKm, massE: b.massE, orbit: b.orbit, grav: b.grav };
    if (b.kind === 'companion') {
      const st = rs.stars[1];
      add({ ...common, kind: 'star', sub: st.label, color: st.color, desc: `${st.label} (${st.spec}), companion star`, grav: 0 });
    } else if (b.kind === 'comet') {
      add({ ...common, kind: 'field', sub: 'ice', color: COMET_COLOR, res: fieldMix(r, 'ice'), grav: 0,
        desc: 'A comet nucleus of dirty ice on a long ellipse; it grows a tail inside the frost line.' });
    } else {
      const t = PLANET_TYPES[b.sub] ?? PLANET_TYPES.barren;
      const giant = isGiant(b);
      add({ ...common, kind: b.kind === 'moon' ? 'moon' : 'planet', sub: b.sub, color: t.color, hot: b.sub === 'lava' || b.sub === 'toxic',
        ring: !!b.ring, res: giant ? { helium: r.range(0.4, 1) } : oreMix(r, b.sub),
        desc: b.kind === 'dwarf' ? `A dwarf planet. ${t.desc}` : t.desc, ...(isSub(b) ? { subMoon: true } : {}) });
    }
  };
  for (const b of rs.bodies) if (!isSub(b)) addNatural(b);
  // Dense mining patches inside belts become the game's asteroid fields, orbiting at their own Kepler rate.
  const host = rs.binary?.type === 'P' ? rs.totalMass : primary.mass;
  for (const belt of rs.belts) for (const p of belt.patches) {
    const parent = belt.parent ? idxOf.get(belt.parent) ?? 0 : 0;
    const giant = belt.kind === 'trojan' ? rs.bodies.find(b => b.id === belt.parent) : null;
    const period = periodS(p.aAU, host);
    // Trojan patches ride with their giant (same period, fixed lead or lag); the others orbit the star freely.
    const a0 = giant ? giant.orbit.M0 + giant.orbit.w + p.angle : p.angle;
    add({ ...base, id: p.id, realId: p.id, realKind: 'patch', kind: 'field', sub: p.comp, name: `${belt.name} ${p.id.slice(p.id.lastIndexOf('f') + 1).toUpperCase()}`,
      parent: giant ? 0 : parent, orbitR: auToGu(p.aAU), a0, w: 2 * Math.PI / (giant ? giant.orbit.periodS : period),
      radius: auToGu(p.aAU * p.halfAngle), radiusKm: p.aAU * p.halfAngle * PHYS.AU_KM, massE: 0, color: FIELD_COLOR, grav: 0.02,
      res: fieldMix(r, p.comp), desc: 'A dense patch of the belt: rock and ice close enough to mine.', orbit: null });
  }

  for (const b of rs.bodies) if (isSub(b)) addNatural(b);

  const belts: GameBelt[] = rs.belts.map(b => {
    const parentIdx = b.parent ? idxOf.get(b.parent) ?? 0 : 0;
    const conv = b.kind === 'ring' ? kmToGu : auToGu;
    return { belt: b, parentIdx, inner: conv(b.inner), outer: conv(b.outer), gaps: b.gaps.map(([c, w]) => [conv(c), conv(w)] as [number, number]) };
  });
  const B: Boundaries = rs.bounds;
  const det: RealDetail = { sys, bodies, extent: auToGu(B.planetaryAU), real: rs, belts,
    bounds: { planetary: auToGu(B.planetaryAU), heliopause: auToGu(B.heliopauseAU), gravEdge: auToGu(B.gravEdgeAU) } };
  updateRealOrbits(det, 0);
  return det;
}

/**
 * Places every body at galaxy time t (seconds), barycentre at the origin (ISL-147): tilted Kepler ellipses for natural bodies (the
 * primary and companion around their barycentre, planets around their host, moons and sub-moons around their parent), circular
 * rates for mining patches and stations. Sets x, z (the flight plane) and h (the true height above it).
 */
export function updateRealOrbits(det: RealDetail, t: number): void {
  const rs = det.real, [px, pz, ph] = primaryPosAU(rs, t), [hx, hz, hh] = hostPosAU(rs, t);
  for (const b of det.bodies) {
    if (b.idx === 0) { b.x = auToGu(px); b.z = auToGu(pz); b.h = auToGu(ph); continue; }
    // Orbits of the primary (parent 0) are around the planets' host point: the primary, or the barycentre of a P-type pair.
    const top = b.parent === 0;
    const ox = top ? auToGu(hx) : det.bodies[b.parent].x, oz = top ? auToGu(hz) : det.bodies[b.parent].z, oh = top ? auToGu(hh) : det.bodies[b.parent].h ?? 0;
    if (b.realKind === 'companion' && b.orbit) {
      // The companion's orbit is relative to the primary.
      const [x, z, h] = relPosAU(b.orbit, t);
      b.x = det.bodies[0].x + auToGu(x); b.z = det.bodies[0].z + auToGu(z); b.h = (det.bodies[0].h ?? 0) + auToGu(h);
    } else if (b.orbit) {
      const [x, z, h] = relPosAU(b.orbit, t);
      b.x = ox + auToGu(x); b.z = oz + auToGu(z); b.h = oh + auToGu(h);
    } else {
      const a = b.a0 + b.w * t;
      b.x = ox + Math.cos(a) * b.orbitR; b.z = oz + Math.sin(a) * b.orbitR; b.h = oh;
    }
  }
}

/** Zone of a game-unit position (distance from the primary star). */
export const zoneOf = (det: RealDetail, x: number, z: number): Zone => zoneAt(det.real.bounds, guToAu(Math.hypot(x, z)));

/** Game-unit position of a Lagrange point at time t (for placing stations and derelicts at L4/L5). */
export function lagrangeGu(det: RealDetail, l: LPoint, t: number): [number, number] {
  const [x, y] = lagrangePosAU(det.real, l, t); return [auToGu(x), auToGu(y)];
}
