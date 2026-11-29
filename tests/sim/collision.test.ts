import { describe, expect, it } from 'vitest';
import { Body } from '../../src/sim/body';
import { sweepSegmentBox, sweepSegmentCircle } from '../../src/sim/collision';
import { ProjectilePool, broadPhaseRadius } from '../../src/sim/projectiles';
import { SpatialHash } from '../../src/sim/spatialhash';
import { MAX_PROJECTILE_SPEED, SIM_DT } from '../../src/sim/units';
import { Rng } from '../../src/core/rng';

/** Brute-force continuous check by dense sampling of the relative path (independent of the analytic solution). */
function bruteHit(p0x: number, p0y: number, dx: number, dy: number, bx0: number, by0: number, bdx: number, bdy: number, R: number): boolean {
  const N = 4000;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const ex = p0x + dx * t - (bx0 + bdx * t), ey = p0y + dy * t - (by0 + bdy * t);
    if (ex * ex + ey * ey <= R * R) return true;
  }
  return false;
}

describe('analytic sweeps', () => {
  it('circle: hit, miss, inside, away, zero-length', () => {
    expect(sweepSegmentCircle(-10, 0, 20, 0, 0, 0, 2)).toBeCloseTo(0.4, 9);
    expect(sweepSegmentCircle(-10, 5, 20, 0, 0, 0, 2)).toBe(-1);
    expect(sweepSegmentCircle(0, 0, 1, 0, 0, 0, 2)).toBe(0);
    expect(sweepSegmentCircle(-10, 0, -5, 0, 0, 0, 2)).toBe(-1);
    expect(sweepSegmentCircle(-10, 0, 0, 0, 0, 0, 2)).toBe(-1);
    expect(sweepSegmentCircle(-10, 0, 5, 0, 0, 0, 2)).toBe(-1); // stops short
  });
  it('box: rotated hit, miss, parallel, inside', () => {
    expect(sweepSegmentBox(-10, 0, 20, 0, 0, 0, 2, 1, 0)).toBeCloseTo(0.4, 9);
    expect(sweepSegmentBox(-10, 0, 20, 0, 0, 0, 2, 1, Math.PI / 2)).toBeCloseTo(0.45, 9);
    expect(sweepSegmentBox(-10, 3, 20, 0, 0, 0, 2, 1, 0)).toBe(-1);
    expect(sweepSegmentBox(-10, 0, 0, 20, 0, 0, 2, 1, 0)).toBe(-1);
    expect(sweepSegmentBox(-3, -10, 0, 20, 0, 0, 2, 1, 0)).toBe(-1);
    expect(sweepSegmentBox(0, 0, 1, 1, 0, 0, 2, 1, 0.3)).toBe(0);
    expect(sweepSegmentBox(-10, 1.2, 20, 0, 0, 0, 2, 1, 0, 0.5)).toBeCloseTo(0.375, 9);
  });
  it('box vs brute force sampling (property)', () => {
    const r = new Rng(31);
    for (let i = 0; i < 3000; i++) {
      const a = r.range(0, 6.28), hw = r.range(1, 5), hh = r.range(1, 5);
      const x0 = r.range(-20, 20), y0 = r.range(-20, 20), dx = r.range(-40, 40), dy = r.range(-40, 40);
      const t = sweepSegmentBox(x0, y0, dx, dy, 0, 0, hw, hh, a);
      let brute = false;
      for (let k = 0; k <= 2000 && !brute; k++) {
        const px = x0 + dx * k / 2000, py = y0 + dy * k / 2000;
        const lx = px * Math.cos(a) + py * Math.sin(a), ly = -px * Math.sin(a) + py * Math.cos(a);
        brute = Math.abs(lx) <= hw && Math.abs(ly) <= hh;
      }
      if (brute) expect(t).toBeGreaterThanOrEqual(0);
      if (t >= 0) { // reported impact point lies on/in the box
        const px = x0 + dx * t, py = y0 + dy * t;
        const lx = px * Math.cos(a) + py * Math.sin(a), ly = -px * Math.sin(a) + py * Math.cos(a);
        expect(Math.abs(lx)).toBeLessThanOrEqual(hw + 1e-6); expect(Math.abs(ly)).toBeLessThanOrEqual(hh + 1e-6);
      }
    }
  });
});

