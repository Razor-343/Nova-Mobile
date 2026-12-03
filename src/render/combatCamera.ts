// Combat framing camera (ISL-71): pure maths that pick a camera height and centre so the player and the target both sit inside the
// HUD-free safe rectangle. No DOM and no three.js; the scene feeds the result in as a smoothed bias on its usual camera.
import { Rect } from './hudmath';

/** The scene's fixed camera rig (scene.render): eye at (cx, h, cz + 0.62h) looking at the centre itself (look = 0), so a ship at (cx, cz) projects to the exact screen centre at every height (ISL-140; it was -0.06, which put it ~5% of the screen height low). */
export const RIG = { back: 0.62, look: 0 } as const;
export const MIN_SHIP_PX = 28;
/** Ships fly at their real E9 lengths (a fighter is about 1 gu). Like bodies (ASTRO.minBodyPx), a hull that would draw shorter than
 *  this is drawn magnified to it, so a fighter at range is still a shape and not a lost pixel. The sim never sees the magnification. */
export const SHIP_DRAW_MIN_PX = 8;
export const BIAS_MIN = 0.85, BIAS_MAX = 2.5;
export const CAM_H_MIN = 70, CAM_H_MAX = 9000;
/** Ceiling for the framing camera only: the manual zoom stops at CAM_H_MAX, but fitting a far hostile (weapon range can pass 12,000 u) needs more. */
export const FRAME_H_MAX = 80000;

interface V3 { x: number; y: number; z: number }
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V3): V3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };

export interface GroundCam {
  /** World ground point (x, z) to screen px, or null behind the camera. */
  project(x: number, z: number): { x: number; y: number } | null;
  /** Screen px to the ground point under it, or null above the horizon. */
  unproject(sx: number, sy: number): { x: number; z: number } | null;
}

/** The scene camera at centre (cx, cz) and height h, as a ground-plane projection. `fov` is the vertical field of view in degrees. */
export function groundCam(cx: number, cz: number, h: number, fov: number, W: number, H: number): GroundCam {
  const eye: V3 = { x: cx, y: h, z: cz + h * RIG.back }, at: V3 = { x: cx, y: 0, z: cz + h * RIG.look };
  const f = norm(sub(at, eye)), r = norm(cross(f, { x: 0, y: 1, z: 0 })), u = cross(r, f);
  const th = Math.tan(fov * Math.PI / 360), ta = th * (W / H);
  return {
    project(x, z) {
      const d = sub({ x, y: 0, z }, eye), zc = dot(d, f); if (zc <= 1e-6) return null;
      return { x: (dot(d, r) / (zc * ta) + 1) / 2 * W, y: (1 - dot(d, u) / (zc * th)) / 2 * H };
    },
    unproject(sx, sy) {
      const nx = (sx / W) * 2 - 1, ny = 1 - (sy / H) * 2;
      const dx = f.x + r.x * nx * ta + u.x * ny * th, dy = f.y + r.y * nx * ta + u.y * ny * th, dz = f.z + r.z * nx * ta + u.z * ny * th;
      if (dy >= -1e-9) return null;
      const t = -eye.y / dy; return { x: eye.x + dx * t, z: eye.z + dz * t };
    },
  };
}

/** On-screen length in px of a hull `len` units long pointing along world `heading` (rad, 0 = +x), at ground point (x, z). */
export function shipPixels(cam: GroundCam, x: number, z: number, len: number, heading = 0): number {
  const dx = Math.cos(heading) * len / 2, dz = Math.sin(heading) * len / 2;
  const a = cam.project(x - dx, z - dz), b = cam.project(x + dx, z + dz);
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
}

export interface FrameInput {
  player: { x: number; z: number }; target: { x: number; z: number };
  W: number; H: number; safe: Rect; fov: number;
  /** Player hull length in world units, for the minimum-size cap. */
  shipLen: number;
  /** Player heading (world rad), so the hull is measured along its real projected axis. */
  heading?: number;
  /** The player's own zoom, as a multiplier on the framed height (1 = exactly framed). Clamped to BIAS_MIN..BIAS_MAX. */
  bias?: number;
  /** Fraction of the safe rect's size kept as a margin around the two points. */
  pad?: number;
}
export interface FrameResult {
  cx: number; cz: number; h: number;
  /** Height at which both points just fit, before the player's bias. */
  hFit: number;
  /** True when the minimum ship size could not be kept without losing the target; the fit wins and the HUD draws a fixed-size hull marker (reticle.hullMarkerPx). */
  shipSmall: boolean;
}

