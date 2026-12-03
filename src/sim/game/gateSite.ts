// Gateway lookups and siting rules (ISL-67, Addendum D4). A leaf under bases.ts: it knows holdings and bodies, never the other way round.
// Pure and deterministic: the siting answer is a function of the system's seed and the player's holdings.
import { GATE, GATE_SIZE, LEGACY_STAR_MASS, isGateModule } from '../../content/data/gateways';
import { PHYS } from '../../content/data/astro';
import { FACTION } from '../../content/tables';
import { findBody, galaxy, systemDetail } from './galaxy';
import type { RealDetail, RealGameBody } from './realDetail';
import type { BaseModuleState, Holding } from './baseTypes';
import type { Gate } from './gateTypes';
import { P } from './state';
import { starOf } from './starView';
import { systemOwner } from './war';

/** The gate module of a holding (any size), if one is ordered or built. */
export const gateModule = (h: Holding): BaseModuleState | undefined => h.modules.find(m => isGateModule(m.id));
export const gateSizeOf = (h: Holding) => { const m = gateModule(h); return m ? GATE_SIZE[m.id] : undefined; };
/** The saved record of a holding's gate, if the gate has one yet (read only: gateways.ts creates them). */
export const gateRecord = (h: Holding): Gate | undefined => P?.gates?.list.find(g => g.holding === h.id);

export interface SiteCheck { ok: boolean; why: string; distAU: number; minAU: number; via: 'outside' | 'lagrange' | null }

/**
 * Gate siting: an orbital station whose planet is at least GATE.minAuPerMass AU per solar mass from the star, and which is either
 * outside the planetary zone or a planet with a stable (L4 or L5) Lagrange point. The real layout reads the system generator; the
 * legacy layout is schematic (GATE.legacyGuPerAu, star class mass, every planet counted as having stable points).
 */
export function siteCheck(h: Holding): SiteCheck {
  if (h.kind !== 'station' || h.mode !== 'orbit') return { ok: false, why: 'A gate is built on an orbital station.', distAU: 0, minAU: 0, via: null };
  // ISL-147: a station placed in open space orbits the star itself; its own orbit is the distance the rule reads.
  const det = systemDetail(h.sys);
  if (h.at && 'real' in det && (findBody(h.body) as RealGameBody | null)?.idx === 0) {
    const real = (det as RealDetail).real, au = h.at.rKm / PHYS.AU_KM, minAU = GATE.minAuPerMass * real.totalMass;
    if (au < minAU) return { ok: false, why: `Too close to the star: gates stand at least ${minAU.toFixed(1)} AU out here (this station is at ${au.toFixed(1)} AU).`, distAU: au, minAU, via: null };
    if (au >= real.bounds.planetaryAU) return { ok: true, why: '', distAU: au, minAU, via: 'outside' };
    return { ok: false, why: 'Inside the planetary zone a gate needs a planet\'s stable Lagrange point; this station orbits the star.', distAU: au, minAU, via: null };
  }
  return bodySite(h.sys, h.body);
}
/** The siting rule for a body, before anything is built there (the map and the tests ask this of candidate hosts). */
export function bodySite(sys: number, bodyId: string): SiteCheck {
  const none = (why: string, distAU = 0, minAU = 0): SiteCheck => ({ ok: false, why, distAU, minAU, via: null });
  const body = findBody(bodyId); if (!body) return none('The host body is gone.');
  const det = systemDetail(sys);
  const bodies = det.bodies as RealGameBody[];
  let root: RealGameBody = body as RealGameBody, hops = 0;
  while (root.kind === 'moon' && root.parent >= 0 && bodies[root.parent] && hops++ < 4) root = bodies[root.parent];
  if ('real' in det) {
    const real = (det as RealDetail).real, au = root.orbit?.aAU ?? 0, minAU = GATE.minAuPerMass * real.totalMass;
    if (au < minAU) return none(`Too close to the star: gates stand at least ${minAU.toFixed(1)} AU out here (this body is at ${au.toFixed(1)} AU).`, au, minAU);
    if (au >= real.bounds.planetaryAU) return { ok: true, why: '', distAU: au, minAU, via: 'outside' };
    if (real.lagrange.some(l => l.body === root.realId && (l.n === 4 || l.n === 5))) return { ok: true, why: '', distAU: au, minAU, via: 'lagrange' };
    return none('Inside the planetary zone, and this world has no stable Lagrange point to stand at.', au, minAU);
  }
  const au = root.orbitR / GATE.legacyGuPerAu, minAU = GATE.minAuPerMass * (LEGACY_STAR_MASS[starOf(galaxy()[sys]).cls] ?? 1);
  if (root.kind === 'star' || au < minAU) return none(`Too close to the star: gates stand at least ${minAU.toFixed(1)} AU out here (this body is at ${au.toFixed(1)} AU).`, au, minAU);
  return { ok: true, why: '', distAU: au, minAU, via: 'lagrange' };
}

/** The faction whose space the gate stands in, if it is one that licenses gates (not a pirate and not empty space). */
export function licensor(h: Holding): string | null {
  const f = systemOwner(h.sys); const d = FACTION[f];
  return d && !d.pirate ? f : null;
}
/** A built, linked gate in faction space that has not paid its licence: hostile (raids rise, the faction cools). */
export function unlicensed(h: Holding): boolean {
  const m = gateModule(h), g = gateRecord(h);
  return !!m && m.state === 'built' && !!g?.link && !g.licensed && !!licensor(h);
}
