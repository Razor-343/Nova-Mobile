// Silhouettes for the manufacturer distinctness test (ISL-146, addendum E9). A ship geometry is projected side-on (X-Y) and
// top-down (X-Z), normalised to its length, and rasterised into two bit grids with a software scanline fill: no WebGL, so it
// runs in Node. silhouetteIoU compares two ships; the test fails when two manufacturers' frigates are too alike.
import type * as THREE from 'three';

/** The hull-space window a silhouette was rasterised through: pass one silhouette's frame to rasterise another in the same frame (near and far LOD meshes). */
export interface Frame { minX: number; maxX: number; cy: number; cz: number }
export interface Silhouette { w: number; h: number; /** Row-major bit grids, 32 pixels per word, one for each view. */ side: Uint32Array; top: Uint32Array; filled: number; frame: Frame }

const wordsPerRow = (w: number) => Math.ceil(w / 32);

/** Fill one triangle into a bit grid (pixel centres inside the triangle, either winding). */
function fillTri(bits: Uint32Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): void {
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)));
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-9) return;
  const wpr = wordsPerRow(w), sgn = area > 0 ? 1 : -1;
  for (let py = minY; py <= maxY; py++) {
    const cy = py + 0.5;
    for (let px = minX; px <= maxX; px++) {
      const cx = px + 0.5;
      const e0 = ((x1 - x0) * (cy - y0) - (cx - x0) * (y1 - y0)) * sgn, e1 = ((x2 - x1) * (cy - y1) - (cx - x1) * (y2 - y1)) * sgn, e2 = ((x0 - x2) * (cy - y2) - (cx - x2) * (y0 - y2)) * sgn;
      if (e0 >= 0 && e1 >= 0 && e2 >= 0) bits[py * wpr + (px >> 5)] |= 1 << (px & 31);
    }
  }
}

/**
 * Rasterise a (non-indexed or indexed) geometry's side and top silhouettes. The hull is scaled so its length fills `w` pixels and
 * centred; the other axes use the same scale, so beam and depth show as width. Ships point along +X. With `frame`, the given
 * window is used instead of the geometry's own bounds, so two meshes of one ship line up pixel for pixel.
 */
export function silhouetteOf(geoms: readonly (THREE.BufferGeometry | null)[], w = 128, h = 64, frame?: Frame): Silhouette {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const gs = geoms.filter((g): g is THREE.BufferGeometry => !!g);
  for (const g of gs) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; } }
  if (frame) { minX = frame.minX; maxX = frame.maxX; }
  const len = Math.max(1e-6, maxX - minX), s = (w - 2) / len, cx = (minX + maxX) / 2, cy = frame ? frame.cy : (minY + maxY) / 2, cz = frame ? frame.cz : (minZ + maxZ) / 2;
  const wpr = wordsPerRow(w), side = new Uint32Array(wpr * h), top = new Uint32Array(wpr * h);
  const px = (x: number) => (x - cx) * s + w / 2, pyv = (v: number, c: number) => (v - c) * s + h / 2;
  for (const g of gs) {
    const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
    const at = (k: number) => (idx ? idx.getX(k) : k);
    for (let t = 0; t + 2 < n; t += 3) {
      const a = at(t), b = at(t + 1), c = at(t + 2);
      fillTri(side, w, h, px(p.getX(a)), pyv(p.getY(a), cy), px(p.getX(b)), pyv(p.getY(b), cy), px(p.getX(c)), pyv(p.getY(c), cy));
      fillTri(top, w, h, px(p.getX(a)), pyv(p.getZ(a), cz), px(p.getX(b)), pyv(p.getZ(b), cz), px(p.getX(c)), pyv(p.getZ(c), cz));
    }
  }
  return { w, h, side, top, filled: popcount(side) + popcount(top), frame: { minX, maxX, cy, cz } };
}

function pop32(v: number): number { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }
export function popcount(a: Uint32Array): number { let n = 0; for (let i = 0; i < a.length; i++) n += pop32(a[i]); return n; }

/** Intersection over union of two silhouettes (both views together), 1 = identical, 0 = disjoint. */
export function silhouetteIoU(a: Silhouette, b: Silhouette): number {
  if (a.w !== b.w || a.h !== b.h) throw new Error('silhouetteIoU: sizes differ');
  let inter = 0, union = 0;
  for (let i = 0; i < a.side.length; i++) { inter += pop32(a.side[i] & b.side[i]) + pop32(a.top[i] & b.top[i]); union += pop32(a.side[i] | b.side[i]) + pop32(a.top[i] | b.top[i]); }
  return union ? inter / union : 1;
}

/** The silhouette as text rows ('#' filled), for failure messages and the research note. */
export function silhouetteText(s: Silhouette, view: 'side' | 'top' = 'side'): string {
  const bits = s[view], wpr = wordsPerRow(s.w), rows: string[] = [];
  for (let y = s.h - 1; y >= 0; y--) { let row = ''; for (let x = 0; x < s.w; x++) row += bits[y * wpr + (x >> 5)] & (1 << (x & 31)) ? '#' : '.'; rows.push(row); }
  return rows.join('\n');
}
