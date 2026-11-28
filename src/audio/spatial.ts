// 2D positional audio on the play plane (design 5.1): pan by relative x, attenuate by distance. No HRTF.
export const PAN_RANGE = 1400;     // world units of horizontal offset that reach a hard pan
export const REF_DIST = 500;       // inside this, full volume
export const MAX_DIST = 7000;      // beyond this, silent
export const MAX_PAN = 0.85;       // never fully hard-panned (phone speakers)

export interface Spatial { pan: number; gain: number }

export function spatialize(lx: number, lz: number, sx: number, sz: number): Spatial {
  const dx = sx - lx, dz = sz - lz, d = Math.hypot(dx, dz);
  const pan = Math.max(-MAX_PAN, Math.min(MAX_PAN, dx / PAN_RANGE));
  if (!(d < MAX_DIST)) return { pan, gain: 0 };
  const u = d <= REF_DIST ? 0 : (d - REF_DIST) / (MAX_DIST - REF_DIST);
  const gain = (1 - u) * (1 - u);
  return { pan: Number.isFinite(pan) ? pan : 0, gain };
}
