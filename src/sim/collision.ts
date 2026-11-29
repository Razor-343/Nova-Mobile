// Swept (continuous) collision tests. All return the earliest time of impact t in [0, 1] along the segment
// P(t) = (x0 + t*dx, y0 + t*dy), or -1 for no hit. A segment that starts inside the shape hits at t = 0.

/** Segment vs circle (centre cx,cy radius r). */
export function sweepSegmentCircle(x0: number, y0: number, dx: number, dy: number, cx: number, cy: number, r: number): number {
  const fx = x0 - cx, fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a === 0) return -1;
  const b = fx * dx + fy * dy; // half-b
  if (b >= 0) return -1; // moving away
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}

/**
 * Segment vs oriented box (centre cx,cy; half extents hw (along local x) and hh; rotation angle radians).
 * `pad` inflates the box (use a projectile radius; corners are treated as square, a slight over-estimate).
 */
export function sweepSegmentBox(x0: number, y0: number, dx: number, dy: number, cx: number, cy: number, hw: number, hh: number, angle: number, pad = 0): number {
  const c = Math.cos(angle), s = Math.sin(angle);
  const rx = x0 - cx, ry = y0 - cy;
  // To box-local frame.
  const lx = rx * c + ry * s, ly = -rx * s + ry * c;
  const ldx = dx * c + dy * s, ldy = -dx * s + dy * c;
  const ex = hw + pad, ey = hh + pad;
  let tmin = 0, tmax = 1;
  // X slab
  if (ldx === 0) { if (lx < -ex || lx > ex) return -1; }
  else {
    let t1 = (-ex - lx) / ldx, t2 = (ex - lx) / ldx;
    if (t1 > t2) { const k = t1; t1 = t2; t2 = k; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (ldy === 0) { if (ly < -ey || ly > ey) return -1; }
  else {
    let t1 = (-ey - ly) / ldy, t2 = (ey - ly) / ldy;
    if (t1 > t2) { const k = t1; t1 = t2; t2 = k; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  return tmin;
}

/** Squared distance from point to segment (used by the spatial hash filter). */
export function distSqPointSegment(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0, dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = x0 + t * dx - px, qy = y0 + t * dy - py;
  return qx * qx + qy * qy;
}
