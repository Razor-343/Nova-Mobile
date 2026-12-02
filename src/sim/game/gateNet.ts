// The Antecedent gate network (Addendum E2, ISL-145): which stars' gates are linked. Pure graph building on point sets; the
// galaxy layers (galaxy.ts for 180 systems, galaxyScale.ts for the sector galaxies) feed it positions, masses and gate counts.
//
// The rules (docs/research/jump-gates.md):
//  - every star holds `cap` gates, from its mass and age (formation.ts gateCount; a lane system holds at least one);
//  - a gate links to a neighbour on the relative-neighbourhood graph of its sector (the graph a physical "nearest without a
//    nearer go-between" rule gives: Toussaint 1980), across a sector border likewise, or to one of its few nearest neighbours;
//  - partners are ranked short and heavy first (distance / (m1 m2)^massPreference), and a link exists only when each end ranks
//    the other inside its own gate count, so a star never holds more gates than its count and a red dwarf rarely holds many;
//  - the sector's minimum spanning tree is always linked, and each sector's hub (the star with the most gates) has a trunk to the
//    hub of each 4-adjacent sector, so the network is one connected piece and every link joins the same or 4-adjacent sectors.
// Deterministic: ties break by index. Nothing here is stored in a save.
import { JUMPGATE as J } from '../../content/data/jumpgates';

const d2 = (xs: ArrayLike<number>, ys: ArrayLike<number>, i: number, j: number) => (xs[i] - xs[j]) ** 2 + (ys[i] - ys[j]) ** 2;

/** For every point, its `k` nearest others by (distance, index), nearest first. */
export function nearestLists(xs: ArrayLike<number>, ys: ArrayLike<number>, k: number): number[][] {
  const n = xs.length, out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const near: number[] = [], dd: number[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const d = d2(xs, ys, i, j);
      if (near.length === k && d >= dd[k - 1]) continue;
      let p = near.length < k ? near.length : k - 1; near[p] = j; dd[p] = d;
      while (p > 0 && (dd[p] < dd[p - 1] || (dd[p] === dd[p - 1] && near[p] < near[p - 1]))) { [near[p], near[p - 1]] = [near[p - 1], near[p]]; [dd[p], dd[p - 1]] = [dd[p - 1], dd[p]]; p--; }
    }
    out.push(near);
  }
  return out;
}

/**
 * Relative-neighbourhood graph edges [i, j] (i < j): i and j are linked when no third point is nearer to both than they are to each other.
 * A witness nearer to i than j is comes before j in i's nearest list, so testing i's list up to j is exact for every j in the list.
 * `keep` limits which pairs are reported (the cross-border case keeps only pairs across the border).
 */
export function rngEdges(xs: ArrayLike<number>, ys: ArrayLike<number>, near: number[][], keep: (i: number, j: number) => boolean = () => true): [number, number][] {
  const seen = new Set<number>(), out: [number, number][] = [], n = xs.length;
  for (let i = 0; i < n; i++) {
    const list = near[i];
    for (let a = 0; a < list.length; a++) {
      const j = list[a]; if (!keep(i, j)) continue;
      const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * n + hi; if (seen.has(key)) continue;
      const dij = d2(xs, ys, i, j); let ok = true;
      for (let b = 0; b < a && ok; b++) { const c = list[b]; if (d2(xs, ys, j, c) < dij) ok = false; }
      if (ok) { seen.add(key); out.push([lo, hi]); }
    }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/** Euclidean minimum spanning tree edges [i, j] (i < j), Prim's algorithm from point 0 (ties to the lower index). */
export function mstEdges(xs: ArrayLike<number>, ys: ArrayLike<number>): [number, number][] {
  const n = xs.length; if (n < 2) return [];
  const inTree = new Uint8Array(n), best = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), out: [number, number][] = [];
  inTree[0] = 1; for (let j = 1; j < n; j++) { best[j] = d2(xs, ys, 0, j); from[j] = 0; }
  for (let step = 1; step < n; step++) {
    let v = -1; for (let j = 0; j < n; j++) if (!inTree[j] && (v < 0 || best[j] < best[v])) v = j;
    inTree[v] = 1; out.push([Math.min(v, from[v]), Math.max(v, from[v])]);
    for (let j = 0; j < n; j++) if (!inTree[j]) { const d = d2(xs, ys, v, j); if (d < best[j]) { best[j] = d; from[j] = v; } }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/** How much a star prefers a partner: lower is better. Short links between heavy stars come first. */
export const preference = (dist: number, m1: number, m2: number): number => dist / Math.pow(Math.max(1e-6, m1 * m2), J.massPreference);

/** One star's place in the selection: the partners it must link (tree, trunks) and the others it would take, best first. */
export interface Wants { forced: number[]; ranked: number[]; cap: number }
/** Gates left for ranked partners once the forced links are made. */
export const room = (w: Wants): number => Math.max(0, w.cap - w.forced.length);
/** Whether `j` is among the ranked partners `w` has room for. */
export const takes = (w: Wants, j: number): boolean => { const k = w.ranked.indexOf(j); return k >= 0 && k < room(w); };

/**
 * The links of one star: every forced partner, and every ranked partner that it has room for and that has room for it. `wantsOf`
 * returns any star's Wants by id (other sectors' stars included), so both ends of a link reach the same decision.
 */
export function linksFrom(id: number, wantsOf: (id: number) => Wants): number[] {
  const w = wantsOf(id), out = new Set<number>(w.forced);
  for (let k = 0; k < room(w) && k < w.ranked.length; k++) { const j = w.ranked[k]; if (takes(wantsOf(j), id)) out.add(j); }
  return [...out].sort((a, b) => a - b);
}

/** The hub of a group: the star with the most gates, then the heaviest, then the lowest index. */
export function hubOf(cap: ArrayLike<number>, mass: ArrayLike<number>, members: ArrayLike<number> = Array.from({ length: cap.length }, (_, i) => i)): number {
  let best = members[0];
  for (let k = 1; k < members.length; k++) { const i = members[k]; if (cap[i] > cap[best] || (cap[i] === cap[best] && (mass[i] > mass[best] || (mass[i] === mass[best] && i < best)))) best = i; }
  return best;
}