/** Camera centre putting the screen-space middle of both points at the middle of the safe rect, at height h. */
function centre(i: FrameInput, h: number, start: { x: number; z: number }): { x: number; z: number } {
  let cx = start.x, cz = start.z;
  const sc = { x: (i.safe.l + i.safe.r) / 2, y: (i.safe.t + i.safe.b) / 2 };
  for (let k = 0; k < 4; k++) {
    const cam = groundCam(cx, cz, h, i.fov, i.W, i.H), a = cam.project(i.player.x, i.player.z), b = cam.project(i.target.x, i.target.z);
    if (!a || !b) break;
    const from = cam.unproject((a.x + b.x) / 2, (a.y + b.y) / 2), to = cam.unproject(sc.x, sc.y);
    if (!from || !to) break;
    cx += from.x - to.x; cz += from.z - to.z;
  }
  return { x: cx, z: cz };
}

/** Smallest width and height (px) the fit test treats the safe rect as having. The fitted height grows without bound as the rect thins, so a HUD reflow of a few px on a crowded screen swung it by a factor of two and swamped the player's zoom bias. The rect itself (and so the aim point) is untouched; only the fit tolerance is widened about its middle. */
export const FIT_EXTENT_MIN = 110;
export function fitRect(s: Rect): Rect {
  const grow = (lo: number, hi: number) => { const half = Math.max((hi - lo) / 2, FIT_EXTENT_MIN / 2), m = (lo + hi) / 2; return [m - half, m + half]; };
  const [l, r] = grow(s.l, s.r), [t, b] = grow(s.t, s.b);
  return { l, t, r, b };
}

function fits(i: FrameInput, h: number, c: { x: number; z: number }): boolean {
  const f = fitRect(i.safe);
  const px = (f.r - f.l) * (i.pad ?? 0.08), py = (f.b - f.t) * (i.pad ?? 0.08);
  const cam = groundCam(c.x, c.z, h, i.fov, i.W, i.H);
  return [i.player, i.target].every(p => { const s = cam.project(p.x, p.z); return !!s && s.x >= f.l + px && s.x <= f.r - px && s.y >= f.t + py && s.y <= f.b - py; });
}

/**
 * fitRect widens a thin safe rect for the fit test, so the player can end up a few px outside the real one (and under a phone sheet or off the
 * screen). The player's ring must stay clear of the HUD, so slide the centre until the player's screen point is inside the real rect.
 */
function keepPlayerClear(i: FrameInput, h: number, c: { x: number; z: number }): { x: number; z: number } {
  const s = i.safe; if (s.r <= s.l || s.b <= s.t) return c;
  let cx = c.x, cz = c.z;
  for (let k = 0; k < 3; k++) {
    const cam = groundCam(cx, cz, h, i.fov, i.W, i.H), a = cam.project(i.player.x, i.player.z); if (!a) break;
    const to = { x: Math.min(s.r, Math.max(s.l, a.x)), y: Math.min(s.b, Math.max(s.t, a.y)) };
    if (to.x === a.x && to.y === a.y) break;
    const from = cam.unproject(a.x, a.y), dst = cam.unproject(to.x, to.y); if (!from || !dst) break;
    cx += from.x - dst.x; cz += from.z - dst.z;
  }
  return { x: cx, z: cz };
}

