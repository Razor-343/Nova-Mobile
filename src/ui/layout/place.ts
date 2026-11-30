// Places one HUD element into the free space left by everything already on screen (ISL-72). Pure.
import { Point, Rect, Size, clamp, clampInto, freeRects, inflate, rectOf, rh, rw } from './geometry';

/** One acceptable size for an element. It may shrink down to minW x minH to squeeze into a gap (its body then scrolls vertically). */
export interface SizeOption extends Size { minW?: number; minH?: number; }
export type Anchor = 'tl' | 'tr' | 'bl' | 'br' | 'tc' | 'bc';

/** Where an element of this size would sit if nothing else were on screen. */
export function anchorPoint(anchor: Anchor, w: number, h: number, within: Rect): Point {
  const x = anchor === 'tl' || anchor === 'bl' ? within.l : anchor === 'tr' || anchor === 'br' ? within.r - w : (within.l + within.r - w) / 2;
  const y = anchor === 'tl' || anchor === 'tr' || anchor === 'tc' ? within.t : within.b - h;
  return { x, y };
}

export interface Placement { l: number; t: number; w: number; h: number; /** Smaller than the size asked for. */ shrunk: boolean; /** Even the smallest size did not fit anywhere: placed in the biggest gap, below its minimum. */ cramped: boolean; }

const SHRINK_COST = 0.6, SIZE_RANK_COST = 4000;

/**
 * Best spot for an element: the size option and position closest to `pref` that does not touch any obstacle and stays inside
 * `bounds`. Earlier size options win over later ones unless they only fit by shrinking a lot. Returns null when no gap exists at all.
 */
export function placeIn(sizes: readonly SizeOption[], pref: (s: SizeOption) => Point, bounds: Rect, obstacles: readonly Rect[], allowCramped = true): Placement | null {
  const gaps = freeRects(bounds, obstacles);
  let best: (Placement & { cost: number }) | null = null;
  sizes.forEach((s, rank) => {
    const minW = s.minW ?? s.w, minH = s.minH ?? s.h, p = pref(s);
    for (const g of gaps) {
      if (rw(g) < minW - 0.01 || rh(g) < minH - 0.01) continue;
      const w = Math.min(s.w, rw(g)), h = Math.min(s.h, rh(g));
      const at = clampInto(p.x, p.y, w, h, g);
      const cost = rank * SIZE_RANK_COST + (s.w - w + (s.h - h)) * SHRINK_COST + Math.hypot(at.x - p.x, at.y - p.y);
      if (!best || cost < best.cost - 1e-9) best = { l: at.x, t: at.y, w, h, shrunk: w < s.w - 0.01 || h < s.h - 0.01, cramped: false, cost };
    }
  });
  if (best) { const { cost: _c, ...p } = best as Placement & { cost: number }; return p; }
  if (!allowCramped) return null;
  // Nothing fits even at minimum size: take the biggest gap, as large as the gap allows (never beyond the size asked for).
  let big: Rect | null = null;
  for (const g of gaps) if (!big || rw(g) * rh(g) > rw(big) * rh(big)) big = g;
  if (!big) return null;
  const s = sizes[sizes.length - 1], p = pref(s), w = Math.min(s.w, rw(big)), h = Math.min(s.h, rh(big)), at = clampInto(p.x, p.y, w, h, big);
  return { l: at.x, t: at.y, w, h, shrunk: true, cramped: true };
}

/** Obstacle for a placed rect, with breathing room. */
export const obstacleOf = (p: { l: number; t: number; w: number; h: number }, gap: number): Rect => inflate(rectOf(p.l, p.t, p.w, p.h), gap);
export { clamp };
