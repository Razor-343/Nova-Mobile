// Pure screen-space helpers for the HUD (edge indicators, damage arcs, popups). No DOM, so they are unit tested.

export interface Inset { l: number; t: number; r: number; b: number; }

/** Point where the ray from the screen centre in direction (dx, dy) leaves the inset rectangle, and its angle in radians (0 = +x, y down). */
export function edgePoint(dx: number, dy: number, W: number, H: number, inset: Inset): { x: number; y: number; angle: number } {
  const cx = W / 2, cy = H / 2, angle = Math.atan2(dy, dx);
  if (!dx && !dy) return { x: cx, y: inset.t, angle: -Math.PI / 2 };
  const tx = dx > 0 ? (W - inset.r - cx) / dx : dx < 0 ? (inset.l - cx) / dx : Infinity;
  const ty = dy > 0 ? (H - inset.b - cy) / dy : dy < 0 ? (inset.t - cy) / dy : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t, angle };
}

/** True when a screen point (or a missing projection) is outside the area where an on-screen marker would be visible. */
export function offscreen(p: { x: number; y: number } | null, W: number, H: number, inset: Inset): boolean {
  return !p || p.x < inset.l || p.y < inset.t || p.x > W - inset.r || p.y > H - inset.b;
}

/** Screen-space angle (0 = +x, y down) of a world direction given two projected points: the ship, and the ship plus that direction. */
export function screenAngle(ship: { x: number; y: number }, ahead: { x: number; y: number }): number {
  return Math.atan2(ahead.y - ship.y, ahead.x - ship.x);
}

/** Opacity of a damage arc `age` seconds after the hit: full, then a fade over `life`. */
export const arcAlpha = (age: number, life = 1.2): number => Math.max(0, Math.min(1, 1 - age / life)) ** 1.5;

/** Floating popup: rises and fades. Returns the vertical offset in px and opacity at `age` of `life` seconds. */
export function popupMotion(age: number, life: number, rise = 46): { dy: number; alpha: number } {
  const t = Math.max(0, Math.min(1, age / life));
  return { dy: -rise * (1 - (1 - t) * (1 - t)), alpha: t < 0.15 ? t / 0.15 : t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1 };
}

/** Combat declutter with hysteresis: enter combat when a hostile is within `near`, leave only once none is within `far`. */
export function combatState(prev: boolean, nearest: number, near = 1800, far = 2600): boolean {
  return prev ? nearest < far : nearest < near;
}

export interface Rect { l: number; t: number; r: number; b: number; }
/**
 * Slide an edge-indicator point out of any HUD block (status, radar, buttons) it landed in, along the screen edge, keeping it inside `area`.
 * Picks the smallest move that clears every rectangle in turn.
 */
export function avoidRects(p: { x: number; y: number }, rects: readonly Rect[], area: Rect, pad = 6): { x: number; y: number } {
  let { x, y } = p;
  // Sliding out of one block can land in the next one, so repeat until nothing moves (bounded: a point cannot be pushed by the same rect twice in a row).
  for (let pass = 0; pass <= rects.length; pass++) {
    let moved = false;
    for (const k of rects) {
      if (x < k.l || x > k.r || y < k.t || y > k.b) continue;
      const c = [{ x: k.r + pad, y }, { x: k.l - pad, y }, { x, y: k.b + pad }, { x, y: k.t - pad }]
        .filter(q => q.x >= area.l && q.x <= area.r && q.y >= area.t && q.y <= area.b)
        .sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - Math.abs(b.x - x) - Math.abs(b.y - y));
      if (c.length) { x = c[0].x; y = c[0].y; moved = true; }
    }
    if (!moved) break;
  }
  return { x, y };
}

/**
 * Finds the free spot on the screen edge nearest to `p` for an edge marker: slides along the edge (`tangent`, in `probe` px steps, both
 * ways) until the point is clear of every HUD block and at least `spacing` px from each marker already placed (`taken`, per axis), so
 * several contacts on one bearing fan out instead of stacking. Null when the whole edge is taken.
 */
export function spreadOnEdge(p: { x: number; y: number }, tangent: { x: number; y: number }, taken: readonly { x: number; y: number }[], blocks: readonly Rect[], area: Rect, spacing = 32, probe = 8): { x: number; y: number } | null {
  const reach = Math.max(area.r - area.l, area.b - area.t);
  const free = (q: { x: number; y: number }) => q.x >= area.l && q.x <= area.r && q.y >= area.t && q.y <= area.b
    && !blocks.some(b => q.x >= b.l && q.x <= b.r && q.y >= b.t && q.y <= b.b) && !taken.some(t => Math.abs(t.x - q.x) < spacing && Math.abs(t.y - q.y) < spacing);
  for (let d = 0; d <= reach; d += probe) {
    for (const sgn of d === 0 ? [1] : [1, -1]) {
      const q = { x: p.x + tangent.x * d * sgn, y: p.y + tangent.y * d * sgn };
      if (free(q)) return q;
    }
  }
  return null;
}

/** Per-contact edge-marker smoothing keyed by stable id (display slots change as contacts re-rank). */
export class EdgeSmoother {
  private m = new Map<string, { x: number; y: number; off: boolean; f: number }>();
  private frame = 0;
  constructor(private jumpPx: number) {}
  /** Call once per frame before `apply`. */
  begin(): void { this.frame++; }
  /**
   * Returns the point to draw: moves over `jumpPx` in one frame ease by `ease` (0..1) from the last point.
   * The result is the retained per-contact entry (no per-frame allocation): read `x`/`y` before the next `apply` for the same id, don't keep it.
   */
  apply(id: string, x: number, y: number, off: boolean, ease: number): { x: number; y: number } {
    let e = this.m.get(id);
    if (!e) { e = { x, y, off, f: this.frame }; this.m.set(id, e); return e; }
    if (off && e.off) {
      const dx = x - e.x, dy = y - e.y;
      if (Math.abs(dx) + Math.abs(dy) > this.jumpPx) { x = e.x + dx * ease; y = e.y + dy * ease; }
    }
    e.x = x; e.y = y; e.off = off; e.f = this.frame;
    return e;
  }
  /** Drop contacts not placed this frame, so the map stays bounded by the marker count. */
  end(): void { this.m.forEach(this.sweep); }
  /** Bound once so the per-frame sweep allocates no closure or [key, value] pairs. */
  private sweep = (e: { f: number }, k: string): void => { if (e.f !== this.frame) this.m.delete(k); };
}
