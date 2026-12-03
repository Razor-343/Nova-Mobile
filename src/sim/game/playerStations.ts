// Player stations in space (ISL-120). An orbit holding is a station body circling the body it claimed: flown to and docked at
// like any station, with the holding's site on it instead of in the host's landing list. The body is derived from P.bases at
// runtime (bases.ts overlayHoldings calls in here), never seeded and never saved: an old save with an orbit claim gets its
// station the first time the system's detail is read.
//
// Bodies sit after the seeded ones, in holding order, and the same object is handed back for as long as the holding exists,
// so the arena's nav target, the real layout's frame index and the renderer's mesh all keep pointing at it.
import { RNG, TAU, hashStr } from '../../core/util';
import { ASTRO, PHYS } from '../../content/data/astro';
import type { Body, SysDetail } from './galaxy';
import type { Holding, HoldingOrbit } from './baseTypes';
import type { RealDetail, RealGameBody } from './realDetail';
import { periodS } from './astro';
import { guToKm, kmToGu } from './scale';
import { PLAYER_STATION_KM, orbitRate } from './placement';
import { slotFrame, structuresClear } from './orbitSlots';

/** `sub` of a player station body (not a STATION_TYPES id: UI that names station types checks `holding` first). */
export const PLAYER_STATION_SUB = 'player';
/** The player's colour on the map, radar and scan list (the wingman green). */
export const PLAYER_STATION_COLOR = 0x6fe08a;
/** Body radius in gu: the docking range and the scale the model is built to. ISL-147: a Coriolis-class station, 2 km across
 *  (Addendum E3). Fixed, so growth never moves the station. */
export const PLAYER_STATION_RADIUS = kmToGu(PLAYER_STATION_KM);
/** The radius station bodies had before ISL-147, which the orbit of a station beside a belt patch was derived from. */
const LEGACY_STATION_RADIUS = 110;
export const PLAYER_STATION_DESC = 'Your station: modules bolted to a core, run by your own crew.';

/** Body id of an orbit holding's station. Not `sys:index`, so it never collides with a seeded body (bodyIn finds it by id). */
export const stationBodyId = (h: Pick<Holding, 'sys' | 'id'>): string => `${h.sys}:${h.id}`;
/** The seed every station model and orbit of this holding is drawn from. */
export const holdingSeed = (h: Pick<Holding, 'sys' | 'id' | 'body'>): number => hashStr(`isl120|${h.sys}|${h.id}|${h.body}`);

/**
 * The orbit an orbit holding from before ISL-147 has always had on the real layout: drawn from its seed, between low orbit and
 * geostationary altitude around its host (beside it, not around it, for a belt patch, which has no mass). Holdings placed at a
 * coordinate carry their own `at`; these keep this one, so they stay exactly where they were ("migrate in place").
 */
export function seededOrbit(h: Holding, host: RealGameBody): HoldingOrbit {
  const r = new RNG(holdingSeed(h)), phase = r.range(0, TAU);
  const [lo, hi] = ASTRO.stationAltKm, rKm = (host.radiusKm || 0) + Math.exp(r.range(Math.log(lo), Math.log(hi)));
  return { rKm: host.massE > 0 ? rKm : guToKm(host.radius * 1.6 + LEGACY_STATION_RADIUS * 3), phase, layer: 0 };
}

