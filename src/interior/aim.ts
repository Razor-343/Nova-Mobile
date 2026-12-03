// What the first-person reticle points at (ISL-198): counters and boards, ladders and lifts, and the airlock. Pure and DOM-free.
// A target is picked when it is within reach, inside a small cone around the view ray (wider for near targets, so a whole kiosk counts), and no wall
// cell lies between the eye and it. Proximity stays as the fallback (view.ts), so a touch player who walks up to a counter still gets the button.
import { CELL_M } from './rooms';
import type { InteractivePoint, InteriorLayout } from './generate';
import { DECK_H, liftsOf, walkCell, type Lift } from './avatar';

export type Target =
  | { kind: 'point'; id: string; point: InteractivePoint; deck: number; x: number; y: number; z: number }
  | { kind: 'lift'; id: string; lift: Lift; deck: number; x: number; y: number; z: number }
  | { kind: 'airlock'; id: string; deck: number; x: number; y: number; z: number };

export const REACH = 2.8, CONE = 0.2, TARGET_R = 0.45;

/** The airlock cell: the layout's own (generate.ts), else the far end of the spine (ships: the dock-side hatch; stations: the docking bay end). */
export function airlockOf(l: InteriorLayout): { x: number; y: number; deck: number } {
  const a = (l as { airlock?: { x: number; y: number; deck?: number } }).airlock;
  return a ? { x: a.x, y: a.y, deck: a.deck ?? 0 } : { x: l.spine.x1, y: l.spine.y, deck: 0 };
}

/** Every target of a layout, in world metres. `withAirlock`: only when there is somewhere to cross to (docked). */
export function targetsOf(l: InteriorLayout, withAirlock: boolean): Target[] {
  const out: Target[] = [];
  for (const p of l.points) { const deck = (p as { deck?: number }).deck ?? 0; out.push({ kind: 'point', id: p.id, point: p, deck, x: (p.x + 0.5) * CELL_M, y: deck * DECK_H + 1.2, z: (p.y + 0.5) * CELL_M }); }
  for (const q of liftsOf(l)) for (const deck of [q.from, q.to]) out.push({ kind: 'lift', id: `lift:${q.x},${q.y}:${deck}`, lift: q, deck, x: (q.x + 0.5) * CELL_M, y: deck * DECK_H + 0.9, z: (q.y + 0.5) * CELL_M });
  if (withAirlock) { const a = airlockOf(l); out.push({ kind: 'airlock', id: 'airlock', deck: a.deck, x: (a.x + 0.5) * CELL_M, y: a.deck * DECK_H + 1.2, z: (a.y + 0.5) * CELL_M }); }
  return out;
}

/** True when no wall cell of `deck` lies on the floor-plan segment from (x0, z0) to (x1, z1). */
export function lineOfSight(l: InteriorLayout, deck: number, x0: number, z0: number, x1: number, z1: number): boolean {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 1; i < n; i++) { const k = i / n; if (!walkCell(l, Math.floor((x0 + (x1 - x0) * k) / CELL_M), Math.floor((z0 + (z1 - z0) * k) / CELL_M), deck)) return false; }
  return true;
}

/** The target the view ray from `eye` along unit `dir` points at on `deck`, or null. */
export function aimAt(targets: readonly Target[], l: InteriorLayout, eye: { x: number; y: number; z: number }, dir: readonly [number, number, number], deck: number, reach = REACH): Target | null {
  let best: Target | null = null, bestAngle = Infinity;
  for (const t of targets) {
    if (t.deck !== deck) continue;
    const vx = t.x - eye.x, vy = t.y - eye.y, vz = t.z - eye.z, d = Math.hypot(vx, vy, vz);
    if (d > reach || d < 1e-3) continue;
    const angle = Math.acos(Math.max(-1, Math.min(1, (vx * dir[0] + vy * dir[1] + vz * dir[2]) / d)));
    if (angle > Math.max(CONE, Math.atan(TARGET_R / d)) || angle >= bestAngle) continue;
    if (!lineOfSight(l, deck, eye.x, eye.z, t.x, t.z)) continue;
    best = t; bestAngle = angle;
  }
  return best;
}

/** The nearest target within `reach` metres on the floor plan (the touch and third-person fallback). */
export function nearestTarget(targets: readonly Target[], x: number, z: number, deck: number, reach = 1.9): Target | null {
  let best: Target | null = null, bd = reach;
  for (const t of targets) { if (t.deck !== deck) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = t; } }
  return best;
}
