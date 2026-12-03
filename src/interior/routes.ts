// Walking routes of station NPCs (ISL-195): a figure goes from a spot in one room, out through its door, along the spine and into
// another room, waits a moment, and walks back. Pure: no DOM, no three.js. Points are in cell units (cell k spans [k, k+1)).
import type { Rng } from '../core/rng';
import type { InteriorLayout, PlacedRoom } from './generate';

/** Seconds a walker stands at each end of its route. */
export const DWELL_S = 4;
/** Walking speeds in cells per second (1 cell = 2 m). */
export const WALK_SPEED = { min: 0.45, max: 0.75 } as const;

/** Waypoints from just inside a room's door, through the door, to the spine row. */
function doorway(l: InteriorLayout, r: PlacedRoom): number[] {
  const d = r.door, sy = l.spine.y, dx = d.x + 0.5;
  if (d.y !== sy) { const inner = d.y > r.y ? r.y + r.h - 0.5 : r.y + 0.5; return [dx, inner, dx, d.y + 0.5, dx, sy + 0.5]; }
  // A cap (bow or stern): its door is in the end wall on the spine row.
  const bow = d.x < l.spine.x0, inner = bow ? r.x + r.w - 0.5 : r.x + 0.5, end = bow ? l.spine.x0 + 0.5 : l.spine.x1 + 0.5;
  return [inner, sy + 0.5, dx, sy + 0.5, end, sy + 0.5];
}
/** A spot inside a room, kept a little off its walls. */
function spot(r: PlacedRoom, rng: Rng): [number, number] { return [r.x + 0.5 + rng.next() * (r.w - 1), r.y + 0.5 + rng.next() * (r.h - 1)]; }

/** Flat [x0, y0, x1, y1, ...] from a spot in `a` to a spot in `b`, every leg straight through walkable cells. */
export function routeBetween(l: InteriorLayout, a: PlacedRoom, b: PlacedRoom, rng: Rng): number[] {
  const out = [...spot(a, rng), ...doorway(l, a)], back = doorway(l, b);
  for (let k = back.length - 2; k >= 0; k -= 2) out.push(back[k], back[k + 1]);
  out.push(...spot(b, rng));
  const pts: number[] = [];
  for (let k = 0; k < out.length; k += 2) { const n = pts.length; if (n && Math.abs(pts[n - 2] - out[k]) < 1e-9 && Math.abs(pts[n - 1] - out[k + 1]) < 1e-9) continue; pts.push(out[k], out[k + 1]); }
  return pts;
}

export function routeLength(pts: readonly number[]): number {
  let n = 0; for (let k = 2; k < pts.length; k += 2) n += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]); return n;
}

/** Where a walker is `t` seconds into its back-and-forth (with DWELL_S at each end), and the direction it faces (radians, atan2(dy, dx)). */
export function walkerAt(pts: readonly number[], speed: number, t: number, out: { x: number; y: number; heading: number } = { x: 0, y: 0, heading: 0 }): { x: number; y: number; heading: number } {
  const L = routeLength(pts), D = DWELL_S * speed, cyc = 2 * (L + D);
  if (!(L > 0)) { out.x = pts[0]; out.y = pts[1]; return out; }
  let s = ((t * speed) % cyc + cyc) % cyc, back = false;
  if (s < D) s = 0; else if (s < D + L) s -= D; else if (s < 2 * D + L) s = L; else { s = L - (s - 2 * D - L); back = true; }
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2], ay = pts[k - 1], bx = pts[k], by = pts[k + 1], seg = Math.hypot(bx - ax, by - ay);
    if (s <= seg || k === pts.length - 2) {
      const f = seg > 0 ? Math.min(1, s / seg) : 1;
      out.x = ax + (bx - ax) * f; out.y = ay + (by - ay) * f;
      out.heading = back ? Math.atan2(ay - by, ax - bx) : Math.atan2(by - ay, bx - ax);
      return out;
    }
    s -= seg;
  }
  return out;
}