/** Camera centre and height that keep the player and the target both inside the safe rect (smallest height that fits, then the player's bias, then the ship-size cap). */
export function frameCombat(i: FrameInput): FrameResult {
  const mid = { x: (i.player.x + i.target.x) / 2, z: (i.player.z + i.target.z) / 2 };
  const fitAt = (h: number) => { const c = centre(i, h, mid); return { c, ok: fits(i, h, c) }; };
  let lo = CAM_H_MIN, hi = FRAME_H_MAX, hFit: number;
  if (fitAt(lo).ok) hFit = lo;
  else if (!fitAt(hi).ok) hFit = hi;
  else { for (let k = 0; k < 28; k++) { const m = Math.sqrt(lo * hi); if (fitAt(m).ok) hi = m; else lo = m; } hFit = hi; }
  const bias = Math.min(BIAS_MAX, Math.max(BIAS_MIN, i.bias ?? 1));
  let h = Math.min(FRAME_H_MAX, Math.max(CAM_H_MIN, hFit * bias));
  // Hull-size cap: the largest height that still draws the player's ship MIN_SHIP_PX long. Fitting the target outranks it.
  const c0 = centre(i, hFit, mid), px0 = shipPixels(groundCam(c0.x, c0.z, hFit, i.fov, i.W, i.H), i.player.x, i.player.z, i.shipLen, i.heading);
  const hCap = px0 > 0 ? hFit * px0 / MIN_SHIP_PX : hFit;
  const shipSmall = hFit > hCap;
  h = Math.max(hFit * BIAS_MIN, Math.min(h, Math.max(hCap, hFit)));
  const c = keepPlayerClear(i, h, centre(i, h, c0));
  return { cx: c.x, cz: c.z, h, hFit, shipSmall };
}

export interface Pt { x: number; z: number; dead?: boolean }
/**
 * Which ship the combat camera frames: the selected hostile if it is within `hold` units, otherwise the nearest hostile inside weapons
 * range. `active` (already framing) widens both limits by 25% so the camera does not flicker at the boundary. Null when nothing qualifies.
 */
export function pickFramingTarget<T extends Pt>(player: Pt, selected: T | null, selectedHostile: boolean, hostiles: readonly T[], range: number, active = false, hold = 6000): T | null {
  const k = active ? 1.25 : 1, d = (o: Pt) => Math.hypot(o.x - player.x, o.z - player.z);
  if (selected && selectedHostile && !selected.dead && d(selected) <= hold * k) return selected;
  let best: T | null = null, bd = range * k;
  for (const s of hostiles) { if (s.dead) continue; const e = d(s); if (e <= bd) { bd = e; best = s; } }
  return best;
}

/**
 * The largest centred-ish part of the screen free of HUD blocks. Each block is cut away from whichever side loses the least screen area;
 * the inset keeps the points off the very edge. Falls back to the inset screen if the blocks would leave less than a third of either side.
 */
export function safeRect(W: number, H: number, blocks: readonly Rect[], inset: Rect = { l: 8, t: 8, r: 8, b: 8 }): Rect {
  let s: Rect = { l: inset.l, t: inset.t, r: W - inset.r, b: H - inset.b };
  const base = { ...s };
  for (const k of blocks) {
    if (k.r <= s.l || k.l >= s.r || k.b <= s.t || k.t >= s.b) continue; // already clear
    const w = s.r - s.l, h = s.b - s.t;
    const cuts: [number, Rect][] = [
      [w * (k.b - s.t), { ...s, t: k.b }], [w * (s.b - k.t), { ...s, b: k.t }],
      [h * (k.r - s.l), { ...s, l: k.r }], [h * (s.r - k.l), { ...s, r: k.l }],
    ];
    s = cuts.sort((a, b) => a[0] - b[0])[0][1];
  }
  return s.r - s.l < (base.r - base.l) / 3 || s.b - s.t < (base.b - base.t) / 3 ? base : s;
}

/** How much larger than true length to draw a hull of `len` gu seen from `dist` gu through a vertical `fov` (degrees) over `viewPx` pixels:
 *  1 at true size, above 1 when it would otherwise be under SHIP_DRAW_MIN_PX long. */
export function shipDrawScale(len: number, dist: number, fov: number, viewPx: number): number {
  if (!(dist > 0) || !(len > 0)) return 1;
  const px = len / (2 * dist * Math.tan(fov * Math.PI / 360)) * viewPx;
  return px >= SHIP_DRAW_MIN_PX ? 1 : SHIP_DRAW_MIN_PX / Math.max(px, 1e-9);
}
