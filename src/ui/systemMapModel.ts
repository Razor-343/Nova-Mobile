// Projection for the 3D system map (ISL-147, Addendum E3). DOM-free so it can be tested. A real system spans twelve orders of
// magnitude (a 2 km station to a 100 AU belt), so distances from the focus are squashed with asinh: linear inside a small core
// (`span / MAP.coreDiv`), logarithmic beyond, and exactly the map's radius at `span`. Zooming shrinks the span; rotating turns the
// view about the vertical (yaw) and tips it toward or away from the flight plane (pitch). A tap on empty space is projected
// back onto the flight plane through the same squash, which is how a coordinate is picked.
//
// Vectors are [x, z, h] in km relative to the focus: x and z in the flight plane, h the height above it.

export const MAP = {
  /** The squash is linear inside span / coreDiv. */
  coreDiv: 40,
  /** Closest zoom: the map's radius covers this many km. */
  minSpanKm: 20,
  /** Each zoom step multiplies or divides the span by this. */
  zoomStep: 1.8,
  /** Pitch limits (radians): from a low oblique view to straight down. */
  pitchMin: 0.25, pitchMax: Math.PI / 2,
  /** A tap within this many pixels of a drawn object picks it rather than the point under it. */
  pickPx: 16,
} as const;

export interface MapView { yaw: number; pitch: number; spanKm: number }
export interface MapFrame { cx: number; cy: number; R: number }

const core = (span: number) => span / MAP.coreDiv;
/** 0 at the focus, 1 at `span`: how far out a distance d (km) is drawn, as a share of the map radius. */
export const squash = (d: number, span: number): number => Math.asinh(d / core(span)) / Math.asinh(span / core(span));
/** The inverse of squash: the distance (km) drawn at share u of the map radius. */
export const unsquash = (u: number, span: number): number => core(span) * Math.sinh(u * Math.asinh(span / core(span)));

/** Screen position [x, y] and depth (larger is nearer the viewer) of a focus-relative vector. */
export function project(v: readonly [number, number, number], view: MapView, f: MapFrame): [number, number, number] {
  const [x, z, h] = v, d = Math.hypot(x, z, h), k = d > 0 ? squash(d, view.spanKm) * f.R / d : 0;
  const X = x * k, Z = z * k, H = h * k, cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  const xr = X * cy - Z * sy, zr = X * sy + Z * cy;
  return [f.cx + xr, f.cy + zr * sp - H * cp, -zr * cp + H * sp];
}

/** The flight-plane point (focus-relative km, [x, z]) drawn at screen position (sx, sy). */
export function unprojectPlane(sx: number, sy: number, view: MapView, f: MapFrame): [number, number] {
  const cy = Math.cos(view.yaw), syw = Math.sin(view.yaw), sp = Math.max(Math.sin(view.pitch), 1e-6);
  const xr = sx - f.cx, zr = (sy - f.cy) / sp;
  const X = xr * cy + zr * syw, Z = -xr * syw + zr * cy, rho = Math.hypot(X, Z);
  if (rho === 0) return [0, 0];
  const d = unsquash(rho / f.R, view.spanKm);
  return [X / rho * d, Z / rho * d];
}

/** The span after one zoom step in (dir > 0) or out, within [minSpanKm, maxKm]. */
export function zoomSpan(span: number, dir: number, maxKm: number): number {
  const s = dir > 0 ? span / MAP.zoomStep : span * MAP.zoomStep;
  return Math.min(maxKm, Math.max(MAP.minSpanKm, s));
}

/** A span that shows a body and what circles it: its moons' or stations' widest orbit, or a few radii for a small body. */
export function spanFor(radiusKm: number, widestOrbitKm: number): number {
  return Math.max(MAP.minSpanKm, widestOrbitKm * 1.3, radiusKm * 6);
}
