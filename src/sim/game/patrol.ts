// Patrol coverage (ISL-70, reworked ISL-197): how much of a system's space a faction actually patrols, 0..1 and shown as a whole
// percentage. Every encounter, law and AI decision reads it through coverageOf(); the generators feed it. It has two parts: a base
// derived from the galaxy seed (who owns the system, how far it lies from its owner's core worlds and the war front, its stations and
// real naval bases and fixed-rule stations from infrastructure.ts; never saved) and a drift in P.diff.patrol (world state, saved: piracy and destroyed patrols lower it, bounty work and
// faction control raise it, always within +-PATROL.drift.driftMax points of the base). The UI only ever reads the result.
import { FACTION } from '../../content/tables';
import { PATROL, CoverageCurve } from '../../content/data/patrol';
import { clamp } from '../../core/util';
import { hasNavalBase, fixedStationCount } from './infrastructure';
import { galaxy } from './galaxy';
import { P } from './state';

export type CoverageBand = 'patrolled' | 'frontier' | 'lawless';

/** Coverage a system borrows from a same-faction naval base one or two jumps away (its own base is worth more: navalBonus). */
function navalReach(s: { id: number; faction: string; links: number[] }): number {
  const G = galaxy(), B = PATROL.base;
  const near = (id: number) => G[id] && G[id].faction === s.faction && hasNavalBase(G[id]);
  if (s.links.some(near)) return B.navalNear[0];
  return s.links.some(l => G[l]?.links.some(l2 => l2 !== s.id && near(l2))) ? B.navalNear[1] : 0;
}

/** Generated base coverage of a system in whole points (0..100): the seed's side of the story, before any drift. */
export function baseCoveragePoints(sysId: number): number {
  const s = galaxy()[sysId]; if (!s) return 0;
  const B = PATROL.base, f = FACTION[s.faction];
  let v: number;
  if (f?.pirate) v = B.pirateBase - s.danger * B.pirateSlope;
  else if (s.faction === 'none') v = Math.min(B.lawlessBase, B.lawlessBase - (s.danger - 0.4) * B.lawlessSlope);
  else {
    v = 100 - s.danger * B.dangerSlope + B.stationBonus * (fixedStationCount(s) - 1) + (hasNavalBase(s) ? B.navalBonus : navalReach(s));
    if (s.capital) v = Math.max(v, B.capitalMin);
  }
  return Math.round(clamp(v, 0, 100));
}

/** Drift of a system in points (world state, 0 when nothing has happened there). */
export const driftOf = (sysId: number): number => P?.diff?.patrol?.[String(sysId)] ?? 0;

/** Patrol coverage of a system, 0..1 in whole percentages. Unknown systems read as no coverage. */
export function coverageOf(sysId: number): number {
  if (!galaxy()[sysId]) return 0;
  return Math.round(clamp(baseCoveragePoints(sysId) + driftOf(sysId), 0, 100)) / 100;
}

/** Band of a coverage value (compared on the displayed whole percentage). */
export function bandOf(cov: number): CoverageBand { const pct = Math.round(cov * 100); return pct >= PATROL.patrolledMin ? 'patrolled' : pct >= PATROL.frontierMin ? 'frontier' : 'lawless'; }
export const bandOfSystem = (sysId: number): CoverageBand => bandOf(coverageOf(sysId));
export const BAND_INDEX: Record<CoverageBand, number> = { patrolled: 0, frontier: 1, lawless: 2 };
export const BAND_LABEL: Record<CoverageBand, string> = { patrolled: 'Patrolled', frontier: 'Frontier', lawless: 'Lawless' };
export const BAND_COLOUR: Record<CoverageBand, string> = { patrolled: '#50c070', frontier: '#e0a040', lawless: '#e04040' };
export const coverageText = (cov: number): string => `${Math.round(cov * 100)}%`;

/** Evaluates a tuning curve at a coverage value (linear between anchors, flat beyond the ends). */
export function curveAt(c: CoverageCurve, cov: number): number {
  if (cov >= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    const [x1, y1] = c[i - 1], [x0, y0] = c[i];
    if (cov >= x0) return y0 + (y1 - y0) * (cov - x0) / (x1 - x0);
  }
  return c[c.length - 1][1];
}

/** Chance of pirates on one ambush roll in this system. */
export const ambushChanceOf = (sysId: number): number => curveAt(PATROL.ambushChance, coverageOf(sysId));
/** Mean number of pre-placed roaming pirates on arrival. */
export const preplacedMeanOf = (sysId: number): number => curveAt(PATROL.preplaced, coverageOf(sysId));

// ---- drift: world state, written only here ----

const setDrift = (sysId: number, v: number): void => {
  const m = PATROL.drift.driftMax, d = Math.round(clamp(v, -m, m) * 1000) / 1000;
  const k = String(sysId);
  if (Math.abs(d) < 0.05) { if (P.diff.patrol) { delete P.diff.patrol[k]; if (!Object.keys(P.diff.patrol).length) delete P.diff.patrol; } } else (P.diff.patrol ??= {})[k] = d;
};

/** Moves a system's coverage by `points` (negative = piracy and lost patrols), keeping it within the drift band around the base. */
export function nudgeCoverage(sysId: number, points: number): void {
  if (!P?.diff || !galaxy()[sysId] || !points) return;
  setDrift(sysId, driftOf(sysId) + points);
}

/** A ship died in `sysId`: a lost lawful patrol or convoy lowers coverage, a pirate kill raises it. */
export function onShipLost(sysId: number, faction: string): void {
  const f = FACTION[faction]; if (!f) return;
  nudgeCoverage(sysId, f.pirate ? PATROL.drift.pirateKill : PATROL.drift.patrolLoss);
}

/**
 * One day: drift relaxes toward what faction control there warrants (a firmly held system tends up, a lost one tends down, a quiet
 * one back to its base). Only systems with drift, plus the contested ones, are visited, so the tick stays cheap.
 */
export function patrolDay(_day: number, contested: Iterable<number>, controlOfOwner: (sysId: number) => number): void {
  if (!P?.diff) return;
  const D = PATROL.drift, seen = new Set<string>(Object.keys(P.diff.patrol ?? {}));
  const isContested = new Set([...contested].map(String));   // the caller may pass a single-use iterator (Map.keys()): read it exactly once
  for (const k of isContested) seen.add(k);
  for (const k of seen) {
    const id = +k, target = isContested.has(k) ? ((controlOfOwner(id) / 100) - 0.5) * 2 * D.controlMax : 0;
    const d = driftOf(id); setDrift(id, d + (target - d) * D.relax);
  }
}
