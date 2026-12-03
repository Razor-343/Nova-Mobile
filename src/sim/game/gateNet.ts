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

/** Offer `j` at squared distance `d` to a nearest-first list of at most `k`, ordered by (distance, index). */
function offer(near: number[], dd: number[], k: number, j: number, d: number) {
  if (near.length === k && (d > dd[k - 1] || (d === dd[k - 1] && j > near[k - 1]))) return;
  let p = near.length < k ? near.length : k - 1; near[p] = j; dd[p] = d;
  while (p > 0 && (dd[p] < dd[p - 1] || (dd[p] === dd[p - 1] && near[p] < near[p - 1]))) { [near[p], near[p - 1]] = [near[p - 1], near[p]]; [dd[p], dd[p - 1]] = [dd[p - 1], dd[p]]; p--; }
}

/**
 * For every point, its `k` nearest others by (distance, index), nearest first. A sector holds hundreds of stars and a border pair
 * twice that, so the points are bucketed on a grid of about one per cell and each search widens ring by ring, skipping cells that
 * cannot hold a nearer point, until none can be left outside; the (distance, index) order makes the result the same as testing
 * every pair, which small sets and large `k` still do.
 */
export function nearestLists(xs: ArrayLike<number>, ys: ArrayLike<number>, k: number): number[][] {
  const n = xs.length, out: number[][] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]); y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i]); }
  const cell = Math.sqrt(((x1 - x0) * (y1 - y0)) / n);
  if (n < 64 || k * 4 > n || !(cell > 0)) {
    for (let i = 0; i < n; i++) {
      const near: number[] = [], dd: number[] = [];
      for (let j = 0; j < n; j++) if (j !== i) offer(near, dd, k, j, d2(xs, ys, i, j));
      out.push(near);
    }
    return out;
  }
  const gw = Math.floor((x1 - x0) / cell) + 1, gh = Math.floor((y1 - y0) / cell) + 1;
  const cx = (i: number) => Math.floor((xs[i] - x0) / cell), cy = (i: number) => Math.floor((ys[i] - y0) / cell);
  // counting sort of the points by cell
  const start = new Int32Array(gw * gh + 1), items = new Int32Array(n);
  for (let i = 0; i < n; i++) start[cy(i) * gw + cx(i) + 1]++;
  for (let c = 0; c < gw * gh; c++) start[c + 1] += start[c];
  const fill = start.slice(0, gw * gh); for (let i = 0; i < n; i++) items[fill[cy(i) * gw + cx(i)]++] = i;
  // The list being built: indices and squared distances, nearest first, `cnt` long. A hair of slack absorbs the rounding in the cell assignment.
  const nb = new Int32Array(k), db = new Float64Array(k), hair = cell * 1e-9;
  let cnt = 0, i = 0, px = 0, py = 0;
  const scan = (x: number, y: number) => {
    const lx = x0 + x * cell, ly = y0 + y * cell;
    const dx = Math.max(0, lx - px, px - lx - cell) - hair, dy = Math.max(0, ly - py, py - ly - cell) - hair;
    if (cnt === k && (dx > 0 ? dx * dx : 0) + (dy > 0 ? dy * dy : 0) > db[k - 1]) return;   // no point in this cell can be nearer
    for (let s = start[y * gw + x], e = start[y * gw + x + 1]; s < e; s++) {
      const j = items[s]; if (j === i) continue;
      const d = (xs[j] - px) ** 2 + (ys[j] - py) ** 2;
      if (cnt === k && (d > db[k - 1] || (d === db[k - 1] && j > nb[k - 1]))) continue;
      let p = cnt < k ? cnt++ : k - 1;
      while (p > 0 && (db[p - 1] > d || (db[p - 1] === d && nb[p - 1] > j))) { db[p] = db[p - 1]; nb[p] = nb[p - 1]; p--; }
      db[p] = d; nb[p] = j;
    }
  };
  for (i = 0; i < n; i++) {
    cnt = 0; px = xs[i]; py = ys[i]; const gx = cx(i), gy = cy(i);
    for (let r = 0; ; r++) {
      const xa = gx - r, xb = gx + r, ya = gy - r, yb = gy + r;
      for (let y = Math.max(0, ya); y <= Math.min(gh - 1, yb); y++) {
        if (y === ya || y === yb) { for (let x = Math.max(0, xa); x <= Math.min(gw - 1, xb); x++) scan(x, y); }
        else { if (xa >= 0) scan(xa, y); if (xb < gw) scan(xb, y); }
      }
      if (xa <= 0 && ya <= 0 && xb >= gw - 1 && yb >= gh - 1) break; // every cell visited
      // the nearest any point outside the rings so far can be: the distance to the edge of the visited block (a side at the grid's
      // edge has nothing beyond it)
      const edge = Math.min(xa > 0 ? px - (x0 + xa * cell) : Infinity, xb < gw - 1 ? x0 + (xb + 1) * cell - px : Infinity,
        ya > 0 ? py - (y0 + ya * cell) : Infinity, yb < gh - 1 ? y0 + (yb + 1) * cell - py : Infinity) - hair;
      if (cnt === k && edge > 0 && edge * edge > db[k - 1]) break;
    }
    out.push(Array.from(nb.subarray(0, cnt)));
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
