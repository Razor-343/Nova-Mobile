// Pure rectangle maths for the HUD layout system (ISL-72). No DOM: unit tested in tests/ui/layout.
// Rects are {l,t,r,b} in css px, y down, like render/hudmath.ts.

export interface Rect { l: number; t: number; r: number; b: number; }
export interface Size { w: number; h: number; }
export interface Point { x: number; y: number; }

export const rw = (a: Rect): number => a.r - a.l;
export const rh = (a: Rect): number => a.b - a.t;
export const rectOf = (x: number, y: number, w: number, h: number): Rect => ({ l: x, t: y, r: x + w, b: y + h });
export const area = (a: Rect): number => Math.max(0, rw(a)) * Math.max(0, rh(a));
export const inflate = (a: Rect, d: number): Rect => ({ l: a.l - d, t: a.t - d, r: a.r + d, b: a.b + d });

/** True when the interiors overlap. Rects that only touch along an edge do not intersect. */
export const intersects = (a: Rect, b: Rect, eps = 0.01): boolean => a.l < b.r - eps && b.l < a.r - eps && a.t < b.b - eps && b.t < a.b - eps;
export const contains = (outer: Rect, inner: Rect, eps = 0.01): boolean => inner.l >= outer.l - eps && inner.t >= outer.t - eps && inner.r <= outer.r + eps && inner.b <= outer.b + eps;

export const clamp = (v: number, lo: number, hi: number): number => (hi < lo ? lo : v < lo ? lo : v > hi ? hi : v);

/** Moves a w x h rect (top-left at x,y) so it lies inside `within`. If it is larger than `within`, it is pinned to the top-left corner. */
export function clampInto(x: number, y: number, w: number, h: number, within: Rect): Point {
  return { x: clamp(x, within.l, within.r - w), y: clamp(y, within.t, within.b - h) };
}

/**
 * Maximal empty rectangles of `bounds` once `obstacles` are removed: every free rect that cannot be grown in any direction.
 * Coordinate-compressed grid, so the cost depends on the obstacle count (a dozen at most), not on the screen size.
 */
export function freeRects(bounds: Rect, obstacles: readonly Rect[]): Rect[] {
  const xs = new Set<number>([bounds.l, bounds.r]), ys = new Set<number>([bounds.t, bounds.b]);
  const obs = obstacles.map(o => ({ l: Math.max(o.l, bounds.l), t: Math.max(o.t, bounds.t), r: Math.min(o.r, bounds.r), b: Math.min(o.b, bounds.b) })).filter(o => o.r > o.l && o.b > o.t);
  for (const o of obs) { xs.add(o.l); xs.add(o.r); ys.add(o.t); ys.add(o.b); }
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
  const nx = X.length - 1, ny = Y.length - 1;
  if (nx < 1 || ny < 1) return [];
  const blocked: boolean[][] = [];
  for (let i = 0; i < nx; i++) {
    blocked.push([]);
    for (let j = 0; j < ny; j++) {
      const cx = (X[i] + X[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2;
      blocked[i].push(obs.some(o => cx > o.l && cx < o.r && cy > o.t && cy < o.b));
    }
  }
  // 2D prefix sums of blocked cells: a candidate block is free when its sum is zero.
  const S: number[][] = Array.from({ length: nx + 1 }, () => new Array(ny + 1).fill(0));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) S[i + 1][j + 1] = S[i][j + 1] + S[i + 1][j] - S[i][j] + (blocked[i][j] ? 1 : 0);
  const free = (i0: number, i1: number, j0: number, j1: number) => i0 >= 0 && j0 >= 0 && i1 <= nx && j1 <= ny && S[i1][j1] - S[i0][j1] - S[i1][j0] + S[i0][j0] === 0;
  const out: Rect[] = [];
  for (let i0 = 0; i0 < nx; i0++) for (let i1 = i0 + 1; i1 <= nx; i1++) for (let j0 = 0; j0 < ny; j0++) for (let j1 = j0 + 1; j1 <= ny; j1++) {
    if (!free(i0, i1, j0, j1)) break; // growing j1 further only adds blocked cells
    if (free(i0 - 1, i1, j0, j1) || free(i0, i1 + 1, j0, j1) || free(i0, i1, j0 - 1, j1) || free(i0, i1, j0, j1 + 1)) continue; // not maximal
    out.push({ l: X[i0], t: Y[j0], r: X[i1], b: Y[j1] });
  }
  return out;
}

/** The largest-area free rect of `bounds` once `obstacles` are removed, at least `min` wide and tall; null if there is none. */
export function largestGap(bounds: Rect, obstacles: readonly Rect[], min = 0): Rect | null {
  let best: Rect | null = null;
  for (const g of freeRects(bounds, obstacles)) if (rw(g) >= min && rh(g) >= min && (!best || area(g) > area(best))) best = g;
  return best;
}
