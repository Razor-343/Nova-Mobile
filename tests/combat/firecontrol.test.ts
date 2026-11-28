import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import {
  closestApproachTime, interceptTime, leadSolution, PointDefence, prioritise, Threat, timeToImpact, TrackingComputer, withTracer, TRACER_WALK_BONUS,
} from '../../src/sim/combat';
import { PD_MOUNT } from './fixtures';

const threat = (id: number, x: number, y: number, vx: number, vy: number, alive = true): Threat => ({ id, x, y, vx, vy, alive });

/** Fly a projectile along a solution and the target along its motion; return the miss distance at time t. */
function miss(sx: number, sy: number, angle: number, speed: number, tx: number, ty: number, tvx: number, tvy: number, tax: number, tay: number, t: number) {
  const px = sx + Math.cos(angle) * speed * t, py = sy + Math.sin(angle) * speed * t;
  const qx = tx + tvx * t + 0.5 * tax * t * t, qy = ty + tvy * t + 0.5 * tay * t * t;
  return Math.hypot(px - qx, py - qy);
}

describe('lead calculation', () => {
  it('interceptTime solves the constant-velocity intercept', () => {
    expect(interceptTime(100, 0, 0, 0, 50)).toBeCloseTo(2, 12);
    expect(interceptTime(0, 0, 10, 0, 50)).toBe(0);
    expect(interceptTime(100, 0, 100, 0, 50)).toBe(-1); // target outruns the round
    expect(interceptTime(100, 0, -50, 50, 50 * Math.SQRT2)).toBeGreaterThan(0); // equal speeds, closing
    expect(interceptTime(100, 0, 50, 0, 50)).toBe(-1); // equal speeds, receding
    expect(interceptTime(100, 0, 0, 1000, 50)).toBe(-1);
  });
  it('the solution actually hits a crossing target, and accounts for acceleration', () => {
    const s = leadSolution(0, 0, 5, 0, 800, 200, -30, 60, 0, 0, 600);
    expect(miss(0, 0, s.angle, 600, 800 - 5 * 0, 200, -30 - 5, 60, 0, 0, s.t)).toBeLessThan(1e-6);
    const a = leadSolution(0, 0, 0, 0, 800, 0, 0, 0, 0, 40, 400);
    const naive = leadSolution(0, 0, 0, 0, 800, 0, 0, 0, 0, 0, 400);
    expect(miss(0, 0, a.angle, 400, 800, 0, 0, 0, 0, 40, a.t)).toBeLessThan(miss(0, 0, naive.angle, 400, 800, 0, 0, 0, 0, 40, naive.t));
    expect(miss(0, 0, a.angle, 400, 800, 0, 0, 0, 0, 40, a.t)).toBeLessThan(0.5);
    expect(a.x).toBeCloseTo(800, 0);
    const none = leadSolution(0, 0, 0, 0, 100, 0, 500, 0, 0, 0, 50);
    expect(none.t).toBe(-1); expect(none.angle).toBe(0);
  });
});

describe('tracking computer', () => {
  it('walks its stream onto the target', () => {
    const t = new TrackingComputer({ sigma: 0.05, jitter: 0, walkGain: 0.3 }), rng = new Rng(1);
    t.acquire(5, rng);
    const b0 = Math.abs(t.bias);
    expect(b0).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) t.walk();
    expect(Math.abs(t.bias)).toBeLessThan(b0 * 0.05);
    t.observe(t.bias); expect(Math.abs(t.bias)).toBeLessThan(b0 * 0.05);
    expect(t.aim(1, rng)).toBeCloseTo(1 + t.bias, 12);
    expect(t.aim(Math.PI + 0.1, rng)).toBeLessThan(0); // wraps into (-pi, pi]
    t.drop(); expect(t.target).toBe(-1); expect(t.bias).toBe(0);
  });
  it('noise (ECM, fatigue) widens the acquisition error; tracer raises walk gain', () => {
    const spread = (noise: number) => {
      const t = new TrackingComputer({ sigma: 0.05, jitter: 0, walkGain: 0.3 }), rng = new Rng(2); t.noise = noise;
      let s = 0; for (let i = 0; i < 500; i++) { t.acquire(1, rng); s += Math.abs(t.bias); } return s;
    };
    expect(spread(3)).toBeGreaterThan(spread(1) * 2.5);
    const base = { sigma: 0, jitter: 0, walkGain: 0.3 };
    expect(withTracer(base, true).walkGain).toBeCloseTo(0.3 * TRACER_WALK_BONUS, 12);
    expect(withTracer(base, false)).toBe(base);
    expect(withTracer({ ...base, walkGain: 0.8 }, true).walkGain).toBe(0.9);
  });
});

