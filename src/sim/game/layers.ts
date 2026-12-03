// The flight plane and height layers (ISL-147, Addendum E3). Ships fly in one plane; the world around it is 3D. The plane is
// level with the body you are flying near (the co-moving frame body, arenaReal.ts), so that body, its stations and its traffic
// are always reachable. Every body has a layer and a height above the plane:
//
//  - Structures (stations, wrecks) sit in the layer their orbital slot gave them (orbitSlots.ts), layerKm apart. Layer 0 is the
//    plane itself, and only there are they solid to ships (collideStructures).
//  - Natural bodies (stars, planets, moons, comets) are never in the plane. Each sits at its true height above or below the
//    frame body's, pushed out until the body clears the plane, so ships pass over or under it and never through it.
//  - Belt patches lie in the plane of the star's orbits, below the ships (the rocks inside them are spawned in the plane).
//
// Pure bookkeeping on game units; the renderer reads `y`.
import { ASTRO } from '../../content/data/astro';
import type { RealGameBody } from './realDetail';
import { kmToGu } from './scale';

export const LAYER_GU = kmToGu(ASTRO.layerKm);
export const isStructure = (b: { kind: string }): boolean => b.kind === 'station' || b.kind === 'derelict';

/** Sets `layer` and `y` on every body for a flight plane at true height `planeH` (gu). */
export function placeHeights(bodies: readonly RealGameBody[], planeH: number): void {
  const clear = kmToGu(ASTRO.layerClearKm);
  for (const b of bodies) {
    if (isStructure(b)) { const l = b.layer ?? 0; b.layer = l; b.y = l * LAYER_GU; continue; }
    if (b.realKind === 'patch') { b.layer = -1; b.y = 0; continue; }
    const rel = (b.h ?? 0) - planeH, min = b.radius * ASTRO.bodyClearRadii + clear;
    if (rel > 0) { b.layer = 1; b.y = Math.max(rel, min); } else { b.layer = -1; b.y = Math.min(rel, -min); }
  }
}

/** A ship as collision sees it: its physics body (x, y = plane coordinates; px, py = previous step) and hull radius. */
export interface Hull { body: { x: number; y: number; px: number; py: number; vx: number; vy: number }; radius: number; dead: boolean }

/**
 * Layer-0 structures are solid to ships: a hull inside one is pushed out to its surface and loses the speed it had into it.
 * Structures in other layers, and every natural body, are passed over or under. Returns the number of hulls pushed.
 */
export function collideStructures(bodies: readonly { kind: string; layer?: number; x: number; z: number; radius: number }[], hulls: readonly Hull[]): number {
  let n = 0;
  for (const b of bodies) {
    if (!isStructure(b) || (b.layer ?? 0) !== 0) continue;
    for (const s of hulls) {
      if (s.dead) continue;
      const p = s.body, dx = p.x - b.x, dz = p.y - b.z, min = b.radius + s.radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2), nx = d > 0 ? dx / d : 1, nz = d > 0 ? dz / d : 0, push = min - d;
      p.x += nx * push; p.y += nz * push; p.px += nx * push; p.py += nz * push;
      const into = p.vx * nx + p.vy * nz;
      if (into < 0) { p.vx -= into * nx; p.vy -= into * nz; }
      n++;
    }
  }
  return n;
}