/** A new station body for orbit holding `h` around `host`, placed at index `idx`. Deterministic in the holding and host. */
export function makeStationBody(h: Holding, host: Body, idx: number, real: boolean, det?: SysDetail): Body {
  const seed = holdingSeed(h), r = new RNG(seed);
  const base: Body = {
    id: stationBodyId(h), idx, sysId: h.sys, kind: 'station', sub: PLAYER_STATION_SUB, name: h.name, parent: host.idx, orbitR: 0, a0: r.range(0, TAU), w: 0,
    radius: PLAYER_STATION_RADIUS, x: host.x, z: host.z, sites: [], faction: 'none', seed, color: PLAYER_STATION_COLOR, res: {}, grav: 0, hot: false, ring: false,
    desc: PLAYER_STATION_DESC, holding: h.id,
  };
  if (real) {
    // Real layout: a circular orbit on rails (ISL-147): the placed one, or the one the seed always gave. Period from the host's
    // mass (the star's, or both stars' around a P-type barycentre, for a station in open space); a belt patch has none, so a
    // station beside one holds its place.
    const hb = host as RealGameBody, at = h.at ?? seededOrbit(h, hb);
    const w = det && 'real' in det ? orbitRate(det as RealDetail, hb, at.rKm) : hb.massE > 0 ? TAU / periodS(at.rKm / PHYS.AU_KM, hb.massE * PHYS.EARTH_MASS_SUN) : 0;
    const out: RealGameBody = { ...base, orbitR: kmToGu(at.rKm), a0: at.phase, w, layer: at.layer, realId: base.id, realKind: 'station', orbit: null,
      radiusKm: PLAYER_STATION_KM, massE: 0 };
    place(out, host); return out;
  }
  // Legacy layout: the NPC station rule of galaxy.ts generateDetail.
  base.orbitR = host.kind === 'star' ? host.radius * 2 + r.range(4000, 14000) : host.radius * 2.2 + r.range(500, 1100);
  base.w = Math.min(0.006 * Math.pow(4000 / base.orbitR, 1.5), 26 / base.orbitR) * (r.chance(0.92) ? 1 : -1);
  place(base, host); return base;
}
/** Puts a new body on its orbit around the host's current position, until the next orbit update moves it with everything else. */
function place(b: Body, host: Body): void { b.x = host.x + Math.cos(b.a0) * b.orbitR; b.z = host.z + Math.sin(b.a0) * b.orbitR; }

/**
 * A station kept in place from before ISL-147 may now share its orbit with an NPC station or an earlier player station. It keeps
 * its orbit and moves to the nearest free layer instead (below the plane first), so nothing passes through it.
 */
function liftClear(det: RealDetail, b: RealGameBody): void {
  if (det.bodies[b.parent]?.realKind === 'patch') return;
  const f = slotFrame(det, b.parent, b.id), rKm = guToKm(b.orbitR);
  for (const layer of [0, -1, 1, -2, 2]) if (structuresClear(f, rKm, b.radiusKm, layer)) { b.layer = layer; return; }
}

const made = new WeakMap<SysDetail, { owner: unknown; bodies: Map<string, Body> }>();

/**
 * Brings the station bodies at the end of `det.bodies` in line with `holdings` (the orbit holdings of this system, in list
 * order, each with its host body): reuses each holding's body, appends new ones, drops ones no longer held. `owner` is the
 * player object: a different player (new game, loaded save) never inherits another's bodies. Returns holding id -> body.
 */
export function syncStationBodies(det: SysDetail, holdings: readonly { h: Holding; host: Body }[], owner: unknown, real: boolean): Map<string, Body> {
  let rec = made.get(det);
  if (!rec || rec.owner !== owner) { rec = { owner, bodies: new Map() }; made.set(det, rec); }
  const first = det.bodies.findIndex(b => b.holding !== undefined), seeded = first < 0 ? det.bodies.length : first;
  det.bodies.length = seeded;
  const out = new Map<string, Body>();
  for (const { h, host } of holdings) {
    let b = rec.bodies.get(h.id);
    if (!b || b.parent !== host.idx) {
      b = makeStationBody(h, host, det.bodies.length, real, det);
      if (real && !h.at && 'real' in det) liftClear(det as RealDetail, b as RealGameBody);
      rec.bodies.set(h.id, b);
    }
    b.idx = det.bodies.length; b.name = h.name;
    det.bodies.push(b); out.set(h.id, b);
  }
  for (const id of [...rec.bodies.keys()]) if (!out.has(id)) rec.bodies.delete(id);
  return out;
}