describe('threat priority', () => {
  it('time to impact and closest approach', () => {
    expect(timeToImpact(0, 0, 0, 0, 10, threat(1, 110, 0, -50, 0))).toBeCloseTo(2, 12);
    expect(timeToImpact(0, 0, 0, 0, 10, threat(1, 5, 0, 50, 0))).toBe(0);
    expect(timeToImpact(0, 0, 0, 0, 10, threat(1, 110, 0, 50, 0))).toBe(Infinity);
    expect(timeToImpact(0, 0, 0, 0, 10, threat(1, 110, 50, -50, 0))).toBe(Infinity);
    expect(timeToImpact(0, 0, 0, 0, 10, threat(1, 110, 0, 0, 0))).toBe(Infinity);
    expect(closestApproachTime(0, 0, 0, 0, threat(1, 100, 50, -50, 0))).toBeCloseTo(2, 12);
    expect(closestApproachTime(0, 0, 0, 0, threat(1, 100, 50, 0, 0))).toBe(0);
  });
  it('closest time-to-impact first; misses after hits; dead ignored; ties by id', () => {
    const ts = [
      threat(10, 1000, 0, -100, 0),     // TTI ~9.9
      threat(11, 300, 0, -100, 0),      // TTI ~2.9
      threat(12, 200, 300, -100, 0),    // missing: last
      threat(13, 300, 0, -100, 0, false),
      threat(9, 0, 300, 0, -100),       // TTI ~2.9, lower id wins the tie
    ];
    const o = prioritise(ts, 0, 0, 0, 0, 10);
    expect(o.map(i => ts[i].id)).toEqual([9, 11, 10, 12]);
  });
});

describe('point defence', () => {
  it('engages, leads and fires at its rate; respects range and retarget time', () => {
    const pd = new PointDefence([PD_MOUNT]), rng = new Rng(3);
    const shots: number[] = [];
    const ts = [threat(1, 300, 0, -150, 0)];
    for (let i = 0; i < 60; i++) pd.step(1 / 60, 0, 0, 0, 0, 10, ts, rng, (_m, a) => { shots.push(a); return true; });
    expect(pd.mounts[0].target).toBe(1);
    expect(shots.length).toBeGreaterThan((1 - PD_MOUNT.retarget) * PD_MOUNT.rate - 3);
    expect(shots.length).toBeLessThanOrEqual(PD_MOUNT.rate);
    expect(Math.abs(shots[shots.length - 1])).toBeLessThan(0.05);
    const far = new PointDefence([PD_MOUNT]); let n = 0;
    far.step(1 / 60, 0, 0, 0, 0, 10, [threat(2, 5000, 0, -150, 0)], rng, () => { n++; return true; });
    expect(n).toBe(0); expect(far.mounts[0].target).toBe(-1);
  });
  it('spreads mounts over threats and drops dead or out-of-range ones', () => {
    const pd = new PointDefence([PD_MOUNT, PD_MOUNT]), rng = new Rng(4);
    const ts = [threat(1, 300, 0, -150, 0), threat(2, 0, 300, 0, -150)];
    pd.step(1 / 60, 0, 0, 0, 0, 10, ts, rng, () => true);
    expect(new Set(pd.mounts.map(m => m.target))).toEqual(new Set([1, 2]));
    ts[0].alive = false;
    pd.step(1 / 60, 0, 0, 0, 0, 10, ts, rng, () => true);
    expect(pd.mounts.map(m => m.target)).toEqual([2, 2]);
    ts[1].x = 1e5;
    pd.step(1 / 60, 0, 0, 0, 0, 10, ts, rng, () => true);
    expect(pd.mounts.map(m => m.target)).toEqual([-1, -1]);
  });
  it('a disabled mount does not fire; a refused shot does not consume the cooldown', () => {
    const pd = new PointDefence([PD_MOUNT]), rng = new Rng(5);
    pd.mounts[0].rateFactor = 0; let n = 0;
    pd.step(1, 0, 0, 0, 0, 10, [threat(1, 300, 0, -10, 0)], rng, () => { n++; return true; });
    expect(n).toBe(0);
    pd.mounts[0].rateFactor = 1;
    pd.step(1, 0, 0, 0, 0, 10, [threat(1, 300, 0, -10, 0)], rng, () => { n++; return false; });
    expect(n).toBe(1); expect(pd.mounts[0].fired).toBe(0); expect(pd.mounts[0].cooldown).toBe(0);
    // A target it cannot catch (receding faster than the rounds) gets no shots.
    let m = 0; const q = new PointDefence([PD_MOUNT]);
    q.step(1, 0, 0, 0, 0, 10, [threat(3, 300, 0, 5000, 0)], rng, () => { m++; return true; });
    expect(m).toBe(0);
  });
});