describe('swept projectile collision (property)', () => {
  it('tunnelling case: a discrete end-of-step check misses, the swept pool hits', () => {
    const target = new Body({ id: 1, x: 100, y: 0, radius: 2 });
    const pool = new ProjectilePool(10); const hash = new SpatialHash(32);
    const bodies = [target]; hash.insert(0, 100, 0, broadPhaseRadius(target));
    pool.spawn(90, 0, MAX_PROJECTILE_SPEED, 0, 1, 0.5, 5, 0, 99); // ends at x=115, past the target
    const endX = 90 + MAX_PROJECTILE_SPEED * SIM_DT;
    expect(Math.abs(endX - 100)).toBeGreaterThan(2.5); // discrete check at the end point misses
    pool.step(SIM_DT, bodies, hash);
    expect(pool.count).toBe(0);
    let n = 0; pool.hits.drain((h) => { n++; expect(h.targetId).toBe(1); expect(h.x).toBeCloseTo(100 - 2.5, 6); });
    expect(n).toBe(1);
  });

  it('no projectile at max game speed passes through a (moving) target; matches brute force', () => {
    const r = new Rng(2024);
    let hits = 0, misses = 0;
    const pool = new ProjectilePool(4); const hash = new SpatialHash(32);
    for (let i = 0; i < 6000; i++) {
      const R = r.range(1, 8), pr = r.range(0.2, 2);
      const b = new Body({ id: 1, x: 0, y: 0, radius: R });
      const bvx = r.range(-60, 60), bvy = r.range(-60, 60);
      b.px = r.range(-40, 40); b.py = r.range(-40, 40);
      b.x = b.px + bvx * SIM_DT; b.y = b.py + bvy * SIM_DT;
      const sp = i % 2 ? MAX_PROJECTILE_SPEED : r.range(10, MAX_PROJECTILE_SPEED);
      const ang = r.range(0, Math.PI * 2);
      const pvx = Math.cos(ang) * sp, pvy = Math.sin(ang) * sp;
      // aim roughly at the body so a good share of cases are real hits
      const aim = i % 3 === 0;
      const tx = aim ? b.px + r.range(-R, R) : 0, ty = aim ? b.py + r.range(-R, R) : 0;
      const sx = aim ? tx - Math.cos(ang) * r.range(0, sp * SIM_DT) : r.range(-60, 60);
      const sy = aim ? ty - Math.sin(ang) * r.range(0, sp * SIM_DT) : r.range(-60, 60);
      hash.clear(); hash.insert(0, b.x, b.y, broadPhaseRadius(b));
      pool.clear(); pool.spawn(sx, sy, pvx, pvy, 1, pr, 5, 0, 99);
      const expected = bruteHit(sx, sy, pvx * SIM_DT, pvy * SIM_DT, b.px, b.py, b.x - b.px, b.y - b.py, R + pr);
      pool.step(SIM_DT, [b], hash);
      const got = pool.hits.count === 1; pool.hits.drain(() => {});
      if (expected) { expect(got).toBe(true); hits++; } else { misses++; }
      // analytic result is never LESS sensitive than dense sampling; if it reports a hit sampling missed, it must be a grazing tangent
      if (got && !expected) {
        // grazing only: confirm via exact distance at best time
        let best = Infinity;
        for (let k = 0; k <= 20000; k++) { const t = k / 20000; const ex = sx + pvx * SIM_DT * t - (b.px + (b.x - b.px) * t), ey = sy + pvy * SIM_DT * t - (b.py + (b.y - b.py) * t); best = Math.min(best, Math.hypot(ex, ey)); }
        expect(best).toBeLessThan(R + pr + 0.05);
      }
    }
    expect(hits).toBeGreaterThan(1000); expect(misses).toBeGreaterThan(1000);
  });

  it('earliest of several targets wins; owner is skipped; life expiry despawns', () => {
    const a = new Body({ id: 1, x: 50, y: 0, radius: 2 }), b = new Body({ id: 2, x: 30, y: 0, radius: 2 }), own = new Body({ id: 9, x: 12, y: 0, radius: 3 });
    const pool = new ProjectilePool(4); const hash = new SpatialHash(16);
    const bodies = [a, b, own];
    bodies.forEach((x, i) => hash.insert(i, x.x, x.y, broadPhaseRadius(x)));
    pool.spawn(10, 0, 1500, 0, 1, 0.5, 5, 0, 9);
    pool.step(SIM_DT, bodies, hash);
    let target = -1; pool.hits.drain((h) => { target = h.targetId; });
    expect(target).toBe(2);
    pool.spawn(0, 500, 1, 0, 1, 0.5, 0.01, 0, 9);
    pool.step(SIM_DT, bodies, hash);
    expect(pool.count).toBe(0);
    // dead bodies are ignored
    b.alive = false; a.alive = false;
    pool.spawn(10, 0, 1500, 0, 1, 0.5, 5, 0, 9); pool.step(SIM_DT, bodies, hash);
    expect(pool.hits.count).toBe(0); expect(pool.count).toBe(1);
  });

  it('hit ring buffer overwrites oldest on overflow', () => {
    const pool = new ProjectilePool(2, 3);
    for (let i = 0; i < 5; i++) pool.hits.push(i, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const seen: number[] = []; pool.hits.drain((h) => seen.push(h.serial));
    expect(seen).toEqual([2, 3, 4]); expect(pool.hits.overflow).toBe(2);
  });
});
